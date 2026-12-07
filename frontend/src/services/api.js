import axios from 'axios';

const getBaseUrl = () => {
  if (import.meta.env.VITE_API_URL) {
    const raw = import.meta.env.VITE_API_URL.replace(/\/$/, '');
    return raw.endsWith('/api') ? raw : `${raw}/api`;
  }
  return '/api';
};

const api = axios.create({
  baseURL: getBaseUrl(),
  headers: {
    'Content-Type': 'application/json'
  }
});

// Attach JWT token from localStorage if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('smarthome_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Intercept 401s
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Optional auto-redirect or clear token
    }
    return Promise.reject(error);
  }
);

// Appliances API
export const getAppliances = (params) => api.get('/appliances', { params });
export const getAppliance = (id) => api.get(`/appliances/${id}`);
export const createAppliance = (data) => api.post('/appliances', data);
export const updateAppliance = (id, data) => api.put(`/appliances/${id}`, data);
export const deleteAppliance = (id) => api.delete(`/appliances/${id}`);
export const controlAppliance = (id, payload, options = {}) =>
  api.post(`/appliances/${id}/control`, payload, { params: options.wait ? { wait: 'true' } : {} });
export const getApplianceStatus = (id) => api.get(`/appliances/${id}/status`);

// Devices & Nodes API
export const getDevices = () => api.get('/devices');
export const registerDevice = (data) => api.post('/devices', data);

// IR Remote & Learning API
export const startIRLearning = (applianceId, data) => api.post(`/ir/${applianceId}/learn`, data);
export const getIRCommands = (applianceId) => api.get(`/ir/${applianceId}/commands`);
export const saveIRCommand = (applianceId, data) => api.post(`/ir/${applianceId}/commands`, data);
export const updateIRCommand = (commandId, data) => api.put(`/ir/commands/${commandId}`, data);
export const deleteIRCommand = (commandId) => api.delete(`/ir/commands/${commandId}`);
export const sendIRCommand = (commandId, data = {}) => api.post(`/ir/commands/${commandId}/send`, data);

// Automations API
export const getAutomations = () => api.get('/automation');
export const createAutomation = (data) => api.post('/automation', data);
export const updateAutomation = (id, data) => api.put(`/automation/${id}`, data);
export const deleteAutomation = (id) => api.delete(`/automation/${id}`);
export const runAutomationManual = (id) => api.post(`/automation/${id}/run`);

// Sensors & Energy API
export const getRoomClimateLatest = () => api.get('/sensors/climate/latest');
export const getSensorHistory = (applianceId, limit = 50) => api.get(`/sensors/${applianceId}/history`, { params: { limit } });
export const getEnergyOverview = () => api.get('/sensors/energy/overview');

// Climate Guard (DHT22 Room Automation) API
export const getClimateGuard = () => api.get('/automations/climate-guard');
export const updateClimateGuard = (data) => api.put('/automations/climate-guard', data);

// Auth API
export const loginUser = (credentials) => api.post('/auth/login', credentials);
export const registerUser = (userData) => api.post('/auth/register', userData);
export const getCurrentUser = () => api.get('/auth/me');

// EDITH Voice Assistant API (offline speech recognition, commands, speech output)
export const getVoiceStatus = () => api.get('/voice/status');
export const sendVoiceCommand = (data) => api.post('/voice/command', data);
export const transcribeAudio = (pcm, lang = 'en') =>
  api.post(`/voice/transcribe?lang=${encodeURIComponent(lang)}`, pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength), {
    headers: { 'Content-Type': 'application/octet-stream' },
    timeout: 60000
  });

export default api;
