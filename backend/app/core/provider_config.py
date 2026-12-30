from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID


class ProviderName(StrEnum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    GEMINI = "gemini"
    GROQ = "groq"


@dataclass(frozen=True, slots=True)
class GatewayPrincipal:
    key_id: UUID
    organization_id: UUID
    project_id: UUID
