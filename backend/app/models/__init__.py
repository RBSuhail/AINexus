"""Import all mapped models so Alembic can discover the complete metadata."""

from sqlmodel import SQLModel

from app.models.auth import LoginLimit, RefreshToken
from app.models.invitation import Invitation
from app.models.organization import Membership, Organization
from app.models.project import Project
from app.models.user import User

metadata = SQLModel.metadata

__all__ = [
    "Invitation",
    "LoginLimit",
    "Membership",
    "Organization",
    "Project",
    "RefreshToken",
    "User",
    "metadata",
]
