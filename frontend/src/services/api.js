import axios from "axios";

// Set VITE_API_URL in production (see frontend/.env.example); local dev falls back to Django on :8000.
const BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const api = axios.create({
  baseURL: BASE_URL,
});

const refreshClient = axios.create({
  baseURL: BASE_URL,
});

// Attach the access token to API requests.
api.interceptors.request.use(
  (config) => {
    const access = localStorage.getItem("access");

    if (access) {
      config.headers.Authorization = `Bearer ${access}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Refresh an expired access token and retry the original request.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (!originalRequest || error.response?.status !== 401) {
      return Promise.reject(error);
    }

    // Do not retry login or refresh requests.
    if (
      originalRequest.url?.includes("/api/token/") ||
      originalRequest.url?.includes("/api/token/refresh/")
    ) {
      return Promise.reject(error);
    }

    // Prevent an infinite retry loop.
    if (originalRequest._retry) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    const refresh = localStorage.getItem("refresh");

    if (!refresh) {
      localStorage.removeItem("access");
      window.location.href = "/";
      return Promise.reject(error);
    }

    try {
      const response = await refreshClient.post(
        "/api/token/refresh/",
        { refresh }
      );

      const newAccess = response.data.access;

      if (!newAccess) {
        throw new Error("No access token returned by refresh endpoint.");
      }

      localStorage.setItem("access", newAccess);

      // Support refresh-token rotation if enabled in Django.
      if (response.data.refresh) {
        localStorage.setItem("refresh", response.data.refresh);
      }

      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${newAccess}`;

      return api(originalRequest);
    } catch (refreshError) {
      localStorage.removeItem("access");
      localStorage.removeItem("refresh");
      window.location.href = "/";
      return Promise.reject(refreshError);
    }
  }
);

export default api;
