import { navLinks, site } from "@/config/site";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-[1fr_auto]">
        <div>
          <Logo />
          <p className="mt-3 text-muted-foreground">{site.tagline}</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-3">
          {navLinks.map((link) => (
            <a key={link.href} href={link.href} className="text-[0.9375rem] text-muted-foreground hover:text-foreground">
              {link.label}
            </a>
          ))}
        </nav>
        <p className="max-w-[65ch] text-sm text-muted-foreground md:col-span-2">
          ThinkGrid scores show how you did in a game. They are not an IQ test, a medical assessment or a measure of
          cognitive health.
        </p>
      </div>
    </footer>
  );
}
