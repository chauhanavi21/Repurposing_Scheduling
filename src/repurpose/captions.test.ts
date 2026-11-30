import { describe, expect, it } from "vitest";
import { formatCaptionRange, parseCaptionFile } from "./captions";
import { draftRequest } from "./schema";
import { excerptCaptions, excerptTranscript } from "./transcript";
import { captionFileMaxBytes, transcriptLimits } from "./types";

describe("caption sources", () => {
  it("reads SRT cue numbers, BOM, CRLF, and multiple lines of dialogue", () => {
    const content =
      "\uFEFF1\r\n00:08:42,123 --> 00:08:47,500\r\nA <i>first</i> line\r\nand another one.\r\n\r\n" +
      "2\r\n00:08:48,000 --> 00:09:01,000\r\nAn independent point.";
    const { cues, characterCount } = parseCaptionFile({
      format: "srt",
      content,
    });
    expect(cues).toEqual([
      { text: "A first line and another one.", startMs: 522123, endMs: 527500 },
      { text: "An independent point.", startMs: 528000, endMs: 541000 },
    ]);
    expect(characterCount).toBe(
      "A first line and another one. An independent point.".length,
    );
    expect(formatCaptionRange(cues[0])).toBe("08:42.123–08:47.500");
  });

  it("reads VTT cue settings and voice text while skipping comments and styles", () => {
    const content =
      "WEBVTT - Interview\nKind: captions\n\nNOTE editor note\nKeep this private\n\n" +
      "STYLE\n::cue { color: white }\n\nspeaker-a\n08:42.000 --> 08:52.000 align:start\n" +
      "<v Ada>A &lt; B and <c.emphasis>this</c> idea</v>\n\nREGION\nid:aside\n\n" +
      "08:44.000 --> 08:48.000\n<00:08:45.000>continues into another cue.\n\n" +
      "01:03:00.000 --> 01:03:02.000\nA final sentence.";
    const { cues } = parseCaptionFile({ format: "vtt", content });
    const excerpts = excerptCaptions(cues);
    expect(excerpts).toEqual([
      {
        id: "s1",
        text: "A < B and this idea continues into another cue.",
        timeRange: { startMs: 522000, endMs: 532000 },
      },
      {
        id: "s2",
        text: "A final sentence.",
        timeRange: { startMs: 3780000, endMs: 3782000 },
      },
    ]);
    expect(formatCaptionRange(cues[2])).toBe("01:03:00–01:03:02");
  });

  it("keeps source timing through long sentence splits", () => {
    const first = "first ".repeat(83).trim();
    const second = "second ".repeat(83).trim();
    const cues = [
      { text: first, startMs: 2000, endMs: 5000 },
      { text: second, startMs: 5000, endMs: 8000 },
    ];
    const timed = excerptCaptions(cues);
    expect(timed.map(({ text }) => text)).toEqual(
      excerptTranscript(first + " " + second).map(({ text }) => text),
    );
    expect(timed.map(({ timeRange }) => timeRange)).toEqual([
      { startMs: 2000, endMs: 8000 },
      { startMs: 5000, endMs: 8000 },
    ]);
  });

  it.each([
    ["00:01.000 --> 00:01.000", "invalid time range"],
    ["00:62.000 --> 00:63.000", "invalid time range"],
    ["00:04.000 --> 00:03.000", "invalid time range"],
    [
      "00:00.000 --> 00:03.000\nAn early cue.\n\n00:00.500 --> 00:04.000",
      "starts before",
    ],
  ])("rejects a malformed or decreasing timestamp", (content, error) => {
    expect(() =>
      parseCaptionFile({
        format: "vtt",
        content:
          "WEBVTT\n\n00:01.000 --> 00:02.000\nFirst cue.\n\n" +
          content +
          "\nAnother cue.",
      }),
    ).toThrow(error);
  });

  it("rejects missing VTT headers, empty dialogue, and inputs above the limits", () => {
    expect(() =>
      parseCaptionFile({
        format: "vtt",
        content: "00:01.000 --> 00:02.000\nMissing header.",
      }),
    ).toThrow("WEBVTT header");
    expect(() =>
      parseCaptionFile({
        format: "vtt",
        content: "WEBVTT\n\nNOTE nothing spoken",
      }),
    ).toThrow("no caption text");
    expect(() =>
      parseCaptionFile({
        format: "srt",
        content:
          "00:00:01,000 --> 00:00:04,000\n" +
          "a".repeat(transcriptLimits.max + 1),
      }),
    ).toThrow("60,000 characters");
    expect(() =>
      parseCaptionFile({
        format: "srt",
        content: "é".repeat(captionFileMaxBytes / 2 + 1),
      }),
    ).toThrow("1 MB");
  });

  it("requires a blank line between cues", () => {
    expect(() =>
      parseCaptionFile({
        format: "srt",
        content:
          "1\n00:00:01,000 --> 00:00:02,000\nFirst cue.\n2\n00:00:02,000 --> 00:00:03,000\nSecond cue.",
      }),
    ).toThrow("Add a blank line after caption 1.");
  });

  it("accepts exactly one source in a drafts request", () => {
    const plain = { transcript: "a".repeat(120), formats: ["x"] };
    const captions = { format: "srt", content: "captions" };
    expect(draftRequest.parse(plain)).toEqual({ ...plain, mode: "preview" });
    expect(draftRequest.parse({ captions, formats: ["x"] })).toEqual({
      captions,
      formats: ["x"],
      mode: "preview",
    });
    expect(draftRequest.safeParse({ ...plain, captions }).success).toBe(false);
  });
});
