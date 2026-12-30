/**
 * Copyright (c) 2026 João Vitor de Lima Braga. All rights reserved.
 * This software is the confidential and proprietary information of João Vitor de Lima Pellegrini Braga.
 * System: HidroCare
 */

// Always use a relative path so the browser fetches from the same host/port
// as the Next.js server — which then proxies to the FastAPI backend via the
// rewrite rule in next.config.ts.
// NEXT_PUBLIC_API_URL is only needed for SSR/server-side calls or if you
// bypass the proxy intentionally.
const apiUrl = "/api/v1";

export async function apiFetch(path: string, init: RequestInit = {}) {
  const token = sessionStorage.getItem("access_token");
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (response.status === 401) {
    location.href = "/login";
    return null;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    const message = Array.isArray(detail)
      ? detail.map((item: { msg?: string }) => item?.msg).filter(Boolean).join("; ")
      : typeof detail === "string"
        ? detail
        : null;
    throw new Error(message || "Não foi possível concluir a operação");
  }
  return response.status === 204 ? null : response.json();
}
