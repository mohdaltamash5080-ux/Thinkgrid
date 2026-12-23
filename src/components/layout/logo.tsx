import { site } from "@/config/site";

export function Logo() {
  return (
    <span className="flex items-center gap-2.5 text-[1.0625rem] font-semibold tracking-tight">
      <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
        <rect width="9" height="9" rx="2" className="fill-foreground" />
        <rect x="11" width="9" height="9" rx="2" className="fill-muted-foreground/40" />
        <rect y="11" width="9" height="9" rx="2" className="fill-muted-foreground/40" />
        <rect x="11" y="11" width="9" height="9" rx="2" className="fill-primary" />
      </svg>
      {site.name}
    </span>
  );
}
