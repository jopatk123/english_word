import axios from 'axios';
import { notifyAdminSessionChanged, notifyUserSessionChanged } from '../utils/authSync.js';

const createApiClient = (timeout, options = {}) => {
  const { tokenKey = 'token' } = options;
  const client = axios.create({
    baseURL: '/api',
    timeout,
  });

  client.interceptors.request.use((config) => addAuthHeader(config, tokenKey));
  client.interceptors.response.use(handleResponse, handleError);
  return client;
};

// 请求拦截器 - 添加 token
const addAuthHeader = (config, tokenKey = 'token') => {
  const token = localStorage.getItem(tokenKey);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
};

// 响应拦截器 - 处理 401
const handleResponse = (response) => response.data;
const handleError = (err) => {
  // for most 401 errors we clear auth and redirect to login page
  // but avoid redirecting when user is already trying to log in/register;
  // otherwise the page reloads before our handler can show message
  const status = err.response?.status;
  const url = err.config?.url || '';
  const isAdminEndpoint = url.includes('/admin/');
  const isAuthEndpoint =
    url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/admin/login');
  if (status === 401 && !isAuthEndpoint) {
    if (isAdminEndpoint) {
      localStorage.removeItem('adminToken');
      notifyAdminSessionChanged({ type: 'expired' });
      window.location.href = '/super-admin';
    } else {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      notifyUserSessionChanged({ type: 'expired' });
      window.location.href = '/login';
    }
  }
  return Promise.reject(err);
};

const api = createApiClient(10000, { tokenKey: 'token' });
const adminApi = createApiClient(10000, { tokenKey: 'adminToken' });
// AI 请求通常耗时更长，单独放宽超时时间。
const aiApi = createApiClient(90000);

// ========== 认证 API ==========
export const login = (data) => api.post('/auth/login', data);
export const register = (data) => api.post('/auth/register', data);
export const getMe = () => api.get('/auth/me');

// ========== 超级管理员 API ==========
export const adminLogin = (data) => adminApi.post('/admin/login', data);
export const getAdminUsers = (params) => adminApi.get('/admin/users', { params });
export const updateAdminUserPassword = (id, data) =>
  adminApi.put(`/admin/users/${id}/password`, data);
export const setAdminUserDisabled = (id, disabled) =>
  adminApi.put(`/admin/users/${id}/status`, { disabled });
export const deleteAdminUser = (id) => adminApi.delete(`/admin/users/${id}`);

// ========== 词根 API ==========
export const getRoots = (keyword) => api.get('/roots', { params: { keyword } });
export const getRoot = (id) => api.get(`/roots/${id}`);
export const getDefaultRoot = () => api.get('/roots/default');
export const createRoot = (data) => api.post('/roots', data);
export const updateRoot = (id, data) => api.put(`/roots/${id}`, data);
export const deleteRoot = (id) => api.delete(`/roots/${id}`);

// ========== 单词 API ==========
export const getWords = (params) => api.get('/words', { params });
export const getWord = (id) => api.get(`/words/${id}`);
export const getWordReviewHistory = (id, params) =>
  api.get(`/words/${id}/review-history`, { params });
export const createWord = (data) => api.post('/words', { ...data, tz: getUserTz() });
export const updateWord = (id, data) => api.put(`/words/${id}`, data);
export const deleteWord = (id) => api.delete(`/words/${id}`);
export const moveWord = (id, fromRootId, toRootId) =>
  api.put(`/words/${id}/move`, { fromRootId, toRootId });
export const getWordImages = (id) => api.get(`/words/${id}/images`);
export const appendWordImages = (id, files, key) => {
  const form = new FormData();
  for (const file of files) form.append('images', file);
  return api.post(`/words/${id}/images`, form, {
    timeout: 60000,
    headers: { 'Idempotency-Key': key },
  });
};
export const replaceWordImage = (id, imageId, file) => {
  const form = new FormData();
  form.append('image', file);
  return api.put(`/words/${id}/images/${imageId}`, form, { timeout: 60000 });
};
export const getWordImageBlob = (id, options = {}) =>
  api.get(options.imageId ? `/words/${id}/images/${options.imageId}` : `/words/${id}/image`, {
    responseType: 'blob',
    params: {
      rev: options.revision,
      download: options.download ? 1 : undefined,
    },
    timeout: 30000,
  });
export const deleteWordImage = (id, imageId) => api.delete(`/words/${id}/images/${imageId}`);

// ========== 例句 API ==========
export const getExamples = (params) => api.get('/examples', { params });
export const getExample = (id) => api.get(`/examples/${id}`);
export const createExample = (data) => api.post('/examples', data);
export const updateExample = (id, data) => api.put(`/examples/${id}`, data);
export const deleteExample = (id) => api.delete(`/examples/${id}`);

// ========== 背单词 API ==========
const getUserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const getReviewDue = (params = {}) =>
  api.get('/review/due', { params: { tz: getUserTz(), ...params } });
export const getReviewCards = (wordIds) => api.post('/review/cards', { wordIds });
export const getReviewStats = () => api.get('/review/stats', { params: { tz: getUserTz() } });
export const submitReviewResult = (wordId, quality, assisted = false) =>
  api.post(`/review/${wordId}/result`, { quality, assisted, tz: getUserTz() });
export const getRootsProgress = () => api.get('/review/roots-progress');
export const getQuizChoices = (wordId, count = 3) =>
  api.get(`/review/quiz-choices/${wordId}`, { params: { count } });
export const getReviewHistory = (days = 30) =>
  api.get('/review/history', { params: { tz: getUserTz(), days } });
export const getReviewHistorySummary = (days = 30) =>
  api.get('/review/history/summary', { params: { tz: getUserTz(), days } });
export const exportReviewData = (format = 'json') =>
  api.get('/review/export', { params: { format, tz: getUserTz() } });
export const exportAllData = () => api.get('/review/data/export');
export const importAllData = (data) => api.post('/review/data/import', data);

// ========== 短文 API ==========
export const getPassages = (params = {}) =>
  api.get('/passages', { params: { tz: getUserTz(), ...params } });
export const getPassageDueCount = () =>
  api.get('/passages/due/count', { params: { tz: getUserTz() } });
export const getPassage = (id) => api.get(`/passages/${id}`, { params: { tz: getUserTz() } });
export const createPassage = (data) => api.post('/passages', { ...data, tz: getUserTz() });
export const updatePassage = (id, data) => api.put(`/passages/${id}`, { ...data, tz: getUserTz() });
export const deletePassage = (id) => api.delete(`/passages/${id}`);
export const setPassageArchived = (id, archived) =>
  api.put(`/passages/${id}/archive`, { archived, tz: getUserTz() });
export const updatePassageSentence = (id, sentenceId, translation) =>
  api.put(`/passages/${id}/sentences/${sentenceId}`, { translation });
export const recordPassageRead = (id, rating) =>
  api.post(`/passages/${id}/read`, { rating, tz: getUserTz() });
export const addPassageWord = (id, data) =>
  api.post(`/passages/${id}/words`, { ...data, tz: getUserTz() });
export const lookupWordStatuses = (words) => api.post('/words/status-lookup', { words });

// ========== AI API ==========
export const getAiSettingsSummary = () => api.get('/ai-settings');
export const saveAiSettingsKey = (data) => api.put('/ai-settings', data);
export const deleteAiSettingsProviderKey = (providerId) =>
  api.delete(`/ai-settings/providers/${encodeURIComponent(providerId)}`);
export const testAiConnection = (config) => aiApi.post('/ai/test', { config });
export const fetchAiModels = (config) => aiApi.post('/ai/fetch-models', { config });
export const getAiRootSuggestions = (config) => aiApi.post('/ai/suggest-roots', { config });
export const getAiWordSuggestions = (rootId, config, options = {}) =>
  aiApi.post('/ai/suggest-words', {
    rootId,
    config,
    excludedWords: options.excludedWords || [],
  });
export const getAiExampleSuggestions = (wordId, config, options = {}) =>
  aiApi.post('/ai/suggest-examples', {
    wordId,
    config,
    excludedSentences: options.excludedSentences || [],
    sourceSentence: options.sourceSentence || '',
    partOfSpeech: options.partOfSpeech || '',
  });
export const analyzeWord = (word, config, options = {}) =>
  aiApi.post('/ai/analyze-word', {
    word,
    config,
    excludedSentences: options.excludedSentences || [],
    singleExample: Boolean(options.singleExample),
    sourceSentence: options.sourceSentence || '',
    partOfSpeech: options.partOfSpeech || '',
  });
export const analyzeSentence = (sentence, config) =>
  aiApi.post('/ai/analyze-sentence', { sentence, config });
export const lookupWord = (word, config, options = {}) =>
  aiApi.post('/ai/lookup-word', {
    word,
    config,
    sentence: options.sentence || '',
  });
export const generatePassage = (options, config) =>
  aiApi.post('/ai/generate-passage', { ...options, config });
// 长文会分批翻译，单次请求可能远超普通 AI 超时
export const translatePassage = (passageId, config) =>
  aiApi.post('/ai/translate-passage', { passageId, config }, { timeout: 300000 });

// ========== 学习计时 API ==========
export const startStudySession = (note = '') => api.post('/study-sessions/start', { note });
export const endStudySession = (id, options = {}) =>
  api.post(`/study-sessions/${id}/end`, { reason: options.reason });

export const getStudyTimerState = () => api.get('/study-sessions/current');
export const getStudySessionStats = () =>
  api.get('/study-sessions/stats', { params: { tz: getUserTz() } });
export const getStudyTimeReport = (days = 30) =>
  api.get('/study-sessions/report', { params: { days, tz: getUserTz() } });
export const exportStudySessions = () =>
  api.get('/study-sessions/export', { responseType: 'blob' });

export const createApiToken = (payload) => api.post('/api-tokens', payload);
export const listApiTokens = () => api.get('/api-tokens');
export const revokeApiToken = (id) => api.delete(`/api-tokens/${id}`);

export const createStudyTimerSocket = () => {
  const token = localStorage.getItem('token');
  if (!token) return null;

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = new URL('/ws/study-timer', `${protocol}//${window.location.host}`);
  return new WebSocket(url.toString(), [token]);
};

export default api;
