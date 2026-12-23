import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading your dashboard">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-16 w-full sm:w-72" />
      </div>
      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="bg-background p-6 lg:p-8">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="mt-6 h-44 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
