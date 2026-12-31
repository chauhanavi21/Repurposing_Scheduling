# Draft studio integrations

## Claude

Repostr uses the Messages API at `https://api.anthropic.com/v1/messages` with API
version `2026-10-21`. The default `claude-haiku-5-5` supports JSON structured outputs.
Configuration lives in `src/env.ts` and prompts live in `prompts/v1.ts`.
[Messages](https://platform.claude.com/docs/en/api/messages/create) · [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) · [Model](https://platform.claude.com/docs/en/models/haiku-5-5/overview)

The server tags transcript excerpts with source IDs. For a long transcript it
extracts ideas in bounded parallel batches, then sends the anchored ideas to
Claude for drafting. It validates platform counts, length, duplicate text, and
source IDs. The 55-second deadline covers both stages, including an allowed
provider retry and one repair attempt for an invalid draft batch.

Each server process admits up to `ANTHROPIC_MAX_CONCURRENT_BATCHES` Claude draft
requests at once (default 2). A batch can run up to three provider calls in
parallel while extracting ideas. When the server is full it returns HTTP 503
with `Retry-After: 3`. Sample and preview mode have their own path and can still
respond during a Claude burst. Set the per-process limit using the provider's
quota and the number of running server instances.

`npm test -- src/app/api/drafts/route.test.ts` checks a 12-request burst with a
simulated provider. Two requests are admitted, ten get the retry response, and
both a preview and a later Claude request succeed.

Live requests require a Claude Platform API key with model access and available
usage. As of November 30, 2026, the documented Claude Haiku 5.5 rates for prompts
up to 100,000 tokens are $0.10 per million input tokens and $0.50 per million
output tokens. Rate limits and spend limits depend on the organization and usage
tier. [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) · [Rate limits](https://platform.claude.com/docs/en/api/rate-limits)

Choosing **Draft with Claude** sends the submitted text to Anthropic. Repostr keeps
the key on the server and holds drafted content in the current browser tab.
**Try sample** and local previews use template-based drafting on the Repostr
server. Anthropic's commercial terms and usage policy govern its service.
[Commercial terms](https://www.anthropic.com/legal/commercial-terms) · [Usage policy](https://www.anthropic.com/legal/aup)

## Caption sources

The browser previews caption uploads locally. On generation, the draft endpoint
receives the caption contents and validates the cues again. It attaches the
time span of the contributing cues to each cited excerpt. For Claude calls,
Repostr sends dialogue and the existing source IDs, then resolves each cited ID
to a time range in the server response.

## Format limits

The editor and API share the same counting rules. X uses the documented weighted
280-character limit, with the `twitter-text` library handling Unicode and URLs.
LinkedIn drafts use an editorial cap of 1,800 code units and newsletters use a cap
of 2,400, including the subject line. [X counting rules](https://docs.x.com/fundamentals/counting-characters)

## Timing the milestone

Start Repostr with the configured provider and paste a representative 30-minute
transcript. Select all three formats, time **Draft with Claude** through
**10 drafts ready**, and inspect the drafts and excerpts for editorial quality.
The browser suite measures workflows in preview mode and the unit suite exercises
Claude's contract with simulated responses. The live timing target is tracked
separately from those checks.
