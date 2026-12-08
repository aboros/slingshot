import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";

// Connection details come from the running local stack, so no secrets are
// stored in the repo. Requires `supabase start`.
const status = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

/** Bypasses RLS. For test setup and assertions only. */
export const admin: SupabaseClient = createClient(
  status.API_URL,
  status.SECRET_KEY,
  opts,
);

export function anonClient(): SupabaseClient {
  return createClient(status.API_URL, status.PUBLISHABLE_KEY, opts);
}

export type TestUser = { id: string; email: string; client: SupabaseClient };

/** Creates a confirmed user and returns a client signed in as that user. */
export async function createUser(label: string): Promise<TestUser> {
  const email = `${label}-${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  return { id: data.user.id, email, client };
}

export async function deleteUser(user: TestUser): Promise<void> {
  await admin.auth.admin.deleteUser(user.id);
}
