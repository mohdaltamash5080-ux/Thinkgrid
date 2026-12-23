import { Button } from "@/components/ui/button";
import { features } from "@/config/site";
import { signInWithGoogle } from "@/server/auth-actions";

export function GoogleButton() {
  if (!features.google) return null;
  return (
    <>
      <form action={signInWithGoogle}>
        <Button type="submit" variant="outline" className="w-full">
          Continue with Google
        </Button>
      </form>
      <p className="my-6 flex items-center gap-4 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        or use your email
      </p>
    </>
  );
}
