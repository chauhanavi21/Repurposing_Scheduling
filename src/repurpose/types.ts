import type { Platform } from "./platforms";

export const transcriptLimits = { min: 120, max: 60_000 };
export const generationTimeoutMs = 55_000;
export const captionFormats = ["srt", "vtt"] as const;
export const captionFileMaxBytes = 1024 * 1024;

export type CaptionFile = {
  format: (typeof captionFormats)[number];
  content: string;
};
export type CaptionRange = { startMs: number; endMs: number };
export type CaptionCue = CaptionRange & { text: string };

export type GenerationMode = "preview" | "claude";
export type DraftRequest = {
  formats: Platform[];
  mode: GenerationMode | "sample";
} & ({ transcript: string } | { captions: CaptionFile });
export type SourceExcerpt = {
  id: string;
  text: string;
  timeRange?: CaptionRange;
};
export type Draft = {
  id: string;
  platform: Platform;
  title: string;
  body: string;
  source: SourceExcerpt;
};
export type DraftResponse = { mode: GenerationMode; drafts: Draft[] };
