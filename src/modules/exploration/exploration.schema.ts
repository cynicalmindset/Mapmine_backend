import { z } from "zod";

export const syncSchema = z.object({
  points: z
    .array(
      z.object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracy: z.number().min(0).max(30),
        recordedAt: z.iso
          .datetime()
          .refine((v) => Date.parse(v) <= Date.now())
          .optional(),
      }),
    )
    .min(1)
    .max(500),
});
