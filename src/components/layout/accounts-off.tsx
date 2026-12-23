export function AccountsOff({ title }: { title: string }) {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 max-w-[56ch] leading-relaxed text-muted-foreground">
        This needs accounts, which aren&apos;t set up on this copy of ThinkGrid yet. The README explains how. Every game
        still works without one.
      </p>
    </>
  );
}
