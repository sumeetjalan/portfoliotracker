import axios from 'axios';

const TOKENS = 'pt_tokens';
export const getTokens = () => JSON.parse(localStorage.getItem(TOKENS) || 'null');
export const setTokens = (t) => (t ? localStorage.setItem(TOKENS, JSON.stringify(t)) : localStorage.removeItem(TOKENS));

export const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((cfg) => {
  const t = getTokens();
  if (t?.accessToken) cfg.headers.Authorization = `Bearer ${t.accessToken}`;
  return cfg;
});

let refreshing = null;
api.interceptors.response.use(
  (r) => r,
  async (err) => {
    const { config, response } = err;
    const t = getTokens();
    if (response?.status === 401 && t?.refreshToken && !config._retried && !config.url.startsWith('/auth/')) {
      config._retried = true;
      refreshing ??= axios.post('/api/auth/refresh', { refreshToken: t.refreshToken }).finally(() => (refreshing = null));
      try {
        const { data } = await refreshing;
        setTokens(data);
        return api(config);
      } catch {
        setTokens(null);
        window.location.assign('/login');
      }
    }
    return Promise.reject(err);
  }
);

export const errMsg = (e) => e?.response?.data?.error || e?.message || 'Something went wrong';
