import { describe, expect, it } from "vitest";

// Provide valid values so importing the module (which parses process.env) works.
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-key";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

const { parsePublicEnv } = await import("./env");

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "key",
  NEXT_PUBLIC_SITE_URL: "https://csuzli.com",
};

describe("parsePublicEnv", () => {
  it("accepts a complete environment", () => {
    expect(parsePublicEnv(valid)).toEqual(valid);
  });

  it("names every missing variable and says where to set it", () => {
    expect(() => parsePublicEnv({})).toThrowError(
      /NEXT_PUBLIC_SUPABASE_URL: missing[\s\S]*NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: missing[\s\S]*NEXT_PUBLIC_SITE_URL: missing[\s\S]*Vercel/,
    );
  });

  it("reports an invalid URL as invalid, not missing", () => {
    expect(() =>
      parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: "not a url" }),
    ).toThrowError(/NEXT_PUBLIC_SITE_URL: invalid/);
  });
});
