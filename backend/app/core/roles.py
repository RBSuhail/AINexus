from enum import StrEnum
from typing import Literal


class Role(StrEnum):
    OWNER = "owner"
    ADMIN = "admin"
    DEVELOPER = "developer"
    VIEWER = "viewer"


type InvitationRole = Literal[Role.OWNER, Role.ADMIN, Role.DEVELOPER, Role.VIEWER]

PROJECT_WRITERS = frozenset({Role.OWNER, Role.ADMIN, Role.DEVELOPER})
INVITERS = frozenset({Role.OWNER, Role.ADMIN})
KEY_MANAGERS = frozenset({Role.OWNER, Role.ADMIN})
PROVIDER_MANAGERS = frozenset({Role.OWNER, Role.ADMIN})
