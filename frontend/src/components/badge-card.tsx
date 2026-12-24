/** One badge: icon, name and how to earn it. Not earned yet: the icon is blurred and greyed; the name and how to earn it stay readable. */
export function BadgeCard({
  icon,
  name,
  how,
  earned,
  footer,
}: {
  icon: string;
  name: string;
  how: string;
  earned: boolean;
  footer?: React.ReactNode;
}) {
  return (
    <li className={`card flex items-start gap-3 p-4 ${earned ? "border-accent/30" : "bg-surface/60"}`}>
      <span
        className={`grid size-12 shrink-0 place-items-center rounded-2xl text-2xl ${earned ? "bg-accent/10" : "bg-raised blur-[2px] grayscale"}`}
        aria-hidden
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className={`font-bold ${earned ? "" : "text-foreground/80"}`}>{name}</span>
          {!earned && <span className="tag text-muted">Locked</span>}
          <span className="sr-only">{earned ? "earned" : "not earned yet"}</span>
        </span>
        <span className="text-sm text-muted">{how}</span>
        {footer}
      </span>
    </li>
  );
}
