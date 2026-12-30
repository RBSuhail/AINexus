from typing import Protocol


class Transaction(Protocol):
    """Transaction shared by the repositories participating in a service operation."""

    async def commit(self) -> None: ...
    async def rollback(self) -> None: ...
