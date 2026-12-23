"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { loadLiveData, type LiveData } from "@/lib/leaderboard-data";
import { createClient } from "@/lib/supabase/client";
import { useLiveData } from "@/lib/use-live-data";

const CHECK_MS = 30_000;

/**
 * The results of a public tournament page: live only while the tournament is
 * Live. Until it is Finished the status is checked every 30 s while the page is
 * visible; when it changes the server renders the page again (new status,
 * entries and results) and the subscription follows.
 */
export function useTournamentData({
  tournament: { id, status },
  channel,
  initial,
}: {
  tournament: { id: string; status: string };
  channel: string;
  initial: LiveData;
}) {
  const router = useRouter();

  useEffect(() => {
    if (status === "finished") return;
    const supabase = createClient();
    let disposed = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await supabase
        .from("tournaments")
        .select("status")
        .eq("id", id)
        .maybeSingle();
      // No row: back to Draft, the refresh then shows the 404.
      if (!disposed && !error && data?.status !== status) router.refresh();
    };
    const timer = setInterval(() => void check(), CHECK_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, status, router]);

  return useLiveData<LiveData>({
    tournamentId: id,
    channel,
    initial,
    load: loadLiveData,
    keys: ["shots", "forfeits", "shootoffShots"],
    live: status === "live",
  });
}
