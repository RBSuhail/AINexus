from asyncio import get_running_loop, timeout_at
from collections.abc import Sequence
from contextlib import aclosing
from time import perf_counter
from uuid import UUID

from pydantic import SecretStr

from app.core.chat import ChatMessage, ChatProvider, ChatRequest, ChatResult
from app.core.errors import (
    BudgetExceeded,
    Conflict,
    Forbidden,
    GatewayThrottled,
    NotFound,
    PriceRequired,
    ServiceError,
    Unauthorized,
    Unavailable,
)
from app.core.provider_config import GatewayPrincipal
from app.core.roles import PROJECT_WRITERS
from app.database.transaction import Transaction
from app.models.evaluation_run import EvaluationRun
from app.providers.mock import MOCK_MODEL
from app.repositories.evaluation_runs import EvaluationRunRepository
from app.repositories.evaluations import EvaluationRepository
from app.schemas.evaluation import CaseOut, Rubric
from app.schemas.evaluation_run import EvaluationResult, EvaluationResultError, EvaluationRunCreate
from app.services.api_keys import GatewayAuthService
from app.services.chat import ChatService
from app.services.organizations import OrganizationService
from app.services.routing import AUTO_MODEL
from app.utils.evaluation import matches_expectation, render_template
from app.utils.rubric import judge_messages, parse_judgment, passes_rubric

CASE_LIMIT = 50
LIVE_CASE_LIMIT = 10
LIVE_TOKEN_LIMIT = 1024
LIVE_INPUT_LIMIT = 8192
LIVE_TIME_LIMIT = 45
JUDGE_INPUT_LIMIT = 24_000


class EvaluationRunService:
    def __init__(
        self,
        runs: EvaluationRunRepository,
        datasets: EvaluationRepository,
        organizations: OrganizationService,
        transaction: Transaction,
        mock_provider: ChatProvider,
        chat: ChatService,
        gateway_auth: GatewayAuthService,
    ) -> None:
        self._runs = runs
        self._datasets = datasets
        self._organizations = organizations
        self._transaction = transaction
        self._mock_provider = mock_provider
        self._chat = chat
        self._gateway_auth = gateway_auth

    async def create(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, data: EvaluationRunCreate
    ) -> EvaluationRun:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROJECT_WRITERS
        )
        dataset = await self._datasets.get_dataset(
            organization_id, project_id, user_id, data.dataset_id, write=True
        )
        if dataset is None:
            raise NotFound("Evaluation dataset not found")
        published = await self._runs.published_version(
            organization_id, project_id, user_id, data.prompt_id, data.prompt_version
        )
        if published is None:
            raise NotFound("Published prompt version not found")

        live = data.model != MOCK_MODEL
        limit = LIVE_CASE_LIMIT if live else CASE_LIMIT
        cases = await self._datasets.list_cases(dataset, limit=limit + 1)
        if not cases:
            raise Conflict("Add a test case before running this dataset")
        if len(cases) > limit:
            raise Conflict(f"This evaluation run supports up to {limit} cases")

        name, version = published
        template = version.template
        snapshots = [CaseOut.model_validate(case) for case in cases]
        uses_rubric = any(case.rubric is not None for case in snapshots)
        if uses_rubric and (not live or not data.judge_model):
            raise Conflict("Rubric cases require a live run with a judge model")
        judge_model = data.judge_model if uses_rubric else None
        run = EvaluationRun(
            project_id=dataset.project_id,
            dataset_id=dataset.id,
            dataset_name=dataset.name,
            prompt_id=version.prompt_id,
            prompt_name=name,
            prompt_version=version.version,
            model=data.model,
            judge_model=judge_model,
            passed=0,
            failed=0,
            errors=0,
            results=[],
        )
        # Materialize the run inputs before releasing the dataset and membership locks.
        await self._transaction.rollback()
        principal = (
            await self._live_principal(organization_id, project_id, data, judge_model)
            if live
            else None
        )
        deadline = get_running_loop().time() + LIVE_TIME_LIMIT
        results = [
            await self._evaluate(case, template, data.model, principal, deadline, judge_model)
            for case in snapshots
        ]
        run.passed = sum(result.status == "passed" for result in results)
        run.failed = sum(result.status == "failed" for result in results)
        run.errors = sum(result.status == "error" for result in results)
        run.results = [result.model_dump(mode="json") for result in results]
        self._runs.add(run)
        await self._transaction.commit()
        return run

    async def list_runs(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> Sequence[EvaluationRun]:
        await self._organizations.require_membership(organization_id, user_id)
        runs = await self._runs.list_runs(organization_id, project_id, user_id)
        if runs is None:
            raise NotFound("Project not found")
        return runs

    async def detail(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, run_id: UUID
    ) -> EvaluationRun:
        await self._organizations.require_membership(organization_id, user_id)
        run = await self._runs.get_run(organization_id, project_id, user_id, run_id)
        if run is None:
            raise NotFound("Evaluation run not found")
        return run

    async def live_models(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, key: SecretStr
    ) -> list[str]:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROJECT_WRITERS
        )
        principal = await self._project_principal(organization_id, project_id, key)
        return await self._model_aliases(principal)

    async def _project_principal(
        self, organization_id: UUID, project_id: UUID, key: SecretStr | None
    ) -> GatewayPrincipal:
        try:
            principal = await self._gateway_auth.authenticate(
                key.get_secret_value() if key else None
            )
        except Unauthorized:
            raise Forbidden("Enter a valid gateway key for this project") from None
        if principal.organization_id != organization_id or principal.project_id != project_id:
            raise Forbidden("Use a gateway key from this project")
        return principal

    async def _model_aliases(self, principal: GatewayPrincipal) -> list[str]:
        rows = await self._chat.list_models(principal)
        return [alias for alias, _, _ in rows if alias not in {MOCK_MODEL, AUTO_MODEL}]

    async def _live_principal(
        self,
        organization_id: UUID,
        project_id: UUID,
        data: EvaluationRunCreate,
        judge_model: str | None,
    ) -> GatewayPrincipal:
        principal = await self._project_principal(organization_id, project_id, data.gateway_key)
        if data.model == AUTO_MODEL:
            raise Conflict("Select a specific model for evaluation")
        aliases = await self._model_aliases(principal)
        if data.model not in aliases:
            raise NotFound("The selected live model is unavailable")
        if judge_model is not None and judge_model not in aliases:
            raise NotFound("The selected judge model is unavailable")
        return principal

    async def _mock_complete(self, request: ChatRequest) -> ChatResult:
        content: list[str] = []
        async with aclosing(self._mock_provider.stream(request)) as events:
            async for event in events:
                if event.content is not None:
                    content.append(event.content)
                if event.finish_reason is not None:
                    return ChatResult("".join(content), event.finish_reason, event.usage)
        raise Unavailable("The mock provider ended before completing the response")

    async def _evaluate(
        self,
        case: CaseOut,
        template: str,
        model: str,
        principal: GatewayPrincipal | None,
        deadline: float,
        judge_model: str | None,
    ) -> EvaluationResult:
        fields = case.model_dump()
        prompt, missing = render_template(template, case.variables)
        if prompt is None or (principal is not None and len(prompt) > LIVE_INPUT_LIMIT):
            return EvaluationResult(
                **fields,
                status="error",
                missing_variables=missing,
                error="missing_variables" if missing else "input_too_long",
            )

        request = ChatRequest(
            model=model,
            messages=(ChatMessage(role="user", content=prompt),),
            max_tokens=LIVE_TOKEN_LIMIT if principal is not None else None,
        )
        started = perf_counter()
        request_id = None
        try:
            if principal is None:
                result = await self._mock_complete(request)
            else:
                if get_running_loop().time() >= deadline:
                    raise TimeoutError
                async with timeout_at(deadline):
                    run = await self._chat.start(request, principal, use_cache=False)
                    request_id = run.id
                    result = await self._chat.complete(run)
        except TimeoutError:
            return EvaluationResult(
                **fields, status="error", error="time_limit", request_id=request_id
            )
        except ServiceError as exc:
            return EvaluationResult(
                **fields, status="error", error=case_error(exc), request_id=request_id
            )
        complete = result.finish_reason == "stop"
        evaluation = EvaluationResult(
            **fields,
            status="failed" if complete else "error",
            error=None if complete else "incomplete_response",
            output=result.content,
            duration_ms=round((perf_counter() - started) * 1000),
            request_id=request_id,
            prompt_tokens=result.usage.prompt_tokens if result.usage else None,
            completion_tokens=result.usage.completion_tokens if result.usage else None,
        )

        if (
            complete
            and case.rubric is not None
            and principal is not None
            and judge_model is not None
        ):
            await self._grade_rubric(
                evaluation, case.rubric, prompt, result.content, principal, judge_model, deadline
            )
        elif complete and matches_expectation(result.content, case.check_type, case.expected):
            evaluation.status = "passed"
        return evaluation

    async def _grade_rubric(
        self,
        evaluation: EvaluationResult,
        rubric: Rubric,
        task: str,
        answer: str,
        principal: GatewayPrincipal,
        judge_model: str,
        deadline: float,
    ) -> None:
        messages = judge_messages(task, answer, rubric)
        evaluation.status = "error"
        evaluation.error_stage = "judge"
        if sum(len(message.content) for message in messages) > JUDGE_INPUT_LIMIT:
            evaluation.error = "judge_input_too_long"
            return
        request = ChatRequest(model=judge_model, messages=messages, max_tokens=LIVE_TOKEN_LIMIT)
        try:
            if get_running_loop().time() >= deadline:
                raise TimeoutError
            async with timeout_at(deadline):
                run = await self._chat.start(request, principal, use_cache=False)
                evaluation.judge_request_id = run.id
                judge = await self._chat.complete(run)
        except TimeoutError:
            evaluation.error = "time_limit"
            return
        except ServiceError as exc:
            evaluation.error = case_error(exc)
            return
        if judge.finish_reason != "stop":
            evaluation.error = "incomplete_response"
            return
        try:
            judgment = parse_judgment(judge.content, len(rubric.criteria))
        except ValueError:
            evaluation.error = "invalid_judgment"
            return
        evaluation.rubric_score = sum(item.passed for item in judgment.criteria)
        evaluation.criterion_results = judgment.criteria
        evaluation.error_stage = None
        evaluation.status = "passed" if passes_rubric(rubric, judgment) else "failed"


def case_error(exc: ServiceError) -> EvaluationResultError:
    if isinstance(exc, BudgetExceeded):
        return "budget_exceeded"
    if isinstance(exc, PriceRequired):
        return "model_price_required"
    if isinstance(exc, GatewayThrottled):
        return "rate_limited"
    if isinstance(exc, Unauthorized):
        return "gateway_key_invalid"
    if isinstance(exc, (NotFound, Unavailable)):
        return "provider_unavailable"
    return "provider_error"
