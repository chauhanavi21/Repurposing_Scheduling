import { extractIdeas, writeDrafts } from "../../prompts/v1";
import type { GenerateJson } from "./anthropic";
import { parseCaptionFile } from "./captions";
import { DraftError } from "./errors";
import { draftLength } from "./draft-length";
import { platforms } from "./platforms";
import {
  draftsOutput,
  ideasOutput,
  providerSchema,
  type FormatRequest,
} from "./schema";
import {
  chunkExcerpts,
  excerptCaptions,
  excerptTranscript,
} from "./transcript";
import {
  transcriptLimits,
  type CaptionFile,
  type Draft,
  type DraftRequest,
  type SourceExcerpt,
} from "./types";

const draftSchema = providerSchema(draftsOutput);
const ideaSchema = providerSchema(ideasOutput);

function resolveDrafts(
  value: unknown,
  formats: FormatRequest[],
  sources: Map<string, SourceExcerpt>,
): Draft[] | null {
  const parsed = draftsOutput.safeParse(value);
  const remaining = new Map(
    formats.map(({ platform, count }) => [platform, count]),
  );
  const count = formats.reduce((total, format) => total + format.count, 0);
  if (!parsed.success || parsed.data.drafts.length !== count) return null;

  const seen = new Set<string>();
  const drafts: Draft[] = [];
  for (const candidate of parsed.data.drafts) {
    const { platform } = candidate;
    const left = remaining.get(platform) ?? 0;
    const source = sources.get(candidate.sourceId);
    const title = candidate.title.trim();
    const body = candidate.body.trim();
    const normalized = body.toLowerCase().replace(/\s+/g, " ");
    if (
      !left ||
      !source ||
      !title ||
      title.length > 90 ||
      !body ||
      draftLength(platform, body) > platforms[platform].limit ||
      seen.has(normalized)
    )
      return null;
    remaining.set(platform, left - 1);
    seen.add(normalized);
    drafts.push({
      id: `draft-${drafts.length + 1}`,
      platform,
      title,
      body,
      source,
    });
  }
  return drafts;
}

const previewTitles = {
  linkedin: [
    "The main takeaway",
    "A useful principle",
    "How to put it into practice",
    "One habit to question",
  ],
  x: [
    "Worth remembering",
    "A detail to borrow",
    "One thing to try",
    "A question for your next project",
  ],
  newsletter: ["An idea to take into the week", "A detail worth a closer look"],
};

function fitPreview(
  text: string,
  { platform, characterLimit }: FormatRequest,
): string {
  if (draftLength(platform, text) <= characterLimit) return text;
  const codePoints = Array.from(text).slice(0, characterLimit - 1);
  while (draftLength(platform, codePoints.join("") + "…") > characterLimit)
    codePoints.splice(-8);
  return codePoints.join("").trimEnd() + "…";
}

function previewDrafts(
  formats: FormatRequest[],
  excerpts: SourceExcerpt[],
): Draft[] {
  const unique = [
    ...new Map(
      excerpts.map((item) => [item.text.replace(/\s+/g, " "), item]),
    ).values(),
  ];
  const substantive = unique.filter(({ text }) => text.length >= 45);
  const pool = substantive.length ? substantive : unique;
  const count = formats.reduce((sum, format) => sum + format.count, 0);
  let used = 0;
  const seeds = formats.flatMap((format) =>
    Array.from({ length: format.count }, (_, i) => {
      const { platform } = format;
      const id = used++;
      const offset =
        pool.length < count
          ? id % pool.length
          : Math.floor((id * pool.length) / count);
      const source = pool[offset];
      const title = previewTitles[platform][i];
      const quote = source.text.replace(/\s+/g, " ");
      const head =
        platform === "newsletter" ? `Subject: ${title}\n\n` : `${title}\n\n`;
      const body = fitPreview(head + quote, format);
      return { platform, title, body, sourceId: source.id };
    }),
  );
  const sources = new Map(excerpts.map((item) => [item.id, item]));
  const resolved = resolveDrafts({ drafts: seeds }, formats, sources);
  if (!resolved)
    throw new DraftError(
      500,
      "Repostr couldn't create preview drafts from this text.",
    );
  return resolved;
}

async function gatherIdeas(
  chunks: SourceExcerpt[][],
  generate: GenerateJson,
  signal: AbortSignal,
) {
  const ideas: { sourceId: string; point: string; excerpt: string }[] = [];
  for (let start = 0; start < chunks.length; start += 3) {
    const batch = chunks.slice(start, start + 3).map(async (sources) => {
      const value = await generate({
        system: extractIdeas,
        input: { sources: sources.map(({ id, text }) => ({ id, text })) },
        schema: ideaSchema,
        maxTokens: 950,
        signal,
      });
      const result = ideasOutput.safeParse(value);
      const byId = new Map(sources.map((source) => [source.id, source.text]));
      const supported = result.success
        ? result.data.ideas.slice(0, 6).flatMap(({ sourceId, point }) => {
            const excerpt = byId.get(sourceId);
            if (!excerpt || !point.trim() || point.length > 350) return [];
            return [{ sourceId, point: point.trim(), excerpt }];
          })
        : [];
      return supported.length
        ? supported
        : sources.slice(0, 3).map(({ id, text }) => ({
            sourceId: id,
            point: text,
            excerpt: text,
          }));
    });
    try {
      ideas.push(...(await Promise.all(batch)).flat());
    } catch (error) {
      // Keep the batch slot occupied while sibling calls are still running.
      await Promise.allSettled(batch);
      throw error;
    }
  }
  return ideas;
}

function timedExcerpts(file: CaptionFile) {
  const { cues, characterCount } = parseCaptionFile(file);
  if (characterCount < transcriptLimits.min)
    throw new DraftError(
      400,
      "Choose captions with at least 120 characters of dialogue.",
    );
  return excerptCaptions(cues);
}

export async function generateDrafts(
  request: DraftRequest,
  generate: GenerateJson | undefined,
  signal: AbortSignal,
): Promise<Draft[]> {
  const formats = request.formats.map((platform) => ({
    platform,
    characterLimit: platforms[platform].limit,
    count: request.mode === "sample" ? 1 : platforms[platform].quantity,
  }));
  const excerpts =
    "captions" in request
      ? timedExcerpts(request.captions)
      : excerptTranscript(request.transcript);
  if (request.mode !== "claude") return previewDrafts(formats, excerpts);
  if (!generate)
    throw new DraftError(
      503,
      "Add an Anthropic API key to enable Claude generation.",
    );

  const chunks = chunkExcerpts(excerpts);
  const material =
    chunks.length > 1
      ? await gatherIdeas(chunks, generate, signal)
      : excerpts.map(({ id, text }) => ({ sourceId: id, excerpt: text }));
  const ids = new Set(material.map(({ sourceId }) => sourceId));
  const sources = new Map(
    excerpts.filter(({ id }) => ids.has(id)).map((item) => [item.id, item]),
  );

  for (const attempt of [0, 1]) {
    signal.throwIfAborted();
    const value = await generate({
      system: writeDrafts,
      input: {
        formats,
        material,
        ...(attempt
          ? {
              revision:
                "Check the exact counts, character limits, distinct bodies, and source IDs before returning the full batch.",
            }
          : {}),
      },
      schema: draftSchema,
      maxTokens: 4200,
      signal,
    });
    const result = resolveDrafts(value, formats, sources);
    if (result) return result;
  }
  throw new DraftError(
    502,
    "Claude returned drafts that didn't pass validation. Try again.",
  );
}
