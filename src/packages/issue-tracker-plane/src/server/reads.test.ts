import { describe, expect, it } from "@effect/vitest";
import { vi } from "vite-plus/test";
import { PlaneReads } from "./reads.ts";

describe("Plane request handling", () => {
  it("shares pending reads, caches metadata per connection and expires it", async () => {
    const reads = new PlaneReads();
    const url = new URL(
      "https://plane.example.org/api/v1/workspaces/a/projects/p/project-members/",
    );
    const load = vi.fn(async () => ["member"]);
    using clock = vi.spyOn(Date, "now").mockReturnValue(100);
    await Promise.all([reads.read(url, load), reads.read(url, load)]);
    await reads.read(url, load);
    expect(load).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(60_100);
    await reads.read(url, load);
    await new PlaneReads().read(url, load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("does not cache errors, lists or reads spanning a write", async () => {
    const reads = new PlaneReads();
    const url = new URL("https://plane.example.org/work-items/");
    const load = vi.fn(async () => 1);
    await expect(
      reads.read(url, async () => {
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");
    const first = reads.read(url, load);
    reads.afterWrite();
    await reads.read(url, load);
    await first;
    await reads.read(url, load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("retries throttled reads at most twice and never replays writes", async () => {
    for (const method of ["GET", "POST", "PATCH"]) {
      const once = vi.fn(
        async () => new Response(null, { status: 429, headers: { "retry-after": "0" } }),
      );
      const response = await new PlaneReads().send(method, once);
      expect(response.status).toBe(429);
      expect(once).toHaveBeenCalledTimes(method === "GET" ? 3 : 1);
    }
  });

  it("shares a long server cooldown across requests without retrying early", async () => {
    const reads = new PlaneReads();
    const once = vi.fn(
      async () => new Response(null, { status: 429, headers: { "retry-after": "60" } }),
    );
    await reads.send("GET", once);
    await expect(reads.send("GET", once)).rejects.toMatchObject({ statusCode: 429 });
    expect(once).toHaveBeenCalledTimes(1);
  });

  it("recovers after a transient 429", async () => {
    const once = vi
      .fn(async () => Response.json([]))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "retry-after": "0" } }));
    expect((await new PlaneReads().send("GET", once)).status).toBe(200);
    expect(once).toHaveBeenCalledTimes(2);
  });
});
