const features = [
  {
    name: "Live matches",
    detail: "Share a room code, get the same challenge at the same moment, and watch both scores move.",
  },
] as const;

export function FeaturesSection() {
  return (
    <section id="next" aria-labelledby="next-title" className="border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 md:py-24 lg:grid-cols-[1fr_32rem] lg:gap-20">
        <div>
          <h2 id="next-title" className="text-3xl font-semibold tracking-tight">
            What&apos;s next
          </h2>
          <p className="mt-3 max-w-[44ch] text-muted-foreground">
            This is being built now. It isn&apos;t switched on yet.
          </p>
        </div>
        <ol className="divide-y border-y">
          {features.map((feature) => (
            <li key={feature.name} className="py-6">
              <h3 className="text-lg font-semibold">{feature.name}</h3>
              <p className="mt-1.5 max-w-[60ch] leading-relaxed text-muted-foreground">{feature.detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
