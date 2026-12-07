import { describe, expect, test } from "vitest";
import { createS3ObjectUrl } from "./object-url";

describe("createS3ObjectUrl", () => {
  test("encodes each key segment and keeps separators", () => {
    expect(
      createS3ObjectUrl({
        endpoint: "https://storage.example",
        bucket: "assets",
        key: "folder/project one",
      }).pathname
    ).toBe("/assets/folder/project%20one");
  });
});
