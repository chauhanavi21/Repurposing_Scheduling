import { expect, it, vi } from "vitest";
import { exampleTranscript } from "@/repurpose/example";
import { generateDrafts } from "@/repurpose/generate";
import { POST } from "./route";

vi.mock("@/env", () => ({
  env: {
    ANTHROPIC_API_KEY: "test-provider",
    ANTHROPIC_MODEL: "test-model",
    ANTHROPIC_MAX_CONCURRENT_BATCHES: 2,
  },
}));

vi.mock("@/repurpose/generate", () => ({ generateDrafts: vi.fn() }));

function request(mode: "claude" | "preview") {
  return new Request("http://localhost/api/drafts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transcript: exampleTranscript,
      formats: ["linkedin"],
      mode,
    }),
  });
}

it("limits a burst of Claude batches, keeps preview available, and admits later work", async () => {
  let release = () => {};
  const busy = new Promise<void>((resolve) => {
    release = resolve;
  });
  const generate = vi
    .mocked(generateDrafts)
    .mockImplementation(async (_, provider) => {
      if (provider) await busy;
      return [];
    });
  const burst = Array.from({ length: 12 }, () => POST(request("claude")));
  try {
    await vi.waitFor(() =>
      expect(generate.mock.calls.length).toBeGreaterThanOrEqual(2),
    );
    expect((await POST(request("preview"))).status).toBe(200);
  } finally {
    release();
  }
  const responses = await Promise.all(burst);
  expect(responses.filter(({ status }) => status === 200)).toHaveLength(2);
  const busyResponses = responses.filter(({ status }) => status === 503);
  expect(busyResponses).toHaveLength(10);
  for (const response of busyResponses) {
    expect(response.headers.get("Retry-After")).toBe("3");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  }
  expect(generate.mock.calls.filter(([, provider]) => provider)).toHaveLength(
    2,
  );
  expect((await POST(request("claude"))).status).toBe(200);
});
