class ErrorCode:
    VALIDATION_ERROR = "VALIDATION_ERROR"
    BAD_REQUEST = "BAD_REQUEST"
    UNAUTHORIZED = "UNAUTHORIZED"
    INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
    # EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED"
    # EMAIL_ALREADY_VERIFIED = "EMAIL_ALREADY_VERIFIED"
    EMAIL_ALREADY_REGISTERED = "EMAIL_ALREADY_REGISTERED"
    ACCOUNT_EXISTS_WITH_PASSWORD = "ACCOUNT_EXISTS_WITH_PASSWORD"
    ACCOUNT_EXISTS_WITH_GOOGLE = "ACCOUNT_EXISTS_WITH_GOOGLE"
    ACCOUNT_DISABLED = "ACCOUNT_DISABLED"
    INVALID_GOOGLE_TOKEN = "INVALID_GOOGLE_TOKEN"
    INVALID_TOKEN = "INVALID_TOKEN"
    TOKEN_EXPIRED = "TOKEN_EXPIRED"
    TOKEN_REVOKED = "TOKEN_REVOKED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    CONFLICT = "CONFLICT"
    RATE_LIMITED = "RATE_LIMITED"
    INTERNAL_ERROR = "INTERNAL_ERROR"
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE"
    INVALID_STATE = "INVALID_STATE"
    INSUFFICIENT_POINTS = "INSUFFICIENT_POINTS"
    UPLOAD_NOT_FOUND = "UPLOAD_NOT_FOUND"
    UPLOAD_SIZE_MISMATCH = "UPLOAD_SIZE_MISMATCH"
    IDEMPOTENCY_KEY_REUSED = "IDEMPOTENCY_KEY_REUSED"
    POLICY_VERSION_MISMATCH = "POLICY_VERSION_MISMATCH"
    METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"
    CONSENT_REQUIRED = "CONSENT_REQUIRED"
    PRO_REQUIRED = "PRO_REQUIRED"
    SEAT_LIMIT_REACHED = "SEAT_LIMIT_REACHED"
    ALREADY_MEMBER = "ALREADY_MEMBER"
    MEMBER_INACTIVE = "MEMBER_INACTIVE"
    BELONGS_TO_OTHER_ORG = "BELONGS_TO_OTHER_ORG"
    ALREADY_ENROLLED = "ALREADY_ENROLLED"
    TEACHER_HAS_CLASSES = "TEACHER_HAS_CLASSES"
    ATTEMPT_LIMIT_REACHED = "ATTEMPT_LIMIT_REACHED"
    ASSIGNMENT_CLOSED = "ASSIGNMENT_CLOSED"
    SUBSCRIPTION_INACTIVE = "SUBSCRIPTION_INACTIVE"
    INVITE_EMAIL_MISMATCH = "INVITE_EMAIL_MISMATCH"
    CATEGORY_NOT_ASSIGNABLE = "CATEGORY_NOT_ASSIGNABLE"



class AppError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: object | None = None,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details
        super().__init__(message)


class NotFoundError(AppError):
    def __init__(self, message: str = "Resource not found", details=None):
        super().__init__(404, ErrorCode.NOT_FOUND, message, details)


class ConflictError(AppError):
    def __init__(self, message: str = "Resource already exists", details=None):
        super().__init__(409, ErrorCode.CONFLICT, message, details)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Unauthorized", code: str = ErrorCode.UNAUTHORIZED, details=None):
        super().__init__(401, code, message, details)
