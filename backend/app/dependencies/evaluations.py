from typing import Annotated

from fastapi import Depends

from app.dependencies.providers import Organizations, Session
from app.repositories.evaluations import EvaluationRepository
from app.services.evaluations import EvaluationService


def get_evaluation_service(session: Session, organizations: Organizations) -> EvaluationService:
    return EvaluationService(EvaluationRepository(session), organizations, session)


Evaluations = Annotated[EvaluationService, Depends(get_evaluation_service)]
