// One axios instance used by the whole app.
//  - Adds the right token automatically (admin routes -> admin token, rest -> customer token)
//  - Unwraps the backend shape { success, message, data } so callers get "data" directly
//  - Turns every failure into a normal Error with a readable message

import axios from "axios";
import { getAdminToken, getCustomerToken } from "./storage";

const baseURL = `${import.meta.env.VITE_API_URL || ""}/api`;

export const api = axios.create({ baseURL, timeout: 20000 });

api.interceptors.request.use((config) => {
  const isAdminCall = config.url?.startsWith("/admin");
  const token = isAdminCall ? getAdminToken() : getCustomerToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  // Success: hand over only the useful part
  (response) => {
    // PDFs / images come back as blobs, leave them untouched
    if (response.config.responseType === "blob") return response.data;
    return response.data?.data;
  },
  // Failure: always throw an Error with a message we can show in a toast
  (error) => {
    const message =
      error.response?.data?.message ||
      (error.code === "ECONNABORTED" ? "Request timed out. Please try again." : null) ||
      (error.request ? "Cannot reach the server. Check your internet." : error.message);

    const wrapped = new Error(message);
    wrapped.status = error.response?.status;
    wrapped.details = error.response?.data?.details;
    return Promise.reject(wrapped);
  }
);

// Message to show the user for any caught error
export const getErrorMessage = (error) => error?.message || "Something went wrong";
