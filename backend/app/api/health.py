from fastapi import APIRouter

from app.dependencies.providers import Health

router = APIRouter(prefix="/health")


@router.get("/live")
async def live() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready")
async def ready(health: Health) -> dict[str, str]:
    await health.check_readiness()
    return {"status": "ok"}
