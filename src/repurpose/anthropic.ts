import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { DraftError } from "./errors";

const endpoint = "https://api.anthropic.com/v1/messages";
const apiVersion = "2026-10-21";
const messageResponse = z.object({
  stop_reason: z.string().nullable(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
});

export type JsonRequest = {
  system: string;
  input: unknown;
  schema: Record<string, unknown>;
  maxTokens: number;
  signal: AbortSignal;
};
export type GenerateJson = (request: JsonRequest) => Promise<unknown>;

function retryDelay(response: Response): number | null {
  const instruction = response.headers.get("x-should-retry");
  if (instruction === "false") return null;
  const after = response.headers.get("retry-after");
  if (!after && response.status === 429 && instruction !== "true") return null;
  if (
    instruction !== "true" &&
    ![408, 409, 429].includes(response.status) &&
    response.status < 500
  )
    return null;
  if (!after) return 500;
  const seconds = Number(after);
  const ms = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(after) - Date.now();
  return Number.isFinite(ms) && ms <= 2_000 ? Math.max(0, ms) : null;
}

export function anthropicGenerator(
  apiKey: string,
  model: string,
  fetcher = fetch,
): GenerateJson {
  return async ({ system, input, schema, maxTokens, signal }) => {
    const body = JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: JSON.stringify(input) }],
      output_config: { format: { type: "json_schema", schema } },
    });
    const send = () =>
      fetcher(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": apiVersion,
        },
        cache: "no-store",
        redirect: "error",
        signal,
        body,
      });
    let response: Response;
    try {
      response = await send().then(
        async (first) => {
          const delay = first.ok ? null : retryDelay(first);
          if (delay === null) return first;
          await first.body?.cancel();
          await sleep(delay, undefined, { signal });
          return send();
        },
        async () => {
          signal.throwIfAborted();
          await sleep(500, undefined, { signal });
          return send();
        },
      );
    } catch {
      signal.throwIfAborted();
      throw new DraftError(502, "Repostr couldn't reach Claude. Try again.");
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403) {
        throw new DraftError(
          503,
          "Claude couldn't authorize the request. Check the server's Anthropic configuration.",
        );
      }
      if (response.status === 429) {
        throw new DraftError(
          503,
          "Claude has reached a usage limit. Try again later.",
        );
      }
      throw new DraftError(
        502,
        "Claude couldn't complete the request. Try again.",
      );
    }

    const reply = messageResponse.safeParse(
      await response.json().catch(() => null),
    );
    if (reply.success && reply.data.stop_reason === "refusal") {
      throw new DraftError(
        422,
        "Claude couldn't draft from this transcript. Try another transcript.",
      );
    }
    const text =
      reply.success && reply.data.stop_reason === "end_turn"
        ? reply.data.content.find((block) => block.type === "text")?.text
        : undefined;
    signal.throwIfAborted();
    try {
      return text ? (JSON.parse(text) as unknown) : null;
    } catch {
      return null;
    }
  };
}
