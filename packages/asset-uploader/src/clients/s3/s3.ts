import { Sha256 } from "@aws-crypto/sha256-js";
import { SignatureV4 } from "@smithy/signature-v4";
import type { AssetObjectStore } from "../../client";
import { uploadToS3 } from "./upload";
import { readFromS3, S3ObjectNotFoundError } from "./read";

type S3StorageOptions = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

export type S3ClientOptions = S3StorageOptions & {
  acl?: string;
  maxUploadSize: number;
  /** maps the asset name stored in the DB to the object key in the bucket */
  resolveKey?: (name: string) => Promise<string>;
};

const createS3Signer = (options: S3StorageOptions) =>
  new SignatureV4({
    credentials: {
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
    },
    region: options.region,
    service: "s3",
    sha256: Sha256,
    // Paths are encoded centrally by createS3ObjectUrl.
    uriEscapePath: false,
  });

export const createS3AssetObjectStore = (
  options: S3ClientOptions
): AssetObjectStore => {
  const signer = createS3Signer(options);
  const resolveKey = options.resolveKey ?? (async (name: string) => name);
  const uploadFile: AssetObjectStore["uploadFile"] = async (
    name,
    type,
    data,
    assetInfoFallback,
    assetDataOverride
  ) => {
    return uploadToS3({
      signer,
      name,
      key: await resolveKey(name),
      type,
      data,
      maxSize: options.maxUploadSize,
      endpoint: options.endpoint,
      bucket: options.bucket,
      acl: options.acl,
      assetInfoFallback,
      assetDataOverride,
    });
  };

  const readFile: AssetObjectStore["readFile"] = async (name, range) => {
    const read = (key: string) =>
      readFromS3({
        signer,
        name,
        key,
        range,
        endpoint: options.endpoint,
        bucket: options.bucket,
      });
    const key = await resolveKey(name);
    try {
      return await read(key);
    } catch (error) {
      // objects not copied under the client folder yet live at the flat key
      if (error instanceof S3ObjectNotFoundError && key !== name) {
        return await read(name);
      }
      throw error;
    }
  };

  return { uploadFile, readFile };
};
