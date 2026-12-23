import { z } from "zod";
import { avatarKeys } from "@/config/avatars";

/** Names that could pass for the people running the site. */
const reserved = /^(admin|administrator|moderator|mod|support|staff|system|official|thinkgrid)\d*$/i;

export const profileSchema = z.object({
  displayName: z
    .string()
    .transform((v) => v.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim())
    .pipe(z.string().min(1, "Enter a name.").max(40, "Use 40 characters or fewer.")),
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{3,20}$/, "Use 3 to 20 letters, numbers or underscores.")
    .refine((v) => !reserved.test(v.replaceAll("_", "")), "That username is reserved. Choose another."),
  avatarKey: z.enum(avatarKeys),
  isPublic: z.boolean(),
});

export type ProfileValues = z.output<typeof profileSchema>;

export interface ProfileState {
  saved?: boolean;
  error?: string;
  fields?: { displayName?: string; username?: string };
}
