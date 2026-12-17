import { z } from "zod";

export const updateProfileSchema = z
  .object({
    displayName: z.string().min(1).max(50).optional(),
    bio: z.string().max(250).nullable().optional(),
    avatarUrl: z
      .url({ protocol: /^https$/ })
      .nullable()
      .optional(),
    isPublic: z.boolean().optional(),
  })
  .strict();

export const socialLinkSchema = z.object({
  platform: z.enum([
    "instagram",
    "github",
    "linkedin",
    "twitter",
    "website",
    "strava",
  ]),
  url: z
    .string()
    .url()
    .refine((url) => /^https?:\/\//i.test(url)),
});
