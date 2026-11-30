import type { CaptionCue, SourceExcerpt } from "./types";

const MAX_EXCERPT_LENGTH = 700;
const CHUNK_LENGTH = 15_000;
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

function* excerptSpans(transcript: string) {
  for (const { segment, index } of sentences.segment(transcript)) {
    let remaining = segment.trimStart();
    let start = index + segment.length - remaining.length;
    remaining = remaining.trimEnd();
    while (remaining) {
      let length = remaining.length;
      if (length > MAX_EXCERPT_LENGTH) {
        const head = remaining.slice(0, MAX_EXCERPT_LENGTH);
        const lastSpace = head.search(/\s\S*$/u);
        length =
          lastSpace > MAX_EXCERPT_LENGTH / 2 ? lastSpace : MAX_EXCERPT_LENGTH;
        const last = remaining.charCodeAt(length - 1);
        if (last >= 0xd800 && last <= 0xdbff) length--;
      }
      const text = remaining.slice(0, length).trimEnd();
      yield { text, start, end: start + text.length };
      const rest = remaining.slice(length).trimStart();
      start += remaining.length - rest.length;
      remaining = rest;
    }
  }
}

export function excerptTranscript(transcript: string): SourceExcerpt[] {
  return Array.from(excerptSpans(transcript), ({ text }, index) => ({
    id: `s${index + 1}`,
    text,
  }));
}

export function excerptCaptions(cues: CaptionCue[]): SourceExcerpt[] {
  let offset = 0;
  const spans = cues.map((cue) => {
    const span = { ...cue, start: offset, end: offset + cue.text.length };
    offset = span.end + 1;
    return span;
  });
  const transcript = cues.map(({ text }) => text).join(" ");
  let first = 0;
  return Array.from(excerptSpans(transcript), ({ text, start, end }, index) => {
    while (spans[first].end <= start) first++;
    const { startMs } = spans[first];
    let endMs = spans[first].endMs;
    for (let i = first + 1; i < spans.length && spans[i].start < end; i++) {
      endMs = Math.max(endMs, spans[i].endMs);
    }
    return { id: `s${index + 1}`, text, timeRange: { startMs, endMs } };
  });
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
