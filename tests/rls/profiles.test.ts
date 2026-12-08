import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anonClient,
  createUser,
  deleteUser,
  type TestUser,
} from "./helpers";

describe("profiles RLS", () => {
  let alice: TestUser;
  let bob: TestUser;

  beforeAll(async () => {
    alice = await createUser("alice");
    bob = await createUser("bob");
  });

  afterAll(async () => {
    await deleteUser(alice);
    await deleteUser(bob);
  });

  it("creates a profile with no roles for every new user", async () => {
    const { data } = await admin
      .from("profiles")
      .select("is_admin, is_organiser")
      .eq("id", alice.id)
      .single();
    expect(data).toEqual({ is_admin: false, is_organiser: false });
  });

  it("lets a user read their own profile", async () => {
    const { data, error } = await alice.client.from("profiles").select("id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: alice.id }]);
  });

  it("does not let a user read another user's profile", async () => {
    const { data } = await alice.client
      .from("profiles")
      .select("id")
      .eq("id", bob.id);
    expect(data).toEqual([]);
  });

  it("does not let an anonymous visitor read profiles", async () => {
    const { data, error } = await anonClient().from("profiles").select("id");
    expect(data ?? []).toEqual([]);
    expect(error).not.toBeNull();
  });

  it("does not let a user promote themselves", async () => {
    const { error } = await alice.client
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", alice.id);
    expect(error).not.toBeNull();

    const { data } = await admin
      .from("profiles")
      .select("is_admin")
      .eq("id", alice.id)
      .single();
    expect(data?.is_admin).toBe(false);
  });

  it("does not let a user insert or delete profiles", async () => {
    const insert = await alice.client
      .from("profiles")
      .insert({ id: crypto.randomUUID() });
    expect(insert.error).not.toBeNull();
    const del = await alice.client.from("profiles").delete().eq("id", alice.id);
    expect(del.error).not.toBeNull();
    const { data } = await admin
      .from("profiles")
      .select("id")
      .eq("id", alice.id);
    expect(data).toHaveLength(1);
  });
});
