const features = [
  {
    title: "Whose turn is it?",
    text: "A fair queue, so nobody sits out all night and nobody plays every match.",
  },
  {
    title: "Record matches",
    text: "1v1 or 2v2, with clubs, goals and half length.",
  },
  {
    title: "See who is on top",
    text: "A skill rating and a Goal Points table for your group.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-bold tracking-tight">BaariBoard</h1>
        <p className="text-lg opacity-70">
          Run your EA FC game night from one phone.
        </p>
      </header>
      <ul className="flex flex-col gap-3">
        {features.map((feature) => (
          <li key={feature.title} className="rounded-xl border border-foreground/15 p-4">
            <h2 className="font-semibold">{feature.title}</h2>
            <p className="text-sm opacity-70">{feature.text}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm opacity-60">Coming soon.</p>
    </main>
  );
}
