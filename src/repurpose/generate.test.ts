import { describe, expect, it, vi } from "vitest";
import type { GenerateJson } from "./anthropic";
import { exampleTranscript } from "./example";
import { generateDrafts } from "./generate";
import { draftLength } from "./draft-length";
import { platformIds, platforms } from "./platforms";
import type { FormatRequest } from "./schema";
import { chunkExcerpts, excerptTranscript } from "./transcript";
import type { DraftRequest, SourceExcerpt } from "./types";

const signal = new AbortController().signal;
const input: DraftRequest = {
  transcript: exampleTranscript,
  formats: [...platformIds],
  mode: "preview",
};

function exampleOutput(formats: FormatRequest[], sourceId: string) {
  return formats.flatMap(({ platform, count }) =>
    Array.from({ length: count }, (_, i) => ({
      platform,
      title: `Draft ${i + 1}`,
      body: `Draft ${i + 1} for ${platform} from the supplied material.`,
      sourceId,
    })),
  );
}

describe("transcript excerpts", () => {
  it("preserves excerpts and handles long unbroken text without splitting emoji", () => {
    const raw = `A small first passage. ${"😀".repeat(1000)}`;
    const excerpts = excerptTranscript(raw);
    expect(excerpts).toHaveLength(4);
    expect(
      excerpts.every(({ text }) => text.length <= 700 && raw.includes(text)),
    ).toBe(true);
    expect(
      excerpts
        .map(({ text }) => text)
        .slice(1)
        .join(""),
    ).toBe("😀".repeat(1000));
  });
});

describe("draft generation", () => {
  it("returns a three-draft, source-linked sample without calling the provider", async () => {
    const provider = vi.fn<GenerateJson>();
    const drafts = await generateDrafts(
      { ...input, mode: "sample" },
      provider,
      signal,
    );
    expect(drafts.map(({ platform }) => platform)).toEqual(platformIds);
    expect(
      drafts.every(({ source }) => input.transcript.includes(source.text)),
    ).toBe(true);
    expect(provider).not.toHaveBeenCalled();
  });

  it("makes ten distinct previews from sparse source material and counts Unicode correctly on X", async () => {
    const drafts = await generateDrafts(
      { ...input, transcript: "字幕😀".repeat(250) },
      undefined,
      signal,
    );
    expect(draftLength("x", "😀中")).toBe(4);
    expect(draftLength("x", "https://example.com/very/long/path")).toBe(23);
    expect(new Set(drafts.map(({ body }) => body)).size).toBe(10);
    expect(
      drafts.every(
        ({ platform, body }) =>
          draftLength(platform, body) <= platforms[platform].limit,
      ),
    ).toBe(true);
  });

  it("extracts ideas from a long source and uses their exact excerpts in the results", async () => {
    const transcript = Array.from(
      { length: 30 },
      (_, i) => `Question ${i + 1}. ${exampleTranscript}`,
    ).join("\n\n");
    const chunks = chunkExcerpts(excerptTranscript(transcript));
    expect(chunks.length).toBeGreaterThan(1);
    const provider = vi.fn<GenerateJson>(async ({ input }) => {
      if (typeof input === "object" && input && "sources" in input) {
        const source = (input.sources as SourceExcerpt[])[0];
        return {
          ideas: [
            { sourceId: "invented", point: "Unanchored" },
            { sourceId: source.id, point: "An anchored point" },
          ],
        };
      }
      const { formats, material } = input as {
        formats: FormatRequest[];
        material: { sourceId: string }[];
      };
      expect(material).toHaveLength(chunks.length);
      expect(material.every(({ sourceId }) => sourceId !== "invented")).toBe(
        true,
      );
      return { drafts: exampleOutput(formats, material[0].sourceId) };
    });
    const drafts = await generateDrafts(
      { ...input, transcript, mode: "claude" },
      provider,
      signal,
    );
    expect(drafts).toHaveLength(10);
    expect(provider).toHaveBeenCalledTimes(chunks.length + 1);
    expect(drafts.every(({ source }) => transcript.includes(source.text))).toBe(
      true,
    );
  });

  it("waits for sibling provider calls when an extraction in the batch fails", async () => {
    const transcript = Array.from({ length: 30 }, () => exampleTranscript).join(
      "\n\n",
    );
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const provider = vi.fn<GenerateJson>();
    provider.mockRejectedValueOnce(new Error("Extraction failed"));
    provider.mockImplementation(async () => {
      await pending;
      return {};
    });
    let settled = false;
    const work = generateDrafts(
      { ...input, transcript, mode: "claude" },
      provider,
      signal,
    ).finally(() => {
      settled = true;
    });
    const result = expect(work).rejects.toThrow("Extraction failed");
    try {
      await vi.waitFor(() =>
        expect(provider.mock.calls.length).toBeGreaterThan(1),
      );
      expect(settled).toBe(false);
    } finally {
      release();
      await result;
    }
  });

  it("attaches caption ranges without extra Claude calls or timing data in prompts", async () => {
    const transcript = Array(25)
      .fill(exampleTranscript.replace(/\s+/gu, " "))
      .join(" ");
    const formats = [...platformIds];
    const provider = vi.fn<GenerateJson>(async ({ input }) => {
      if (input && typeof input === "object" && "sources" in input) {
        const [source] = input.sources as SourceExcerpt[];
        return { ideas: [{ sourceId: source.id, point: "A grounded idea" }] };
      }
      const batch = input as {
        formats: FormatRequest[];
        material: { sourceId: string }[];
      };
      return {
        drafts: exampleOutput(batch.formats, batch.material[0].sourceId),
      };
    });
    const plain = await generateDrafts(
      { transcript, formats, mode: "claude" },
      provider,
      signal,
    );
    expect(provider.mock.calls.length).toBeGreaterThan(1);
    const requests = provider.mock.calls.slice();
    provider.mockClear();
    const drafts = await generateDrafts(
      {
        captions: {
          format: "srt",
          content: "1\n00:08:42,000 --> 00:09:01,000\n" + transcript,
        },
        formats,
        mode: "claude",
      },
      provider,
      signal,
    );
    expect(provider.mock.calls).toEqual(requests);
    expect(drafts).toEqual(
      plain.map((draft) => ({
        ...draft,
        source: {
          ...draft.source,
          timeRange: { startMs: 522000, endMs: 541000 },
        },
      })),
    );
  });

  it("validates captions before sending any dialogue to the model", async () => {
    const provider = vi.fn<GenerateJson>();
    await expect(
      generateDrafts(
        {
          captions: {
            format: "srt",
            content: "00:00:01,000 --> 00:00:02,000\nA short caption.",
          },
          formats: ["x"],
          mode: "claude",
        },
        provider,
        signal,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(provider).not.toHaveBeenCalled();
  });

  it("rejects invalid references and weighted X lengths and repairs the batch once", async () => {
    const formats: FormatRequest[] = [
      { platform: "x", count: 4, characterLimit: 280 },
    ];
    const valid = exampleOutput(formats, "s1");
    const provider = vi
      .fn<GenerateJson>()
      .mockResolvedValueOnce({
        drafts: [
          { ...valid[0], body: "中".repeat(141) },
          { ...valid[1], sourceId: "missing" },
          ...valid.slice(2),
        ],
      })
      .mockResolvedValueOnce({ drafts: valid });
    const drafts = await generateDrafts(
      { ...input, mode: "claude", formats: ["x"] },
      provider,
      signal,
    );
    expect(drafts).toHaveLength(4);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it("fails predictably on repeated duplicates or missing provider configuration", async () => {
    const duplicate = {
      platform: "x",
      title: "Duplicate",
      body: "The same draft.",
      sourceId: "s1",
    };
    const provider = vi
      .fn<GenerateJson>()
      .mockResolvedValue({ drafts: Array(4).fill(duplicate) });
    const request: DraftRequest = { ...input, mode: "claude", formats: ["x"] };
    await expect(
      generateDrafts(request, provider, signal),
    ).rejects.toMatchObject({ status: 502 });
    expect(provider).toHaveBeenCalledTimes(2);
    await expect(
      generateDrafts(request, undefined, signal),
    ).rejects.toMatchObject({ status: 503 });
  });
});
