import { DomainError } from '@flowlab/domain';
export class ApiError extends DomainError {}
export const fail = (status, code, message, details = null) => {
  throw new ApiError(code, message, details, status);
};
export function errorHandler(logger) {
  return (err, req, res, _next) => {
    const known = err instanceof DomainError;
    const status = known
      ? err.status
      : err.type === 'entity.too.large'
        ? 413
        : err instanceof SyntaxError
          ? 400
          : 500;
    if (status === 500)
      logger.error(
        { requestId: req.requestId, errorType: err.name, errorCode: err.code },
        'Request failed',
      );
    res.status(status).json({
      error: {
        code: known
          ? err.code
          : status === 413
            ? 'PAYLOAD_TOO_LARGE'
            : status === 400
              ? 'INVALID_JSON'
              : 'INTERNAL_ERROR',
        message: known
          ? err.message
          : status === 500
            ? 'The request could not be completed.'
            : 'Request JSON is malformed or too large.',
        details: known ? err.details : null,
      },
      meta: { requestId: req.requestId },
    });
  };
}
