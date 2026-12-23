const base = import.meta.env.VITE_API_URL || "";
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${base}/api${path}`, {
    ...init, headers: { "content-type": "application/json", ...(init?.headers || {}) }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body: unknown, headers?: Record<string,string>) => request<T>(path, { method: "POST", body: JSON.stringify(body), headers }),
  patch: <T,>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T,>(path: string) => request<T>(path, { method: "DELETE" })
};
