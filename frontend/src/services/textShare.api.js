import api from './api.js';

export const createSharedText = async (content, options = {}) => {
  const payload = { content };
  if (options.ttlMinutes) payload.ttl_minutes = options.ttlMinutes;
  if (options.burnAfterRead) payload.burn_after_read = true;
  const response = await api.post('/share/create', payload);
  return response.data;
};

export const retrieveSharedText = async (sharingCode) => {
  const response = await api.post('/share/retrieve', { sharing_code: sharingCode });
  return response.data;
};

export const deleteSharedText = async (sharingCode, deleteToken) => {
  const response = await api.delete('/share/delete', {
    data: {
      sharing_code: sharingCode,
      delete_token: deleteToken,
    },
  });
  return response.data;
};
