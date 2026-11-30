import type { SourceExcerpt } from "./types";

const MAX_EXCERPT_LENGTH = 700;
const CHUNK_LENGTH = 15_000;
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

export function excerptTranscript(transcript: string): SourceExcerpt[] {
  const excerpts: SourceExcerpt[] = [];
  for (const { segment } of sentences.segment(transcript)) {
    let remaining = segment.trim();
    while (remaining) {
      let end = remaining.length;
      if (end > MAX_EXCERPT_LENGTH) {
        const head = remaining.slice(0, MAX_EXCERPT_LENGTH);
        const lastSpace = head.search(/\s\S*$/u);
        end =
          lastSpace > MAX_EXCERPT_LENGTH / 2 ? lastSpace : MAX_EXCERPT_LENGTH;
        const last = remaining.charCodeAt(end - 1);
        if (last >= 0xd800 && last <= 0xdbff) end--;
      }
      excerpts.push({
        id: `s${excerpts.length + 1}`,
        text: remaining.slice(0, end).trimEnd(),
      });
      remaining = remaining.slice(end).trimStart();
    }
  }
  return excerpts;
}

export function chunkExcerpts(excerpts: SourceExcerpt[]): SourceExcerpt[][] {
  const chunks: SourceExcerpt[][] = [];
  let chunk: SourceExcerpt[] = [];
  let size = 0;
  for (const excerpt of excerpts) {
    if (size + excerpt.text.length > CHUNK_LENGTH) {
      chunks.push(chunk);
      chunk = [];
      size = 0;
    }
    chunk.push(excerpt);
    size += excerpt.text.length;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}
