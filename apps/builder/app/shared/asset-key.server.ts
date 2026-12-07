import {
  toClientAssetKey,
  type ClientAssetKeyWorkspace,
} from "@webstudio-is/asset-uploader";
import { createPostgrestContext } from "./context.server";

export type AssetKeyRow = {
  uploaderProjectId: string | null;
  workspace: ClientAssetKeyWorkspace | null;
} | null;

const maxEntries = 5000;
const hitTtlMs = 10 * 60 * 1000;
const missTtlMs = 30 * 1000;

/**
 * Resolves asset name (DB File.name) to its object key in the bucket:
 * `<client>/<projectId>/<name>`. Results are cached in memory, files without a
 * row (misses) only briefly so a just inserted row is picked up.
 */
export const createAssetKeyResolver = ({
  loadRow,
  now = Date.now,
}: {
  loadRow: (name: string) => Promise<AssetKeyRow>;
  now?: () => number;
}) => {
  const cache = new Map<string, { key: string; expires: number }>();

  return async (name: string): Promise<string> => {
    const cached = cache.get(name);
    if (cached !== undefined) {
      if (cached.expires > now()) {
        return cached.key;
      }
      cache.delete(name);
    }
    const row = await loadRow(name);
    const key = toClientAssetKey({
      name,
      projectId: row?.uploaderProjectId,
      workspace: row?.workspace,
    });
    if (cache.size >= maxEntries) {
      // Map keeps insertion order, drop the oldest entry
      const oldest = cache.keys().next();
      if (oldest.done === false) {
        cache.delete(oldest.value);
      }
    }
    const isMiss = row === null || row.uploaderProjectId === null;
    cache.set(name, {
      key,
      expires: now() + (isMiss ? missTtlMs : hitTtlMs),
    });
    return key;
  };
};

const loadAssetKeyRow = async (name: string): Promise<AssetKeyRow> => {
  const { client } = createPostgrestContext();
  const result = await client
    .from("File")
    .select(
      "uploaderProjectId, project:Project(workspace:Workspace(id, name, isDeleted))"
    )
    .eq("name", name)
    .maybeSingle();
  if (result.error) {
    throw new Error(`Cannot resolve asset key for ${name}`);
  }
  if (result.data === null) {
    return null;
  }
  // embedded to-one relations come back as objects
  const project = result.data.project as unknown as {
    workspace: ClientAssetKeyWorkspace | null;
  } | null;
  return {
    uploaderProjectId: result.data.uploaderProjectId,
    workspace: project?.workspace ?? null,
  };
};

export const resolveAssetObjectKey = createAssetKeyResolver({
  loadRow: loadAssetKeyRow,
});
