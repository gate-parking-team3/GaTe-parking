import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./client";
import { permitApi } from "./permitApi";

describe("permitApi.file", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("fetches the file with the auth header", async () => {
    localStorage.setItem("gate-parking-token", "tok");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("data", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const blob = await permitApi.file("u 1");
    expect(await blob.text()).toBe("data");
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/permits/u%201/file", {
      headers: { Authorization: "Bearer tok" },
    });
  });

  it("maps 404 to a clear message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 404 })),
    );
    await expect(permitApi.file("u1")).rejects.toThrow(
      "No file was uploaded for this permit.",
    );
  });

  it("reports an unreachable server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(permitApi.file("u1")).rejects.toBeInstanceOf(ApiError);
  });
});
