from typing import Annotated
from uuid import UUID

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import (
    decode_access_token,
    hash_password,
    issue_access_token,
    verify_password,
)
from app.database.base import Membership, Organization, Project, User
from app.database.session import get_session

router = APIRouter(prefix="/api/v1")
Session = Annotated[AsyncSession, Depends(get_session)]
bearer = HTTPBearer()


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class NameInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    organization_id: UUID
    name: str


async def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)], session: Session
) -> User:
    try:
        user_id = decode_access_token(credentials.credentials)
    except (jwt.InvalidTokenError, ValueError, KeyError) as exc:
        raise HTTPException(status_code=401, detail="Invalid access token") from exc
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid access token")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


async def require_member(session: AsyncSession, organization_id: UUID, user: User, write: bool = False) -> Membership:
    member = await session.scalar(
        select(Membership).where(Membership.organization_id == organization_id, Membership.user_id == user.id)
    )
    if member is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    if write and member.role not in {"owner", "admin", "developer"}:
        raise HTTPException(status_code=403, detail="Insufficient permission")
    return member


@router.post("/auth/register", response_model=Token, status_code=status.HTTP_201_CREATED)
async def register(data: Credentials, session: Session) -> Token:
    user = User(email=data.email.lower(), password_hash=hash_password(data.password))
    session.add(user)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Email already registered") from exc
    return Token(access_token=issue_access_token(user.id))


@router.post("/auth/login", response_model=Token)
async def login(data: Credentials, session: Session) -> Token:
    user = await session.scalar(select(User).where(User.email == data.email.lower()))
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return Token(access_token=issue_access_token(user.id))


@router.post("/organizations", response_model=OrganizationOut, status_code=201)
async def create_organization(data: NameInput, session: Session, user: CurrentUser) -> Organization:
    organization = Organization(name=data.name)
    session.add(organization)
    await session.flush()
    session.add(Membership(organization_id=organization.id, user_id=user.id, role="owner"))
    await session.commit()
    return organization


@router.get("/organizations", response_model=list[OrganizationOut])
async def list_organizations(session: Session, user: CurrentUser) -> list[Organization]:
    result = await session.scalars(
        select(Organization).join(Membership).where(Membership.user_id == user.id).order_by(Organization.name)
    )
    return list(result)


@router.post("/organizations/{organization_id}/projects", response_model=ProjectOut, status_code=201)
async def create_project(organization_id: UUID, data: NameInput, session: Session, user: CurrentUser) -> Project:
    await require_member(session, organization_id, user, write=True)
    project = Project(organization_id=organization_id, name=data.name)
    session.add(project)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Project name already exists") from exc
    return project


@router.get("/organizations/{organization_id}/projects", response_model=list[ProjectOut])
async def list_projects(organization_id: UUID, session: Session, user: CurrentUser) -> list[Project]:
    await require_member(session, organization_id, user)
    result = await session.scalars(
        select(Project).where(Project.organization_id == organization_id).order_by(Project.name)
    )
    return list(result)
