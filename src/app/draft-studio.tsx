"use client";

import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
} from "react";
import { DraftError } from "@/repurpose/errors";
import { exampleTranscript } from "@/repurpose/example";
import { platformIds, platforms, type Platform } from "@/repurpose/platforms";
import {
  captionFileMaxBytes,
  captionFormats,
  transcriptLimits,
  type CaptionFile,
  type DraftRequest,
  type DraftResponse,
  type GenerationMode,
} from "@/repurpose/types";

const number = new Intl.NumberFormat("en-US");
const DraftEditor = lazy(() => import("./draft-editor"));

type CaptionUpload = {
  name: string;
  file: CaptionFile;
  characterCount: number;
  cueCount: number;
  preview: { time: string; text: string }[];
};

export default function DraftStudio() {
  const [transcript, setTranscript] = useState("");
  const [captionUpload, setCaptionUpload] = useState<CaptionUpload | null>(
    null,
  );
  const [readingCaptions, setReadingCaptions] = useState(false);
  const [formats, setFormats] = useState<Platform[]>([...platformIds]);
  const [mode, setMode] = useState<GenerationMode>("preview");
  const [batch, setBatch] = useState<
    (DraftResponse & { id: number; captionName?: string }) | null
  >(null);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const captionInput = useRef<HTMLInputElement>(null);
  const characters = captionUpload?.characterCount ?? transcript.trim().length;
  const valid =
    !readingCaptions &&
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

  async function run(input: DraftRequest, captionName?: string) {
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
      setBatch((previous) => ({
        ...result,
        id: (previous?.id ?? 0) + 1,
        captionName,
      }));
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

  async function loadCaptions(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || readingCaptions || request.current) return;

    setCaptionUpload(null);
    setError("");
    setNotice("");
    const format = captionFormats.find((item) =>
      file.name.toLowerCase().endsWith("." + item),
    );
    if (!format || file.size > captionFileMaxBytes) {
      setError("Choose an .srt or .vtt file of 1 MB or less.");
      return;
    }

    setReadingCaptions(true);
    setNotice("Reading captions…");
    try {
      const [bytes, { parseCaptionFile, formatCaptionRange }] =
        await Promise.all([file.arrayBuffer(), import("@/repurpose/captions")]);
      const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const captionFile = { format, content };
      const { cues, characterCount } = parseCaptionFile(captionFile);
      setCaptionUpload({
        name: file.name,
        file: captionFile,
        characterCount,
        cueCount: cues.length,
        preview: cues.slice(0, 3).map((cue) => {
          const text = cue.text.match(/^.{1,240}/u)?.[0] ?? "";
          return {
            time: formatCaptionRange(cue),
            text: text.length === cue.text.length ? text : text + "…",
          };
        }),
      });
    } catch (error) {
      setError(
        error instanceof DraftError
          ? error.message
          : "Couldn't read those captions. Choose a UTF-8 .srt or .vtt file.",
      );
    } finally {
      setReadingCaptions(false);
      setNotice("");
    }
  }

  function removeCaptions() {
    setCaptionUpload(null);
    setError("");
    setNotice("");
    captionInput.current?.focus();
  }

  function loadSample() {
    setCaptionUpload(null);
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
          if (!valid) return;
          const source = captionUpload
            ? { captions: captionUpload.file }
            : { transcript: transcript.trim() };
          void run({ ...source, formats, mode }, captionUpload?.name);
        }}
      >
        <div className="panel-heading transcript-heading">
          <h2 id="transcript-heading">Transcript</h2>
          <div className="source-actions">
            <label className="secondary-button caption-picker">
              {captionUpload ? "Replace captions" : "Upload captions"}
              <input
                ref={captionInput}
                className="sr-only"
                type="file"
                accept=".srt,.vtt"
                disabled={generating || readingCaptions}
                onChange={(event) => void loadCaptions(event)}
              />
            </label>
            <button
              className="text-button"
              type="button"
              onClick={loadSample}
              disabled={generating || readingCaptions}
            >
              Try sample
            </button>
          </div>
        </div>
        {captionUpload ? (
          <section className="caption-preview" aria-label="Caption preview">
            <div className="caption-preview-heading">
              <p className="caption-file-name">{captionUpload.name}</p>
              <button
                className="text-button"
                type="button"
                disabled={generating}
                onClick={removeCaptions}
              >
                Remove
                <span className="sr-only"> captions</span>
              </button>
            </div>
            <p className="batch-note">
              {number.format(captionUpload.cueCount)}{" "}
              {captionUpload.cueCount === 1 ? "caption" : "captions"}
              {captionUpload.cueCount > captionUpload.preview.length &&
                " · first " +
                  number.format(captionUpload.preview.length) +
                  " shown"}
            </p>
            <ul>
              {captionUpload.preview.map(({ time, text }, index) => (
                <li key={index}>
                  <span className="caption-time">{time}</span>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <>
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
          </>
        )}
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
            <DraftEditor
              key={batch.id}
              drafts={batch.drafts}
              captionName={batch.captionName}
              edit={edit}
            />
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
              <p>Paste a transcript, upload captions, or try the sample.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
