import { Skeleton } from "@/components/ui/skeleton";

/** Stands in for a page whose data is on its way: a heading, then rows about the size of what follows. */
export function PageSkeleton({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label}>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="mt-4 h-5 w-full max-w-md" />
      <div className="mt-10 space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    </div>
  );
}
