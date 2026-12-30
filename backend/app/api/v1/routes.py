from fastapi import APIRouter

from app.api.v1.endpoints import auth, invitations, organizations, projects

router = APIRouter(prefix="/api/v1")
router.include_router(auth.router)
router.include_router(organizations.router)
router.include_router(projects.router)
router.include_router(invitations.router)
