import { createReadStream, existsSync } from "node:fs";
import { join } from "node:path";
import { createReadableStreamFromReadable } from "@remix-run/node";
import type { LoaderFunctionArgs } from "@remix-run/server-runtime";
import {
  getMimeTypeByFilename,
  getFileExtension,
  isAllowedExtension,
  decodePathFragment,
} from "@webstudio-is/sdk";
import { fileUploadPath, isS3AssetStorage } from "~/shared/asset-client";
import { serveS3Asset } from "~/shared/asset-serve.server";

// This route serves generic assets without processing
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const basePath = `/cgi/asset/`;

  const url = new URL(request.url);
  const name = decodePathFragment(url.pathname.slice(basePath.length));

  // Allow direct asset access, and from the same origin
  const refererRawUrl = request.headers.get("referer");
  const refererUrl = refererRawUrl === null ? url : new URL(refererRawUrl);
  if (refererUrl.host !== url.host) {
    throw new Response("Forbidden", {
      status: 403,
    });
  }

  // Support absolute urls locally
  if (URL.canParse(name)) {
    return fetch(name);
  }

  const filePath = join(process.cwd(), fileUploadPath, name);

  // Validate file extension against allowed types
  const extension = getFileExtension(name)?.toLowerCase();
  const contentType = getMimeTypeByFilename(name);
  const isAllowed =
    contentType !== "application/octet-stream" &&
    !!extension &&
    isAllowedExtension(extension);

  if (isS3AssetStorage() && isAllowed) {
    const response = await serveS3Asset({
      name,
      headers: {
        "content-type": contentType,
        "Access-Control-Allow-Origin": url.origin,
      },
    });
    if (response !== undefined) {
      return response;
    }
  }

  if (existsSync(filePath) === false) {
    throw new Response("Not found", {
      status: 404,
    });
  }

  // Reject files with disallowed extensions or MIME types
  if (isAllowed === false) {
    throw new Response("File type not allowed", {
      status: 403,
    });
  }

  return new Response(
    createReadableStreamFromReadable(createReadStream(filePath)),
    {
      headers: {
        "content-type": contentType,
        "Access-Control-Allow-Origin": url.origin,
      },
    }
  );
};
