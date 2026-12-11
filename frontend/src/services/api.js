import axios from 'axios';

const apiBase = import.meta.env.VITE_API_URL
  || `${window.location.protocol}//${window.location.hostname}:5000/api`;

export const api = axios.create({
  baseURL: apiBase,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

export function getErrorMessage(error) {
  return error.response?.data?.message || (error.code === 'ECONNABORTED'
    ? 'The server took too long to respond. Try again.'
    : 'Unable to reach IntraSocial. Check your connection and try again.');
}