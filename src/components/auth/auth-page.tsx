import type { ReactNode } from "react";
import { features } from "@/config/site";

export function AuthPage({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {intro && <p className="mt-3 leading-relaxed text-muted-foreground">{intro}</p>}
      <div className="mt-8">
        {features.accounts ? (
          children
        ) : (
          <p role="status" className="rounded-control border bg-surface p-4 leading-relaxed">
            Accounts aren&apos;t set up on this copy of ThinkGrid yet. The README explains how to connect Supabase. You can
            still play from the home page.
          </p>
        )}
      </div>
    </>
  );
}

export const linkStyle = "font-medium text-foreground underline underline-offset-4 hover:text-primary";
