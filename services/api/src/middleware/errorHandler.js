import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { logger } from '../config/databases.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      ...err.toJSON(),
      correlationId: req.correlationId,
    });
  }

  if (err?.name === 'ZodError') {
    return res.status(400).json({
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid request payload',
        details: err.issues,
      },
      correlationId: req.correlationId,
    });
  }

  logger.error({ err, correlationId: req.correlationId, path: req.path }, 'Unhandled API error');
  return res.status(500).json({
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected internal error occurred',
    },
    correlationId: req.correlationId,
  });
}
