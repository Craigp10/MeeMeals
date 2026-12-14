// The only module that calls fetch. Components and pages go through ./index.
// The base path is same-origin "/api": in production the Go service serves the
// web build; in dev Vite proxies /api to the Go service (vite.config.ts).
export const API_BASE = "/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiResponse<T> = { status: number; data: T };

export async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<ApiResponse<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok) {
    throw new ApiError(res.status, `The server returned an error (${res.status}). Please try again.`);
  }
  const data = res.status === 204 ? undefined : await res.json();
  return { status: res.status, data: data as T };
}

export const getHealth = () => request<{ status: string }>("GET", "/healthz");
