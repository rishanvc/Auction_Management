import { useEffect, useState } from "react";

// The admin and a manager can be signed in on the same device, so each has its own token.
const TOKEN_KEYS = { admin: "auction-admin-token", manager: "auction-manager-token" };

export function getToken(role = "admin") {
  return localStorage.getItem(TOKEN_KEYS[role]);
}

export function setToken(token, role = "admin") {
  if (token) localStorage.setItem(TOKEN_KEYS[role], token);
  else localStorage.removeItem(TOKEN_KEYS[role]);
  window.dispatchEvent(new Event("auth-changed"));
}

/** The stored token for a role, kept up to date across tabs. */
export function useToken(role = "admin") {
  const [token, setLocal] = useState(() => getToken(role));
  useEffect(() => {
    const sync = () => setLocal(getToken(role));
    window.addEventListener("auth-changed", sync);
    window.addEventListener("storage", sync); // signed in or out in another tab
    return () => {
      window.removeEventListener("auth-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, [role]);
  return token;
}

/** The team a manager token belongs to ("team-3.<expires>.<signature>" → 3). */
export function teamIdFromToken(token) {
  const match = /^team-(\d+)\./.exec(token || "");
  return match ? Number(match[1]) : null;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Calls the Python API. `as` picks which sign-in to send: "admin" (default), "manager" or null.
 * Returns the parsed JSON, or null for an empty reply.
 */
export async function api(path, { method = "GET", json, body, headers = {}, as = "admin" } = {}) {
  const token = as ? getToken(as) : null;
  const allHeaders = { ...headers };
  if (token) allHeaders.Authorization = `Bearer ${token}`;
  if (json !== undefined) {
    allHeaders["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: allHeaders, body });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check the internet connection.");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    // Only if it's still the same sign-in: a late reply must not undo a newer one.
    if (res.status === 401 && token && getToken(as) === token) setToken(null, as);
    throw new ApiError(res.status, data?.detail || `Something went wrong (error ${res.status}).`);
  }
  return data;
}
