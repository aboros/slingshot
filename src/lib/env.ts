import { z } from "zod";

// Public settings only. The service-role key is deliberately not part of the
// web app's configuration.
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.url(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/** Validates the public environment and explains what is wrong. */
export function parsePublicEnv(source: Record<string, string | undefined>) {
  const result = publicEnvSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues
    .map(
      (issue) =>
        `  - ${issue.path.join(".")}: ${source[String(issue.path[0])] === undefined ? "missing" : "invalid"}`,
    )
    .join("\n");
  throw new Error(
    `Invalid or missing environment variables:\n${problems}\n` +
      "Set them in .env.local (local) or in the Vercel project settings " +
      "(Production and Preview), then rebuild. See .env.example and the README.",
  );
}

// Values are read with literal property access so Next.js can inline them
// into the client bundle at build time.
export const publicEnv = parsePublicEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});
