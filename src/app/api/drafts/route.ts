import { connection } from "next/server";
import { env } from "@/env";
import { anthropicGenerator } from "@/repurpose/anthropic";
import { DraftError } from "@/repurpose/errors";
import { generateDrafts } from "@/repurpose/generate";
import { draftRequest } from "@/repurpose/schema";
import {
  captionFileMaxBytes,
  generationTimeoutMs,
  type DraftResponse,
  type GenerationMode,
} from "@/repurpose/types";

const MAX_BODY_BYTES = 2 * captionFileMaxBytes + 1024;
const headers = { "Cache-Control": "no-store" };
let activeClaudeBatches = 0;

export async function GET() {
  await connection();
  const mode: GenerationMode = env.ANTHROPIC_API_KEY ? "claude" : "preview";
  return Response.json({ mode }, { headers });
}

async function readJson(request: Request): Promise<unknown> {
  if (
    request.headers.get("content-type")?.split(";")[0].toLowerCase() !==
    "application/json"
  ) {
    throw new DraftError(415, "Send the transcript as JSON.");
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    throw new DraftError(
      413,
      "This source is too large. Try a shorter section.",
    );
  }
  const reader = request.body?.getReader();
  if (!reader) throw new DraftError(400, "Paste a transcript to get started.");
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new DraftError(
          413,
          "This source is too large. Try a shorter section.",
        );
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof DraftError) throw error;
    throw new DraftError(400, "The transcript request could not be read.");
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const timeout = AbortSignal.timeout(generationTimeoutMs);
  const signal = AbortSignal.any([request.signal, timeout]);
  try {
    const input = draftRequest.safeParse(await readJson(request));
    if (!input.success) {
      throw new DraftError(
        400,
        "Paste a transcript or choose a caption file with 120–60,000 characters of dialogue, then select at least one format.",
      );
    }
    const mode: GenerationMode =
      input.data.mode === "claude" ? "claude" : "preview";
    const provider =
      mode === "claude" && env.ANTHROPIC_API_KEY
        ? anthropicGenerator(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL)
        : undefined;
    if (
      provider &&
      activeClaudeBatches >= env.ANTHROPIC_MAX_CONCURRENT_BATCHES
    ) {
      return Response.json(
        { error: "Claude drafting is busy. Try again in a few seconds." },
        { status: 503, headers: { ...headers, "Retry-After": "3" } },
      );
    }
    if (provider) activeClaudeBatches++;
    try {
      const drafts = await generateDrafts(input.data, provider, signal);
      return Response.json({ mode, drafts } satisfies DraftResponse, {
        headers,
      });
    } finally {
      if (provider) activeClaudeBatches--;
    }
  } catch (error) {
    if (timeout.aborted) {
      return Response.json(
        {
          error: "Drafting took longer than 55 seconds. Try a shorter section.",
        },
        { status: 504, headers },
      );
    }
    if (request.signal.aborted) {
      return Response.json(
        { error: "Drafting was canceled." },
        { status: 408, headers },
      );
    }
    if (error instanceof DraftError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers },
      );
    }
    return Response.json(
      { error: "Repostr couldn't create this batch. Try again." },
      { status: 500, headers },
    );
  }
}
