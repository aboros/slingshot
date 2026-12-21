"use client";

import { Button } from "@/components/ui/button";
import {
  StatusMessage,
  useStatusMessage,
  type StatusTone,
} from "@/components/ds";

const tones: StatusTone[] = ["success", "error", "warning", "info"];
const sample: Record<StatusTone, string> = {
  success: "Rules saved.",
  error: "That did not work.",
  warning: "Entries are locked once the tournament is live.",
  info: "Scores update live on the leaderboard.",
};

/** Static states (light and dark) plus buttons that fire the live slot under the header. */
export function StatusDemo() {
  const { show } = useStatusMessage();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {tones.map((tone) => (
          <Button
            key={tone}
            variant="outline"
            size="touch"
            onClick={() => show({ tone, message: sample[tone] })}
          >
            Show {tone}
          </Button>
        ))}
      </div>
      {(["light", "dark"] as const).map((scheme) => (
        <div
          key={scheme}
          className={`${scheme} -mx-4 flex flex-col gap-3 bg-background py-3 text-foreground`}
        >
          {tones.map((tone) => (
            <StatusMessage
              key={tone}
              tone={tone}
              message={sample[tone]}
              progress={60}
              closeLabel="Close"
            />
          ))}
        </div>
      ))}
    </div>
  );
}
