from typing import Annotated

from fastapi import Depends

from app.dependencies.gateway import Chat, GatewayAuth
from app.dependencies.providers import Organizations, Session
from app.providers.mock import MockChatProvider
from app.repositories.evaluation_runs import EvaluationRunRepository
from app.repositories.evaluations import EvaluationRepository
from app.services.evaluation_runs import EvaluationRunService


def get_evaluation_run_service(
    session: Session, organizations: Organizations, chat: Chat, gateway_auth: GatewayAuth
) -> EvaluationRunService:
    return EvaluationRunService(
        EvaluationRunRepository(session),
        EvaluationRepository(session),
        organizations,
        session,
        MockChatProvider(),
        chat,
        gateway_auth,
    )


EvaluationRuns = Annotated[EvaluationRunService, Depends(get_evaluation_run_service)]
