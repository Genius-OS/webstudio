import type { AppContext } from "@webstudio-is/trpc-interface/index.server";
import * as projectApi from "@webstudio-is/project/index.server";
import { env } from "../env/env.server";

export type DefaultMerchTemplateClone = {
  id: string;
  title: string;
  authToken: string;
};

export async function loadDefaultMerchTemplateClone(
  context: AppContext,
  request: Request
): Promise<DefaultMerchTemplateClone | undefined> {
  const url = new URL(request.url);
  if (url.searchParams.get("useDefaultMerchTemplate") !== "1") {
    return;
  }
  const projectId = env.DEFAULT_TEMPLATE_PROJECT_ID;
  if (projectId == null || projectId.length === 0) {
    return;
  }
  const { data, error } = await context.postgrest.client
    .from("AuthorizationToken")
    .select("token, canClone, name, projectId")
    .eq("projectId", projectId)
    .eq("canClone", true)
    .order("createdAt", { ascending: true })
    .limit(5);
  if (error || data == null || data.length === 0) {
    return;
  }
  const row = data.find((r) => r.name === "merch-template-clone") ?? data[0];
  if (row?.token == null || row.canClone !== true) {
    return;
  }
  const project = await projectApi.loadById(
    projectId,
    await context.createTokenContext(row.token)
  );
  return {
    id: projectId,
    title: project.title,
    authToken: row.token,
  };
}
