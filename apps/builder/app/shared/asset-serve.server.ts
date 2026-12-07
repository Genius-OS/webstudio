import { Readable } from "node:stream";
import { createReadableStreamFromReadable } from "@remix-run/node";
import { createAssetClient, isS3AssetStorage } from "./asset-client";

// Without the object size, open ended ranges are served in chunks
const maxRangeLength = 4 * 1024 * 1024;

export const immutableCacheControl = "public, max-age=31536000, immutable";

type AssetRange = { offset: number; length: number };

/**
 * Parses a single `bytes=start-end` range. Suffix ranges (`bytes=-N`) and
 * multi ranges are not supported and are served as a full response.
 */
export const parseRangeHeader = (
  header: string | null
): AssetRange | undefined => {
  const match = header?.match(/^bytes=(\d+)-(\d*)$/);
  if (match === null || match === undefined) {
    return;
  }
  const offset = Number(match[1]);
  const end = match[2] === "" ? undefined : Number(match[2]);
  if (Number.isSafeInteger(offset) === false) {
    return;
  }
  if (end === undefined) {
    return { offset, length: maxRangeLength };
  }
  if (end < offset) {
    return;
  }
  return { offset, length: Math.min(end - offset + 1, maxRangeLength) };
};

/**
 * Serves an asset from S3 through Studio (the bucket stays private).
 * Returns undefined when S3 is not configured or the object is not there,
 * so callers can fall back to the local volume.
 */
export const serveS3Asset = async ({
  name,
  headers,
  rangeHeader = null,
}: {
  name: string;
  headers: Record<string, string>;
  rangeHeader?: string | null;
}): Promise<Response | undefined> => {
  if (isS3AssetStorage() === false) {
    return;
  }
  const range = parseRangeHeader(rangeHeader);
  let result;
  try {
    result = await createAssetClient().readFile(name, range);
  } catch {
    // not found in S3 (neither client key nor flat key) or storage error
    return;
  }
  const body = createReadableStreamFromReadable(Readable.from(result.data));
  const responseHeaders: Record<string, string> = {
    ...headers,
    "cache-control": immutableCacheControl,
  };
  if (result.contentLength !== undefined) {
    responseHeaders["content-length"] = `${result.contentLength}`;
  }
  if (range === undefined) {
    return new Response(body, { headers: responseHeaders });
  }
  const length = result.contentLength ?? range.length;
  responseHeaders["content-range"] = `bytes ${range.offset}-${
    range.offset + length - 1
  }/${result.totalLength ?? "*"}`;
  return new Response(body, { status: 206, headers: responseHeaders });
};
