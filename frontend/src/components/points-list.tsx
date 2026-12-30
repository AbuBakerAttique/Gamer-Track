/** The points rule as a short list: what happens, and the points for it. */
export function Simple({ rows }: { rows: [string, string][] }) {
  return (
    <ul className="flex flex-col divide-y divide-foreground/5 rounded-2xl bg-raised text-base">
      {rows.map(([what, pts]) => (
        <li key={what} className="flex items-center justify-between px-4 py-2.5">
          <span>{what}</span>
          <b className="tabular-nums">{pts}</b>
        </li>
      ))}
    </ul>
  );
}
