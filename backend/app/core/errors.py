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


class InvalidChatRequest(ServiceError):
    pass


class GatewayThrottled(ServiceError):
    def __init__(self, retry_after: int) -> None:
        super().__init__("Project request limit exceeded")
        self.retry_after = retry_after


class UpstreamFailure(ServiceError):
    def __init__(
        self,
        message: str = "The upstream provider could not complete the request",
        code: str = "upstream_error",
        *,
        retryable: bool = False,
        connection_failed: bool = False,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable
        self.connection_failed = connection_failed


class BudgetExceeded(ServiceError):
    pass


class PriceRequired(ServiceError):
    pass
