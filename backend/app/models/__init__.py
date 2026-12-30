"""Import all mapped models so Alembic can discover the complete metadata."""

from sqlmodel import SQLModel

from app.models.api_key import ApiKey
from app.models.auth import LoginLimit, RefreshToken
from app.models.invitation import Invitation
from app.models.organization import Membership, Organization
from app.models.project import Project
from app.models.provider_config import ProviderConfig
from app.models.user import User

metadata = SQLModel.metadata

__all__ = [
    "ApiKey",
    "Invitation",
    "LoginLimit",
    "Membership",
    "Organization",
    "Project",
    "ProviderConfig",
    "RefreshToken",
    "User",
    "metadata",
]
