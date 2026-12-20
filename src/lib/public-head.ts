import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// Cheap existence checks shared by an `[id]/layout.tsx` and its pages. React
// `cache` makes the layout and the page read the row once per request. The
// layouts call `notFound()` before any `loading.tsx` boundary below them, so
// unknown ids still get a real 404 status (see e2e/public.spec.ts).

/** RLS hides Draft tournaments from everyone but their managers. */
export const getTournamentHead = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tournaments")
    .select("id, name, event_date, venue, status, owner_id")
    .eq("id", id)
    .maybeSingle();
  return data;
});

/** RLS: visible through an entry in a non-Draft tournament. Children have no public page (PRD 7, 8.9). */
export const getPublicPlayer = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("players")
    .select("id, display_name, country, is_child")
    .eq("id", id)
    .maybeSingle();
  return !data || data.is_child ? null : data;
});
