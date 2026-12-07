import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  s3: true,
  uploadPath: "",
  readFile: vi.fn(),
}));

vi.mock("~/shared/asset-client", () => ({
  get fileUploadPath() {
    return state.uploadPath;
  },
  isS3AssetStorage: () => state.s3,
  createAssetClient: () => ({ readFile: state.readFile }),
}));
vi.mock("~/env/env.server", () => ({ default: {} }));

const { loader: assetLoader } = await import("../routes/cgi.asset.$");
const { loader: videoLoader } = await import("../routes/cgi.video.$");

const stream = (text: string) => ({
  async *[Symbol.asyncIterator]() {
    yield new TextEncoder().encode(text);
  },
});

const call = (
  loader: typeof assetLoader,
  path: string,
  headers: Record<string, string> = {}
) =>
  loader({
    request: new Request(`http://studio.test${path}`, { headers }),
    params: {},
    context: {},
  }).then(
    (response) => response as Response,
    (thrown) => thrown as Response
  );

beforeEach(() => {
  state.s3 = true;
  state.readFile.mockReset();
  const dir = mkdtempSync(join(tmpdir(), "assets-"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "local.txt"), "from-disk");
  state.uploadPath = relative(process.cwd(), dir);
});

describe("cgi.asset route with S3", () => {
  test("serves an S3 hit with immutable cache headers", async () => {
    state.readFile.mockResolvedValue({ data: stream("from-s3") });
    const response = await call(assetLoader, "/cgi/asset/local.txt");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("from-s3");
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable"
    );
    expect(response.headers.get("content-type")).toContain("text/plain");
  });

  test("falls back to the local file on an S3 miss", async () => {
    state.readFile.mockRejectedValue(new Error("not found"));
    const response = await call(assetLoader, "/cgi/asset/local.txt");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("from-disk");
    expect(response.headers.get("cache-control")).toBeNull();
  });

  test("returns 404 when both S3 and disk miss", async () => {
    state.readFile.mockRejectedValue(new Error("not found"));
    const response = await call(assetLoader, "/cgi/asset/missing.txt");
    expect(response.status).toBe(404);
  });

  test("keeps the cross origin referer check", async () => {
    const response = await call(assetLoader, "/cgi/asset/local.txt", {
      referer: "http://evil.test/page",
    });
    expect(response.status).toBe(403);
    expect(state.readFile).not.toHaveBeenCalled();
  });

  test("rejects disallowed extensions without reading S3", async () => {
    const response = await call(assetLoader, "/cgi/asset/run.exe");
    expect(response.status).toBe(404);
    expect(state.readFile).not.toHaveBeenCalled();
  });
});

describe("cgi.video route with S3", () => {
  test("serves a ranged request as 206 with Content-Range", async () => {
    state.readFile.mockResolvedValue({
      data: stream("abcd"),
      contentLength: 4,
      totalLength: 100,
    });
    const response = await call(videoLoader, "/cgi/video/clip.mp4", {
      range: "bytes=10-13",
    });
    expect(state.readFile).toHaveBeenCalledWith("clip.mp4", {
      offset: 10,
      length: 4,
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 10-13/100");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect(await response.text()).toBe("abcd");
  });

  test("serves the whole object without a range", async () => {
    state.readFile.mockResolvedValue({
      data: stream("video"),
      contentLength: 5,
    });
    const response = await call(videoLoader, "/cgi/video/clip.mp4");
    expect(state.readFile).toHaveBeenCalledWith("clip.mp4", undefined);
    expect(response.status).toBe(200);
    expect(response.headers.get("accept-ranges")).toBe("bytes");
  });
});
