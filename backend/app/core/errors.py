class ServiceError(Exception):
    """A business rule prevented the operation from completing."""


class Unauthorized(ServiceError):
    pass


class Forbidden(ServiceError):
    pass


class NotFound(ServiceError):
    pass


class Conflict(ServiceError):
    pass


class LoginThrottled(ServiceError):
    def __init__(self, retry_after: int) -> None:
        super().__init__("Too many login attempts")
        self.retry_after = retry_after


class Unavailable(ServiceError):
    pass
