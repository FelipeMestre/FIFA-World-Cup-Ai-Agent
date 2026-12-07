import { describe, expect, it } from "vitest";

import { currentUserSchema } from "@/features/auth/schemas/current-user.schema";

describe("currentUserSchema", () => {
  it("accepts a current-user payload from GET /auth/me", () => {
    const user = currentUserSchema.parse({
      id: 1,
      email: "ada@football.ai",
      name: "Ada Scout",
      is_admin: false,
    });

    expect(user.name).toBe("Ada Scout");
  });

  it("reads the guest flag of the session", () => {
    const guest = currentUserSchema.parse({
      id: 2,
      email: "guest-1@guest.example.com",
      name: "Guest",
      is_admin: false,
      is_guest: true,
    });

    expect(guest.is_guest).toBe(true);
  });

  it("treats a payload without the guest flag as a registered session", () => {
    const user = currentUserSchema.parse({
      id: 1,
      email: "ada@football.ai",
      name: "Ada Scout",
      is_admin: false,
    });

    expect(user.is_guest).toBe(false);
  });
});
