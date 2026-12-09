import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';

// Uses the store admin session token, like the other admin pages.
const accountingApi = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/+$/, '')}/accounting`,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

accountingApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const accountingErrorMessage = (error) => (
  error.response?.data?.message || error.message || 'تعذر إكمال العملية'
);

export default accountingApi;
