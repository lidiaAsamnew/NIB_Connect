import axios from "axios";
import { getToken, removeToken } from "../utils/tokenStorage.js";

// The base URL comes only from the environment, never from a component.
const api = axios.create({
  baseURL: import.meta.env?.VITE_API_BASE_URL,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use((response) => response, (error) => {
  if (error?.response?.status === 401) {
    removeToken();
    if (typeof window !== "undefined") window.dispatchEvent(new Event("nib:session-expired"));
  }
  return Promise.reject(error);
});

export default api;
