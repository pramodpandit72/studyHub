import { createShare, retrieveShare, deleteShare } from '../services/textShare.service.js';

export const createShareController = (req, res) => {
  try {
    const result = createShare(req.body?.content, {
      ttlMinutes: req.body?.ttl_minutes,
      burnAfterRead: req.body?.burn_after_read,
    });
    return res.status(201).json({
      success: true,
      sharing_code: result.sharing_code,
      expires_at: result.expires_at,
      expires_in_seconds: result.expires_in_seconds,
      ttl_minutes: result.ttl_minutes,
      burn_after_read: result.burn_after_read,
      max_bytes: result.max_bytes,
      delete_token: result.delete_token,
    });
  } catch (err) {
    const statusCode = err.statusCode || 500;
    const message =
      statusCode >= 500 && statusCode !== 503
        ? 'Unable to create sharing code right now. Please try again.'
        : err.message;
    return res.status(statusCode).json({ success: false, message });
  }
};

export const retrieveShareController = (req, res) => {
  try {
    const result = retrieveShare(req.body?.sharing_code);
    return res.status(200).json({
      success: true,
      content: result.content,
      expires_at: result.expires_at,
      burned: Boolean(result.burned),
    });
  } catch (err) {
    const statusCode = err.statusCode || 500;
    const message =
      statusCode >= 500
        ? 'Unable to retrieve shared content right now. Please try again.'
        : err.message;
    return res.status(statusCode).json({ success: false, message });
  }
};

export const deleteShareController = (req, res) => {
  try {
    deleteShare(req.body?.sharing_code, req.body?.delete_token);
    return res.status(200).json({
      success: true,
      message: 'Shared content has been deleted from memory.',
    });
  } catch (err) {
    const statusCode = err.statusCode || 500;
    const message =
      statusCode >= 500
        ? 'Unable to delete shared content right now. Please try again.'
        : err.message;
    return res.status(statusCode).json({ success: false, message });
  }
};
