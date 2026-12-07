import { describe, expect, test, vi } from "vitest";

vi.mock("./context.server", () => ({ createPostgrestContext: vi.fn() }));

const { createAssetKeyResolver } = await import("./asset-key.server");

const workspace = {
  id: "e649ad73-1111-2222-3333-444455556666",
  name: "My workspace",
  isDeleted: false,
};

describe("createAssetKeyResolver", () => {
  test("resolves and caches hits for 10 minutes", async () => {
    let time = 0;
    const loadRow = vi.fn(async () => ({
      uploaderProjectId: "p1",
      workspace,
    }));
    const resolve = createAssetKeyResolver({ loadRow, now: () => time });

    expect(await resolve("a.png")).toBe("my-workspace-e649ad73/p1/a.png");
    time = 9 * 60 * 1000;
    await resolve("a.png");
    expect(loadRow).toHaveBeenCalledTimes(1);
    time = 10 * 60 * 1000 + 1;
    await resolve("a.png");
    expect(loadRow).toHaveBeenCalledTimes(2);
  });

  test("caches misses for only 30 seconds", async () => {
    let time = 0;
    const loadRow = vi.fn(async () => null);
    const resolve = createAssetKeyResolver({ loadRow, now: () => time });

    expect(await resolve("a.png")).toBe("_unassigned/a.png");
    time = 29 * 1000;
    await resolve("a.png");
    expect(loadRow).toHaveBeenCalledTimes(1);
    time = 31 * 1000;
    await resolve("a.png");
    expect(loadRow).toHaveBeenCalledTimes(2);
  });

  test("does not cache lookup errors", async () => {
    const loadRow = vi
      .fn()
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValueOnce({ uploaderProjectId: "p1", workspace: null });
    const resolve = createAssetKeyResolver({ loadRow });
    await expect(resolve("a.png")).rejects.toThrow("db down");
    expect(await resolve("a.png")).toBe("p1/p1/a.png");
  });
});
