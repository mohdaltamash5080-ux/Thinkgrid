import Link from "next/link";
import { InstallApp } from "@/components/pwa/install-app";
import { Button } from "@/components/ui/button";
import { features } from "@/config/site";

export function FeaturesSection() {
  return (
    <div className="border-t">
      <div className="mx-auto grid max-w-6xl gap-14 px-5 py-16 sm:px-8 md:grid-cols-2 md:gap-20 md:py-24">
        {features.accounts && (
          <section aria-labelledby="live-title">
            <h2 id="live-title" className="text-xl font-semibold">
              Play someone live
            </h2>
            <p className="mt-2 max-w-[56ch] leading-relaxed text-muted-foreground">
              Open a room, share its code, and get the same puzzle at the same moment. Both scores move as you play, and the
              server decides who won.
            </p>
            <Button asChild variant="outline" className="mt-5">
              <Link href="/live">Go to live matches</Link>
            </Button>
          </section>
        )}
        <InstallApp />
      </div>
    </div>
  );
}
