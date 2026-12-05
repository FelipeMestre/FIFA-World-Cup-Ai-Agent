import { describe, expect, it } from "vitest";

import { safeNextPath } from "@/lib/auth/safe-next-path";

describe("safeNextPath", () => {
  it("keeps an in-app path", () => {
    expect(safeNextPath("/home/abc-123")).toBe("/home/abc-123");
  });

  it.each([
    ["missing", null],
    ["absolute URL", "https://evil.example.com/home"],
    ["protocol-relative URL", "//evil.example.com"],
    ["backslash trick", "/\\evil.example.com"],
    ["relative path", "home"],
  ])("falls back to /home for a %s", (_label, next) => {
    expect(safeNextPath(next)).toBe("/home");
  });
});
