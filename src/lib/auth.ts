import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

export type Viewer = {
  id: string;
  email: string;
  isAdmin: boolean;
  isOrganiser: boolean;
  displayName: string | null;
};

/** The signed-in user and their role flags, or null. RLS limits the read to the own profile. */
export async function getViewer(): Promise<Viewer | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin, is_organiser, display_name")
    .eq("id", claims.sub)
    .maybeSingle();
  return {
    id: claims.sub,
    email: String(claims.email ?? ""),
    isAdmin: profile?.is_admin ?? false,
    isOrganiser: profile?.is_organiser ?? false,
    displayName: profile?.display_name ?? null,
  };
}

export async function requireViewer(locale: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect({ href: "/login", locale });
  return viewer!;
}

/** Admin pages: UI convenience only; the database enforces every operation. */
export async function requireAdmin(locale: string): Promise<Viewer> {
  const viewer = await requireViewer(locale);
  if (!viewer.isAdmin) redirect({ href: "/", locale });
  return viewer;
}

/** Stable error code from a database error message ("player_is_child: ..." gives "player_is_child"). */
export function dbErrorCode(message: string | undefined): string | null {
  const m = message?.match(/^([a-z_]+)(?::|$)/);
  return m ? m[1] : null;
}
