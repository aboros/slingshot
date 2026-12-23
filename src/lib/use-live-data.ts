"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/client";

type Db = SupabaseClient<Database>;
type Row = { id: string };

/** The append-only tables in the Realtime publication, by the key that holds their live rows. */
const TABLES = {
  shots: "shots",
  forfeits: "forfeits",
  shootoffShots: "shootoff_shots",
} as const;
type LiveKey = keyof typeof TABLES;

type LiveRows = Partial<Record<LiveKey, Row[]>>;

const RESYNC_MS = 30_000;

/**
 * Live rows of one tournament: subscribe first, then load, then apply what
 * arrived meanwhile. Reloads on (re)subscribe, when the tab becomes visible and
 * every 30 s. A failed reload keeps what is already there.
 *
 * `initial` may be null (nothing loaded yet); changes before the first load are
 * then ignored, the load contains them. `load` and `keys` are read once per
 * tournament. `update` changes the data in step with the reloads.
 *
 * With `live: false` there is no subscription and no polling: the data is
 * `initial`, taken again whenever a server refresh delivers a new one.
 */
export function useLiveData<D extends LiveRows | null>(options: {
  tournamentId: string;
  channel: string;
  initial: D;
  load: (supabase: Db, tournamentId: string) => Promise<NonNullable<D>>;
  keys: readonly LiveKey[];
  live?: boolean;
}) {
  const { tournamentId, channel: name, initial, live = true } = options;
  const [data, setData] = useState<D>(initial);
  // State adjusted during render, the documented alternative to an effect.
  const [seenInitial, setSeenInitial] = useState(initial);
  if (!live && initial !== seenInitial) {
    setSeenInitial(initial);
    setData(initial);
  }
  const [connected, setConnected] = useState(true);
  const once = useRef(options);
  const applyRef = useRef<(fn: (d: D) => D) => void>(() => {});

  useEffect(() => {
    if (!live) return;
    const { load, keys } = once.current;
    const supabase = createClient();
    let loading = false;
    let buffer: ((d: D) => D)[] = [];
    let disposed = false;

    const apply = (fn: (d: D) => D) => {
      if (loading) buffer.push(fn);
      setData(fn);
    };
    applyRef.current = apply;
    const resync = async () => {
      if (loading) return;
      loading = true;
      buffer = [];
      try {
        const fresh = await load(supabase, tournamentId);
        // Changes that arrived while loading may be missing from the snapshot.
        const pending = buffer;
        if (!disposed) setData(pending.reduce<D>((d, fn) => fn(d), fresh as D));
      } catch {
        /* offline or a failed request: the next reload tries again */
      } finally {
        loading = false;
        buffer = [];
      }
    };

    // The same event may be applied after a reload that already contains it:
    // every change is idempotent by row id.
    const change = (key: LiveKey, row: Row, add: boolean) =>
      apply((d) => {
        const list = d?.[key];
        if (!list) return d;
        if (!add) return { ...d, [key]: list.filter((x) => x.id !== row.id) };
        if (list.some((x) => x.id === row.id)) return d;
        return { ...d, [key]: [...list, row] };
      });

    const channel = supabase.channel(`${name}-${tournamentId}`);
    for (const key of keys) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: TABLES[key],
          filter: `tournament_id=eq.${tournamentId}`,
        },
        (p) => {
          const row = p.new as Row & { voided_at: string | null };
          if (p.eventType === "INSERT" && !row.voided_at) {
            change(key, row, true);
            // A new shoot-off is only announced by its first shot: reload the
            // structure.
            if (key === "shootoffShots") void resync();
          } else if (p.eventType === "UPDATE" && row.voided_at)
            change(key, row, false);
        },
      );
    }
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnected(true);
        void resync();
        // SUBSCRIBED can precede the server streaming changes (see
        // docs/schema.md): a second load shortly after closes that gap.
        setTimeout(() => void resync(), 2500);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setConnected(false);
      }
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") void resync();
    };
    document.addEventListener("visibilitychange", onVisible);
    // Safety net: setup changes (entries, rules) and missed events.
    const timer = setInterval(() => void resync(), RESYNC_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [tournamentId, name, live]);

  const update = useCallback((fn: (d: D) => D) => applyRef.current(fn), []);
  return { data, connected, update };
}
