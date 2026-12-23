import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type FieldProps = Omit<ComponentProps<"input">, "id"> & { name: string; label: string; error?: string; hint?: string };

/** Label, input and message, wired together for screen readers. */
export function Field({ label, error, hint, name, className, ...props }: FieldProps) {
  const note = error ?? hint;
  const noteId = `${name}-note`;
  return (
    <div>
      <label htmlFor={name} className="text-[0.9375rem] font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={cn(
          "mt-2 block h-11 w-full rounded-control border border-muted-foreground/50 bg-surface px-3 hover:border-muted-foreground aria-invalid:border-danger",
          className,
        )}
        {...props}
      />
      {note && (
        <p id={noteId} className={cn("mt-1.5 text-sm", error ? "text-danger" : "text-muted-foreground")}>
          {note}
        </p>
      )}
    </div>
  );
}
