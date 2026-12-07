import { describe, expect, test } from "vitest";
import { slugifyWorkspaceName, toClientAssetKey } from "./client-asset-key";

const workspace = {
  id: "e649ad73-1111-2222-3333-444455556666",
  name: "My workspace",
  isDeleted: false,
};
const projectId = "274bc3b4-2ec4-45e7-92df-699f7220f64c";

describe("toClientAssetKey", () => {
  test("uses workspace slug and short id as the client folder", () => {
    expect(toClientAssetKey({ name: "a.png", projectId, workspace })).toBe(
      `my-workspace-e649ad73/${projectId}/a.png`
    );
  });

  test("falls back to the project id for a deleted workspace", () => {
    expect(
      toClientAssetKey({
        name: "a.png",
        projectId,
        workspace: { ...workspace, isDeleted: true },
      })
    ).toBe(`${projectId}/${projectId}/a.png`);
  });

  test("falls back to the project id without a workspace", () => {
    const id = "994287a2-416a-4eba-bcdd-4ad12af5b765";
    expect(
      toClientAssetKey({ name: "a.png", projectId: id, workspace: null })
    ).toBe(`${id}/${id}/a.png`);
  });

  test("uses _unassigned for a missing file row or project", () => {
    expect(
      toClientAssetKey({ name: "a.png", projectId: null, workspace })
    ).toBe("_unassigned/a.png");
    expect(
      toClientAssetKey({ name: "a.png", projectId: undefined, workspace: null })
    ).toBe("_unassigned/a.png");
  });

  test("keeps odd names untouched", () => {
    expect(
      toClientAssetKey({ name: "my file (1)_ab12.png", projectId, workspace })
    ).toBe(`my-workspace-e649ad73/${projectId}/my file (1)_ab12.png`);
  });
});

describe("slugifyWorkspaceName", () => {
  test("lowercases and collapses runs of other chars", () => {
    expect(slugifyWorkspaceName("  Acme & Sons -- Roofing!! ")).toBe(
      "acme-sons-roofing"
    );
  });

  test("cuts to 40 chars", () => {
    expect(slugifyWorkspaceName("a".repeat(60))).toBe("a".repeat(40));
  });

  test("returns workspace when nothing is left", () => {
    expect(slugifyWorkspaceName("!!! ***")).toBe("workspace");
    expect(slugifyWorkspaceName("")).toBe("workspace");
  });
});
