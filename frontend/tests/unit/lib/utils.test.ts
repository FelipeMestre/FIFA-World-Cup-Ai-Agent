import { describe, expect, it } from "vitest";

import { cn } from "@/lib/utils";

describe("cn", () => {
  it("keeps a type-scale class next to a text color instead of treating both as colors", () => {
    expect(cn("text-data-lg text-ink-primary")).toBe("text-data-lg text-ink-primary");
    expect(cn("text-body-md", "font-medium text-ink-secondary")).toBe(
      "text-body-md font-medium text-ink-secondary",
    );
    expect(cn("text-label-sm text-ink-muted", "text-brand")).toBe("text-label-sm text-brand");
  });

  it("still lets a later type-scale class replace an earlier one", () => {
    expect(cn("text-body-md", "text-heading-sm")).toBe("text-heading-sm");
  });
});
