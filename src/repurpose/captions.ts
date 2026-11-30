import { DraftError } from "./errors";
import {
  captionFileMaxBytes,
  transcriptLimits,
  type CaptionCue,
  type CaptionFile,
  type CaptionRange,
} from "./types";

const srtTimestamp = /^(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})$/u;
const vttTimestamp = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/u;
const captionEntities: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lrm: "\u200e",
  lt: "<",
  nbsp: " ",
  quot: '"',
  rlm: "\u200f",
};

function timestampMs(value: string, format: CaptionFile["format"]) {
  const parts = (format === "vtt" ? vttTimestamp : srtTimestamp).exec(value);
  if (!parts) return NaN;
  const [, hours = "0", minutes, seconds, milliseconds] = parts;
  return (
    ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 +
    Number(milliseconds)
  );
}

function captionText(lines: string[]) {
  return lines
    .join(" ")
    .replace(/<br\s*\/?>/giu, " ")
    .replace(/<\/?(?:b|i|u|s|font|c|v|ruby|rt|lang)(?=[.\s>])[^<>]*>/giu, "")
    .replace(/<(?:(?:\d{2,}):)?\d{2}:\d{2}\.\d{3}>/gu, "")
    .replace(
      /&(amp|apos|gt|lrm|lt|nbsp|quot|rlm);/gu,
      (_, name: string) => captionEntities[name],
    )
    .replace(/\s+/gu, " ")
    .trim();
}

export function parseCaptionFile({ format, content }: CaptionFile) {
  if (new TextEncoder().encode(content).length > captionFileMaxBytes) {
    throw new DraftError(413, "Choose a caption file of 1 MB or less.");
  }

  const blocks = content
    .replace(/\r\n?/gu, "\n")
    .trim()
    .split(/\n(?:[ \t]*\n)+/u);
  if (format === "vtt") {
    const header = blocks.shift() ?? "";
    if (
      !/^WEBVTT(?:[ \t][^\n]*|\n|$)/u.test(header) ||
      header.includes("-->")
    ) {
      throw new DraftError(400, "A .vtt file must start with a WEBVTT header.");
    }
  }

  const cues: CaptionCue[] = [];
  let count = 0;
  let previousStart = -1;
  let characterCount = 0;
  for (const block of blocks) {
    if (!block.trim()) continue;
    const lines = block.split("\n");
    const first = lines[0].trim();
    if (format === "vtt" && /^(?:NOTE(?:[ \t]|$)|STYLE$|REGION$)/u.test(first))
      continue;

    count++;
    const hasIdentifier =
      format === "vtt" ? !first.includes("-->") : /^\d+$/u.test(first);
    const timingIndex = hasIdentifier ? 1 : 0;
    const [start = "", endPart = "", extra] = (lines[timingIndex] ?? "").split(
      "-->",
    );
    const end = endPart.trim().split(/[ \t]/u, 1)[0];
    const startMs = timestampMs(start.trim(), format);
    const endMs = timestampMs(end, format);
    if (
      extra !== undefined ||
      !Number.isSafeInteger(startMs) ||
      !Number.isSafeInteger(endMs) ||
      endMs <= startMs
    ) {
      throw new DraftError(400, `Caption ${count} has an invalid time range.`);
    }
    if (startMs < previousStart) {
      throw new DraftError(
        400,
        `Caption ${count} starts before the previous caption.`,
      );
    }
    previousStart = startMs;
    const dialogue = lines.slice(timingIndex + 1);
    if (
      dialogue.some((line) =>
        /^\s*\d+:\d{2}(?::\d{2})?[,.]\d{3}\s*-->/u.test(line),
      )
    ) {
      throw new DraftError(400, `Add a blank line after caption ${count}.`);
    }
    const text = captionText(dialogue);
    if (!text) continue;

    characterCount += text.length + (cues.length ? 1 : 0);
    if (characterCount > transcriptLimits.max) {
      throw new DraftError(
        400,
        "Choose captions with 60,000 characters of dialogue or less.",
      );
    }
    cues.push({ text, startMs, endMs });
  }
  if (!cues.length) {
    throw new DraftError(400, "This file contains no caption text.");
  }
  return { cues, characterCount };
}

function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const units = [minutes, seconds % 60];
  if (hours) units.unshift(hours);
  const time = units.map((unit) => String(unit).padStart(2, "0")).join(":");
  const milliseconds = ms % 1000;
  return milliseconds
    ? time + "." + String(milliseconds).padStart(3, "0")
    : time;
}

export function formatCaptionRange({ startMs, endMs }: CaptionRange) {
  return formatTime(startMs) + "–" + formatTime(endMs);
}
