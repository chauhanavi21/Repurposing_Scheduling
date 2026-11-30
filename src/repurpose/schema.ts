import { z } from "zod";
import { platformIds, type Platform } from "./platforms";
import { transcriptLimits, type DraftRequest } from "./types";

export const draftRequest = z.strictObject({
  transcript: z
    .string()
    .trim()
    .min(transcriptLimits.min)
    .max(transcriptLimits.max),
  formats: z
    .array(z.enum(platformIds))
    .min(1)
    .max(platformIds.length)
    .refine((value) => new Set(value).size === value.length),
  mode: z.enum(["preview", "claude", "sample"]).default("preview"),
}) satisfies z.ZodType<DraftRequest>;

export const ideasOutput = z.strictObject({
  ideas: z.array(z.strictObject({ sourceId: z.string(), point: z.string() })),
});

export const draftsOutput = z.strictObject({
  drafts: z.array(
    z.strictObject({
      platform: z.enum(platformIds),
      title: z.string(),
      body: z.string(),
      sourceId: z.string(),
    }),
  ),
});

export type DraftSeed = z.infer<typeof draftsOutput>["drafts"][number];
export type FormatRequest = {
  platform: Platform;
  count: number;
  characterLimit: number;
};

export function providerSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-7" });
  delete json.$schema;
  return json;
}
