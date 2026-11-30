import { describe, expect, it, vi } from "vitest";
import { anthropicGenerator } from "./anthropic";

const request = {
  system: "Summarize the material.",
  input: { excerpt: "This is an example." },
  schema: { type: "object", additionalProperties: false, properties: {} },
  maxTokens: 400,
  signal: new AbortController().signal,
};

describe("Anthropic structured outputs", () => {
  it("makes a Messages request with the documented version and response schema", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        stop_reason: "end_turn",
        content: [{ type: "text", text: '{"drafts":[]}' }],
      }),
    );
    const generate = anthropicGenerator(
      "test-key",
      "claude-haiku-5-5",
      fetcher,
    );
    await expect(generate(request)).resolves.toEqual({ drafts: [] });
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.anthropic.com/v1/messages",
      expect.objectContaining({
        headers: expect.objectContaining({
          "anthropic-version": "2026-10-21",
          "x-api-key": "test-key",
        }),
        signal: request.signal,
      }),
    );
    const body = JSON.parse(fetcher.mock.calls[0][1]?.body as string);
    expect(body.output_config.format).toEqual({
      type: "json_schema",
      schema: request.schema,
    });
    expect(body.model).toBe("claude-haiku-5-5");
  });

  it("retries once when an overload response permits it", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("overloaded", {
          status: 529,
          headers: { "retry-after": "0" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ stop_reason: "max_tokens", content: [] }),
      );
    const generate = anthropicGenerator(
      "test-key",
      "claude-haiku-5-5",
      fetcher,
    );
    await expect(generate(request)).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("reports authorization failures without returning the provider body", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("sensitive detail", { status: 401 }));
    const generate = anthropicGenerator(
      "test-key",
      "claude-haiku-5-5",
      fetcher,
    );
    await expect(generate(request)).rejects.toMatchObject({
      status: 503,
      message: expect.not.stringContaining("sensitive detail"),
    });
  });
});
