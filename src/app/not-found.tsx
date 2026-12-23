import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-5">
      <h1 className="text-3xl font-semibold tracking-tight">There&apos;s no page at this address</h1>
      <p className="mt-3 text-muted-foreground">Check the link for a typo, or start again from the home page.</p>
      <Button asChild className="mt-6 self-start">
        <Link href="/">Go to the home page</Link>
      </Button>
    </main>
  );
}
