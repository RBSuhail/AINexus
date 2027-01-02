"""Import all mapped models so Alembic can discover the complete metadata."""

from sqlmodel import SQLModel

from app.models.api_key import ApiKey
from app.models.auth import LoginLimit, RefreshToken
from app.models.evaluation import EvaluationCase, EvaluationDataset
from app.models.evaluation_run import EvaluationRun
from app.models.invitation import Invitation
from app.models.organization import Membership, Organization
from app.models.platform_admin import PlatformAdmin
from app.models.project import Project
from app.models.prompt import Prompt, PromptVersion
from app.models.provider_config import ProviderConfig
from app.models.usage import GatewayRequest, ModelPrice, ProviderAttempt
from app.models.user import User

metadata = SQLModel.metadata

__all__ = [
    "ApiKey",
    "EvaluationCase",
    "EvaluationDataset",
    "EvaluationRun",
    "GatewayRequest",
    "Invitation",
    "LoginLimit",
    "Membership",
    "ModelPrice",
    "Organization",
    "PlatformAdmin",
    "Project",
    "Prompt",
    "PromptVersion",
    "ProviderAttempt",
    "ProviderConfig",
    "RefreshToken",
    "User",
    "metadata",
]
