import { ClosingCta } from "@/components/landing/closing-cta";
import { DailySection } from "@/components/landing/daily-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { GamesSection } from "@/components/landing/games-section";
import { Hero } from "@/components/landing/hero";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <GamesSection />
        <DailySection />
        <FeaturesSection />
        <ClosingCta />
      </main>
      <SiteFooter />
    </>
  );
}
