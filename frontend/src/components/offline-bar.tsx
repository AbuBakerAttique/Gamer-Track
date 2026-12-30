"use client";

/** "Offline · last updated 9:41": the screen shows data saved on this phone, not live data. */
export function OfflineBar({ savedAt }: { savedAt: string | null }) {
  if (!savedAt) return null;
  const at = new Date(savedAt);
  const today = at.toDateString() === new Date().toDateString();
  const when = today
    ? at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : at.toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <p role="status" className="flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background">
      <span className="size-2 shrink-0 rounded-full bg-background" aria-hidden />
      Offline · last updated {when}
    </p>
  );
}
