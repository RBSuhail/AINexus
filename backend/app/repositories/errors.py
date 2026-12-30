class DuplicateRecord(Exception):
    """A write conflicts with a persisted record."""


class DatabaseUnavailable(Exception):
    """The database could not complete a readiness probe."""
