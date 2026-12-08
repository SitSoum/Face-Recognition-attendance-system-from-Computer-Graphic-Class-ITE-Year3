export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/+$/, "");

/** Send a request to the configured API and return its successful response. */
export async function apiRequest(path, options) {
  const response = await fetch(API_URL + path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    if (Array.isArray(detail)) throw new Error(detail.map((issue) => issue.msg).join(" "));
    throw new Error(typeof detail === "string" ? detail : "Request failed (" + response.status + ").");
  }
  return response;
}

/** Send a JSON request and return the decoded JSON payload. */
export async function apiJSON(path, options) {
  const response = await apiRequest(path, options);
  return response.json();
}
