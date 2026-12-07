import type { SignatureV4 } from "@smithy/signature-v4";
import {
  type AssetObjectStore,
  type AssetReadRange,
  validateAssetReadRange,
} from "../../client";
import { createS3ObjectUrl } from "./object-url";
import { createS3FetchHeaders, signS3Request } from "./request-headers";

export class S3ObjectNotFoundError extends Error {
  constructor() {
    super("Asset file not found");
    this.name = "S3ObjectNotFoundError";
  }
}

export const readFromS3 = async ({
  signer,
  name,
  key = name,
  range,
  endpoint,
  bucket,
}: {
  signer: SignatureV4;
  name: string;
  /** object key, defaults to name */
  key?: string;
  range?: AssetReadRange;
  endpoint: string;
  bucket: string;
}): ReturnType<AssetObjectStore["readFile"]> => {
  if (range !== undefined) {
    validateAssetReadRange(range);
  }
  const url = createS3ObjectUrl({ endpoint, bucket, key });
  const headers = {
    "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
    ...(range === undefined
      ? {}
      : { Range: `bytes=${range.offset}-${range.offset + range.length - 1}` }),
  };
  const request = await signS3Request({
    signer,
    url,
    method: "GET",
    headers,
  });
  const response = await fetch(url, {
    method: request.method,
    headers: createS3FetchHeaders(request.headers),
  });
  if (response.status === 404) {
    await response.body?.cancel();
    throw new S3ObjectNotFoundError();
  }
  if (response.ok === false || response.body === null) {
    throw new Error("Cannot read asset file");
  }
  if (range !== undefined && response.status !== 206) {
    throw new Error("Asset storage did not honor the requested range");
  }
  const contentLengthHeader = response.headers.get("content-length");
  const contentLength = Number(contentLengthHeader);
  const totalLength = Number(
    response.headers.get("content-range")?.split("/")[1] ??
      (range === undefined ? contentLengthHeader : undefined)
  );
  return {
    data: response.body as unknown as AsyncIterable<Uint8Array>,
    ...(Number.isFinite(totalLength) ? { totalLength } : {}),
    ...(contentLengthHeader !== null && Number.isFinite(contentLength)
      ? { contentLength }
      : {}),
  };
};
