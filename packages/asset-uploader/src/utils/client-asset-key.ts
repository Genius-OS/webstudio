export type ClientAssetKeyWorkspace = {
  id: string;
  name: string;
  isDeleted: boolean;
};

const maxSlugLength = 40;

export const slugifyWorkspaceName = (value: string) => {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxSlugLength);
  return slug === "" ? "workspace" : slug;
};

/**
 * Object key layout for asset storage with one folder per client:
 * `<client>/<projectId>/<name>`, where client is the workspace slug plus the
 * first 8 chars of the workspace id, or the project id when the project has no
 * live workspace. Files without an uploader project go to `_unassigned/<name>`.
 */
export const toClientAssetKey = ({
  name,
  projectId,
  workspace,
}: {
  name: string;
  projectId: string | null | undefined;
  workspace: ClientAssetKeyWorkspace | null | undefined;
}): string => {
  if (projectId === null || projectId === undefined || projectId === "") {
    return `_unassigned/${name}`;
  }
  const client =
    workspace === null || workspace === undefined || workspace.isDeleted
      ? projectId
      : `${slugifyWorkspaceName(workspace.name)}-${workspace.id.slice(0, 8)}`;
  return `${client}/${projectId}/${name}`;
};
