import type { Platform } from "./platforms";

export const transcriptLimits = { min: 120, max: 60_000 };
export const generationTimeoutMs = 55_000;

export type GenerationMode = "preview" | "claude";
export type DraftRequest = {
  transcript: string;
  formats: Platform[];
  mode: GenerationMode | "sample";
};
export type SourceExcerpt = { id: string; text: string };
export type Draft = {
  id: string;
  platform: Platform;
  title: string;
  body: string;
  source: SourceExcerpt;
};
export type DraftResponse = { mode: GenerationMode; drafts: Draft[] };
