import { sendError } from '../utils/response.js';
import env from '../config/env.js';

export const errorHandler = (err, req, res, next) => {
  // Never leak raw V8 JSON parser positions/details on malformed request bodies
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return sendError(res, 400, 'Invalid JSON payload.');
  }

  if (err.type === 'entity.too.large') {
    return sendError(res, 413, 'Request payload is too large.');
  }

  if (env.NODE_ENV !== 'test') {
    console.error('Error:', err.message);
  }

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return sendError(res, 400, messages.join('. '));
  }

  if (err.code === 11000) {
    const field = err.keyPattern ? Object.keys(err.keyPattern)[0] : (err.keyValue ? Object.keys(err.keyValue)[0] : 'Record');
    return sendError(res, 400, `${field} already exists.`);
  }

  if (err.name === 'CastError') {
    return sendError(res, 400, 'Invalid ID format.');
  }

  const statusCode = err.statusCode || 500;
  const message = statusCode >= 500 && env.NODE_ENV === 'production'
    ? 'Internal server error.'
    : (err.message || 'Internal server error.');

  return sendError(res, statusCode, message);
};

export const notFound = (req, res) => {
  sendError(res, 404, `Route not found: ${req.originalUrl}`);
};
