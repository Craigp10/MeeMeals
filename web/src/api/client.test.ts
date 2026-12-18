import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getHealth, request } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("calls same-origin /api and parses JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await getHealth();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/healthz");
    expect(res).toEqual({ status: 200, data: { status: "ok" } });
  });

  it("throws a user-safe ApiError on non-2xx without leaking the body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("pq: SELECT secret", { status: 500 })));
    const err = await request("GET", "/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(500);
    expect(err.message).not.toContain("SELECT");
  });

  it("throws an ApiError when the network is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await request("GET", "/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });
});
