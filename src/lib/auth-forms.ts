import { z } from "zod";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter an email address, like name@example.com."));
const newPassword = z
  .string()
  .min(10, "Use at least 10 characters.")
  // bcrypt, which Supabase uses, ignores everything past 72 bytes.
  .refine((v) => new TextEncoder().encode(v).length <= 72, "Use 72 characters or fewer.");

export const signInSchema = z.object({ email, password: z.string().min(1, "Enter your password.") });
export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, "Enter a name.").max(40, "Use 40 characters or fewer."),
  email,
  password: newPassword,
});
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ password: newPassword });

export interface FormState {
  /** Set when the form is finished and should be replaced by this message. */
  done?: string;
  error?: string;
  fields?: Partial<Record<"displayName" | "email" | "password", string>>;
  /** Typed values to put back after an error. Never the password. */
  values?: { displayName?: string; email?: string };
}
