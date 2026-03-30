import { z } from "zod";

export const movieSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(200, "Title must be under 200 characters"),
});

export type Movie = z.infer<typeof movieSchema>;
