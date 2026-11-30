import { z } from "zod";
import { platformIds, type Platform } from "./platforms";
import {
  captionFileMaxBytes,
  captionFormats,
  transcriptLimits,
  type DraftRequest,
} from "./types";

const requestFields = {
  formats: z
    .array(z.enum(platformIds))
    .min(1)
    .max(platformIds.length)
    .refine((value) => new Set(value).size === value.length),
  mode: z.enum(["preview", "claude", "sample"]).default("preview"),
};

export const draftRequest = z.union([
  z.strictObject({
    ...requestFields,
    transcript: z
      .string()
      .trim()
      .min(transcriptLimits.min)
      .max(transcriptLimits.max),
  }),
  z.strictObject({
    ...requestFields,
    captions: z.strictObject({
      format: z.enum(captionFormats),
      content: z.string().max(captionFileMaxBytes),
    }),
  }),
]) satisfies z.ZodType<DraftRequest>;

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
