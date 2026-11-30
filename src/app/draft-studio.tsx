"use client";

import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { exampleTranscript } from "@/repurpose/example";
import { platformIds, platforms, type Platform } from "@/repurpose/platforms";
import {
  transcriptLimits,
  type DraftRequest,
  type DraftResponse,
  type GenerationMode,
} from "@/repurpose/types";

const number = new Intl.NumberFormat("en-US");
const DraftEditor = lazy(() => import("./draft-editor"));

export default function DraftStudio() {
  const [transcript, setTranscript] = useState("");
  const [formats, setFormats] = useState<Platform[]>([...platformIds]);
  const [mode, setMode] = useState<GenerationMode>("preview");
  const [batch, setBatch] = useState<(DraftResponse & { id: number }) | null>(
    null,
  );
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const characters = transcript.trim().length;
  const valid =
    characters >= transcriptLimits.min &&
    characters <= transcriptLimits.max &&
    formats.length > 0;

  useEffect(() => {
    const config = new AbortController();
    fetch("/api/drafts", { signal: config.signal })
      .then(async (response) => {
        if (response.ok && (await response.json()).mode === "claude")
          setMode("claude");
      })
      .catch(() => {});
    return () => {
      config.abort();
      request.current?.abort();
    };
  }, []);

  async function run(input: DraftRequest) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setGenerating(true);
    setError("");
    setNotice(
      input.mode === "claude" ? "Drafting with Claude…" : "Creating previews…",
    );
    try {
      const response = await fetch("/api/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      const result = (await response.json().catch(() => null)) as
        (DraftResponse & { error?: string }) | null;
      if (request.current !== controller) return;
      if (!response.ok || !result?.drafts?.length) {
        setError(result?.error || "Repostr couldn't create drafts. Try again.");
        setNotice("");
        return;
      }
      setBatch((previous) => ({ ...result, id: (previous?.id ?? 0) + 1 }));
      setNotice(`${result.drafts.length} drafts ready.`);
    } catch {
      if (request.current === controller) {
        setError("Couldn't reach Repostr. Try again.");
        setNotice("");
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setGenerating(false);
      }
    }
  }

  function cancel(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    request.current?.abort();
    request.current = null;
    setGenerating(false);
    setNotice("Drafting canceled.");
  }

  function loadSample() {
    setTranscript(exampleTranscript);
    setFormats([...platformIds]);
    void run({
      transcript: exampleTranscript,
      formats: [...platformIds],
      mode: "sample",
    });
  }

  function edit(id: string, body: string) {
    setBatch(
      (current) =>
        current && {
          ...current,
          drafts: current.drafts.map((draft) =>
            draft.id === id ? { ...draft, body } : draft,
          ),
        },
    );
  }

  return (
    <div className="studio-grid">
      <form
        className="panel source-panel"
        aria-labelledby="transcript-heading"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) void run({ transcript: transcript.trim(), formats, mode });
        }}
      >
        <div className="panel-heading">
          <h2 id="transcript-heading">Transcript</h2>
          <button
            className="text-button"
            type="button"
            onClick={loadSample}
            disabled={generating}
          >
            Try sample
          </button>
        </div>
        <label className="sr-only" htmlFor="transcript">
          Transcript text
        </label>
        <textarea
          id="transcript"
          className="editor transcript-editor"
          placeholder="Paste your transcript here…"
          value={transcript}
          aria-describedby="transcript-length"
          spellCheck={false}
          onChange={(event) => setTranscript(event.target.value)}
        />
        <div id="transcript-length" className="field-note">
          <span>
            {characters > transcriptLimits.max
              ? "This transcript is too long."
              : characters < transcriptLimits.min
                ? "At least 120 characters"
                : ""}
          </span>
          <span>
            {number.format(characters)} / {number.format(transcriptLimits.max)}
          </span>
        </div>
        <fieldset className="formats">
          <legend>Formats</legend>
          <div className="format-options">
            {platformIds.map((platform) => (
              <label className="format-option" key={platform}>
                <input
                  type="checkbox"
                  checked={formats.includes(platform)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setFormats((values) =>
                      platformIds.filter((id) =>
                        id === platform ? checked : values.includes(id),
                      ),
                    );
                  }}
                />
                {platforms[platform].label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="form-footer">
          <div className="generation-mode">
            <span className="mode-dot" aria-hidden="true" />
            {mode === "claude" ? "Claude" : "Local preview"}
          </div>
          {generating ? (
            <button className="secondary-button" type="button" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <button className="primary-button" type="submit" disabled={!valid}>
              {mode === "claude" ? "Draft with Claude" : "Create drafts"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
        <p className="status-note" role="status">
          {notice}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>

      <section className="panel drafts-panel" aria-labelledby="drafts-heading">
        <div className="panel-heading">
          <h2 id="drafts-heading">Drafts</h2>
          {batch && (
            <span className="batch-note">
              {batch.drafts.length} drafts ·{" "}
              {batch.mode === "claude" ? "Claude" : "Local preview"}
            </span>
          )}
        </div>
        {batch ? (
          <Suspense
            fallback={<p className="status-note">Opening the editor…</p>}
          >
            <DraftEditor key={batch.id} drafts={batch.drafts} edit={edit} />
          </Suspense>
        ) : (
          <div className="empty-state">
            <div
              className={generating ? "draft-stack is-drafting" : "draft-stack"}
              aria-hidden="true"
            >
              <i />
              <i />
              <i />
            </div>
            {!generating && (
              <p>Paste a transcript or try the sample to get started.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
