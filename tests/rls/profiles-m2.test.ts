// M2: profile saving, public profile view, avatar storage.
import { beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anonClient,
  createUser,
  failure,
  type TestUser,
} from "./helpers";

const save = (u: TestUser, over: Record<string, unknown> = {}) =>
  u.client.rpc("save_profile", {
    p_display_name: "Test Shooter",
    p_country: "HU",
    p_bio: "Hello",
    p_links: ["https://example.com/me"],
    p_photo_path: null,
    p_show_photo: false,
    p_show_bio: false,
    p_show_links: false,
    ...over,
  });

describe("save_profile", () => {
  let alice: TestUser;
  beforeAll(async () => {
    alice = await createUser("alice-m2");
  });

  it("creates the player at the first save and updates it afterwards (no duplicate)", async () => {
    const first = await save(alice);
    expect(first.error).toBeNull();
    const second = await save(alice, {
      p_display_name: "Renamed",
      p_country: "RO",
    });
    expect(second.data).toBe(first.data);
    const players = await admin
      .from("players")
      .select("id, display_name, country, is_child")
      .eq("user_id", alice.id);
    expect(players.data).toEqual([
      {
        id: first.data,
        display_name: "Renamed",
        country: "RO",
        is_child: false,
      },
    ]);
    const profile = await alice.client
      .from("profiles")
      .select("display_name, country, bio, links")
      .eq("id", alice.id)
      .single();
    expect(profile.data).toMatchObject({
      display_name: "Renamed",
      country: "RO",
      bio: "Hello",
      links: ["https://example.com/me"],
    });
  });

  it("validates input", async () => {
    expect(failure(await save(alice, { p_display_name: "   " }))).toMatch(
      /invalid_display_name/,
    );
    expect(failure(await save(alice, { p_country: "Hungary" }))).toMatch(
      /country/,
    );
    expect(failure(await save(alice, { p_bio: "x".repeat(501) }))).toMatch(
      /bio/,
    );
    expect(
      failure(await save(alice, { p_links: ["http://insecure.example"] })),
    ).toMatch(/links/);
    expect(
      failure(await save(alice, { p_links: ["javascript:alert(1)"] })),
    ).toMatch(/links/);
    expect(
      failure(
        await save(alice, {
          p_links: Array.from({ length: 6 }, (_, i) => `https://e.com/${i}`),
        }),
      ),
    ).toMatch(/links/);
  });

  it("only accepts a photo path in the caller's own folder", async () => {
    expect(
      failure(
        await save(alice, { p_photo_path: `${crypto.randomUUID()}/a.jpg` }),
      ),
    ).toMatch(/invalid_photo_path/);
    expect(
      (await save(alice, { p_photo_path: `${alice.id}/a.jpg` })).error,
    ).toBeNull();
  });

  it("is not callable anonymously, and profiles cannot be written directly", async () => {
    expect(
      failure(
        await anonClient().rpc("save_profile", {
          p_display_name: "x",
          p_country: null,
          p_bio: null,
          p_links: [],
          p_photo_path: null,
          p_show_photo: false,
          p_show_bio: false,
          p_show_links: false,
        }),
      ),
    ).toMatch(/permission denied/i);
    const direct = await alice.client
      .from("profiles")
      .update({ display_name: "Hacked", is_admin: true })
      .eq("id", alice.id);
    expect(direct.error).not.toBeNull();
  });
});

describe("public_profiles", () => {
  it("shows name and country only, until the user opts in; never the email", async () => {
    const u = await createUser("pub");
    const playerId = (
      await save(u, { p_photo_path: `${u.id}/p.png`, p_bio: "Secret bio" })
    ).data;
    let row = (
      await anonClient()
        .from("public_profiles")
        .select("*")
        .eq("user_id", u.id)
        .single()
    ).data;
    expect(row).toEqual({
      user_id: u.id,
      player_id: playerId,
      display_name: "Test Shooter",
      country: "HU",
      photo_path: null,
      bio: null,
      links: [],
    });
    await save(u, {
      p_photo_path: `${u.id}/p.png`,
      p_bio: "Secret bio",
      p_show_photo: true,
      p_show_bio: true,
      p_show_links: true,
    });
    row = (
      await anonClient()
        .from("public_profiles")
        .select("*")
        .eq("user_id", u.id)
        .single()
    ).data;
    expect(row).toMatchObject({
      photo_path: `${u.id}/p.png`,
      bio: "Secret bio",
      links: ["https://example.com/me"],
    });
    expect(JSON.stringify(row)).not.toContain(u.email);
  });

  it("lists nobody who has not saved a profile", async () => {
    const u = await createUser("nopub");
    const { data } = await anonClient()
      .from("public_profiles")
      .select("user_id")
      .eq("user_id", u.id);
    expect(data).toEqual([]);
  });
});

// 1x1 transparent PNG.
const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);

describe("avatar storage", () => {
  it("lets a user write only in their own folder, images only, and serves files publicly", async () => {
    const a = await createUser("av-a");
    const b = await createUser("av-b");
    const own = `${a.id}/me.png`;
    expect(
      (
        await a.client.storage
          .from("avatars")
          .upload(own, PNG, { contentType: "image/png" })
      ).error,
    ).toBeNull();

    const foreign = await b.client.storage
      .from("avatars")
      .upload(`${a.id}/evil.png`, PNG, { contentType: "image/png" });
    expect(foreign.error).not.toBeNull();
    const anon = await anonClient()
      .storage.from("avatars")
      .upload(`${a.id}/anon.png`, PNG, { contentType: "image/png" });
    expect(anon.error).not.toBeNull();
    const notImage = await a.client.storage
      .from("avatars")
      .upload(`${a.id}/x.txt`, new Blob(["hi"]), { contentType: "text/plain" });
    expect(notImage.error).not.toBeNull();
    const tooBig = await a.client.storage
      .from("avatars")
      .upload(`${a.id}/big.png`, new Uint8Array(2 * 1024 * 1024 + 1), {
        contentType: "image/png",
      });
    expect(tooBig.error).not.toBeNull();

    // Public read by URL; others cannot delete it.
    const url = anonClient().storage.from("avatars").getPublicUrl(own)
      .data.publicUrl;
    expect((await fetch(url)).status).toBe(200);
    await b.client.storage.from("avatars").remove([own]);
    expect((await fetch(url)).status).toBe(200);
    expect(
      (await a.client.storage.from("avatars").remove([own])).error,
    ).toBeNull();
  });
});
