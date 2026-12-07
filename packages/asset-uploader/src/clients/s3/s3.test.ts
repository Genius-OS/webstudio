import { afterEach, describe, expect, test, vi } from "vitest";
import { createS3AssetObjectStore } from "./s3";

afterEach(() => vi.unstubAllGlobals());

const options = {
  endpoint: "https://storage.example",
  region: "auto",
  accessKeyId: "fake-key",
  secretAccessKey: "fake-secret",
  bucket: "assets",
  maxUploadSize: 1024 * 1024,
};

const clientKey = "acme-12345678/proj-1/a_hash.txt";

const streamOf = (text: string) => ({
  async *[Symbol.asyncIterator]() {
    yield new TextEncoder().encode(text);
  },
});

describe("createS3AssetObjectStore resolveKey", () => {
  test("uploads to the resolved key and returns the plain name data", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const resolveKey = vi.fn(async () => clientKey);
    const store = createS3AssetObjectStore({ ...options, resolveKey });

    await store.uploadFile("a_hash.txt", "file", streamOf("hello"), undefined);

    expect(resolveKey).toHaveBeenCalledWith("a_hash.txt");
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe(`/assets/${clientKey}`);
    expect(init.method).toBe("PUT");
  });

  test("reads the resolved key", async () => {
    const fetch = vi.fn(
      async () => new Response("body", { headers: { "content-length": "4" } })
    );
    vi.stubGlobal("fetch", fetch);
    const store = createS3AssetObjectStore({
      ...options,
      resolveKey: async () => clientKey,
    });

    const result = await store.readFile("a_hash.txt");

    expect(result.contentLength).toBe(4);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((fetch.mock.calls[0] as unknown as [URL])[0].pathname).toBe(
      `/assets/${clientKey}`
    );
  });

  test("falls back to the flat legacy key on 404", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 404 }))
      .mockResolvedValueOnce(
        new Response("legacy", { headers: { "content-length": "6" } })
      );
    vi.stubGlobal("fetch", fetch);
    const store = createS3AssetObjectStore({
      ...options,
      resolveKey: async () => clientKey,
    });

    const result = await store.readFile("a_hash.txt");

    expect(result.contentLength).toBe(6);
    const paths = fetch.mock.calls.map(
      (call: unknown[]) => (call[0] as URL).pathname
    );
    expect(paths).toEqual([`/assets/${clientKey}`, "/assets/a_hash.txt"]);
  });

  test("throws when both keys miss", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 404 }))
    );
    const store = createS3AssetObjectStore({
      ...options,
      resolveKey: async () => clientKey,
    });
    await expect(store.readFile("a_hash.txt")).rejects.toThrow();
  });

  test("uses the name as the key without resolveKey", async () => {
    const fetch = vi.fn(async () => new Response("body"));
    vi.stubGlobal("fetch", fetch);
    await createS3AssetObjectStore(options).readFile("a_hash.txt");
    expect((fetch.mock.calls[0] as unknown as [URL])[0].pathname).toBe(
      "/assets/a_hash.txt"
    );
  });
});
