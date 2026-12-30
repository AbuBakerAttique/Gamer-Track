"use client";

import { useState } from "react";

/** The global table's game choice: FIFA or Chain Five. Both tables come rendered from the server. */
export function GlobalTablePicker({ fifa, chain }: { fifa: React.ReactNode; chain: React.ReactNode }) {
  const [game, setGame] = useState<"fifa" | "chain">("fifa");
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="label">Global top players</h2>
        <select
          aria-label="Game"
          className="field min-h-9 w-auto py-1 pr-8 text-sm font-semibold"
          value={game}
          onChange={(e) => setGame(e.target.value as "fifa" | "chain")}
        >
          <option value="fifa">FIFA</option>
          <option value="chain">Chain Five</option>
        </select>
      </div>
      {game === "fifa" ? fifa : chain}
    </section>
  );
}
