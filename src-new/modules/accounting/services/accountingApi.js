import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';
const TOKEN_KEY = 'chocair_accounting_token';

const accountingApi = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/+$/, '')}/accounting`,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

accountingApi.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const saveAccountingSession = (token, user) => {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem('chocair_accounting_user', JSON.stringify(user));
};

export const clearAccountingSession = () => {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem('chocair_accounting_user');
};

export const createAccountingAdminSession = (storeToken) => {
  const url = `${API_BASE_URL.replace(/\/+$/, '')}/accounting/auth/admin-session`;
  return axios.post(url, {}, {
    timeout: 30000,
    headers: { Authorization: `Bearer ${storeToken}` },
  });
};

export const accountingErrorMessage = (error) => (
  error.response?.data?.message || error.message || 'تعذر إكمال العملية'
);

export default accountingApi;
