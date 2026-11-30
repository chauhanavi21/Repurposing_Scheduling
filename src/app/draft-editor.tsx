import { useRef, useState } from "react";
import { formatCaptionRange } from "@/repurpose/captions";
import { draftLength } from "@/repurpose/draft-length";
import { platformIds, platforms, type Platform } from "@/repurpose/platforms";
import type { Draft } from "@/repurpose/types";

const number = new Intl.NumberFormat("en-US");

export default function DraftEditor({
  drafts,
  captionName,
  edit,
}: {
  drafts: Draft[];
  captionName?: string;
  edit: (id: string, body: string) => void;
}) {
  const [filter, setFilter] = useState<Platform | "all">("all");
  const [active, setActive] = useState(drafts[0].id);
  const [copied, setCopied] = useState<{ body: string; text: string } | null>(
    null,
  );
  const textBox = useRef<HTMLTextAreaElement>(null);
  const available = platformIds.filter((platform) =>
    drafts.some((draft) => draft.platform === platform),
  );
  const visible =
    filter === "all"
      ? drafts
      : drafts.filter((draft) => draft.platform === filter);
  const selected =
    visible.find((draft) => draft.id === active) ?? visible[0] ?? drafts[0];
  const { limit, label } = platforms[selected.platform];
  const length = draftLength(selected.platform, selected.body);
  const overLimit = length > limit;

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(selected.body);
      setCopied({ body: selected.body, text: "Draft copied." });
    } catch {
      textBox.current?.select();
      setCopied({
        body: selected.body,
        text: "Text selected. Use your keyboard to copy.",
      });
    }
  }

  return (
    <div className="draft-workspace">
      {available.length > 1 && (
        <div
          className="draft-filters"
          role="group"
          aria-label="Filter drafts by format"
        >
          {(["all", ...available] as const).map((platform) => (
            <button
              type="button"
              key={platform}
              aria-pressed={filter === platform}
              onClick={() => {
                setFilter(platform);
                setCopied(null);
              }}
            >
              {platform === "all" ? "All" : platforms[platform].label}
            </button>
          ))}
        </div>
      )}
      <label className="control-label" htmlFor="draft-choice">
        Draft to edit
      </label>
      <select
        id="draft-choice"
        className="draft-choice"
        value={selected.id}
        onChange={(event) => {
          setActive(event.target.value);
          setCopied(null);
        }}
      >
        {(visible.length ? visible : drafts).map((draft) => (
          <option key={draft.id} value={draft.id}>
            {filter === "all" ? `${platforms[draft.platform].label} · ` : ""}
            {draft.title}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="draft-body">
        Draft text
      </label>
      <textarea
        id="draft-body"
        className="editor draft-editor"
        ref={textBox}
        value={selected.body}
        maxLength={8000}
        aria-invalid={overLimit}
        aria-describedby="draft-length source-excerpt"
        onChange={(event) => edit(selected.id, event.target.value)}
      />
      <div className="draft-actions">
        <span
          id="draft-length"
          className={overLimit ? "over-limit" : "batch-note"}
        >
          {number.format(length)} / {number.format(limit)}
          {overLimit ? " · Over limit" : ""}
        </span>
        <button
          type="button"
          className="primary-button"
          disabled={overLimit || !selected.body.trim()}
          onClick={() => void copyDraft()}
        >
          Copy {label === "Newsletter" ? "draft" : "post"}
        </button>
      </div>
      <p className="status-note" role="status">
        {copied?.body === selected.body ? copied.text : ""}
      </p>
      <figure className="source-excerpt" id="source-excerpt">
        <figcaption>
          <span>Source excerpt</span>
          {selected.source.timeRange && (
            <span className="caption-time">
              {formatCaptionRange(selected.source.timeRange)}
            </span>
          )}
        </figcaption>
        {captionName && <p className="batch-note">{captionName}</p>}
        <blockquote>{selected.source.text}</blockquote>
      </figure>
    </div>
  );
}
