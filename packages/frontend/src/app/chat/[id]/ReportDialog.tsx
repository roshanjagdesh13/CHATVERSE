"use client";
import { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
const reasons = {
  CHILD_SAFETY: "Child safety",
  HARASSMENT: "Harassment or threats",
  HATE_SPEECH: "Hate speech",
  SEXUAL_CONTENT: "Sexual content or coercion",
  VIOLENCE: "Violence",
  SPAM: "Spam or scams",
  IMPERSONATION: "Impersonation",
  ILLEGAL_ACTIVITY: "Illegal activity",
  OTHER: "Other",
};
type Props = {
  room: string;
  person: { id: string; name: string };
  messages: {
    id: string;
    content: string;
    createdAt: string;
    endToEnd?: boolean;
  }[];
  close: (result?: string) => void;
};
export default function ReportDialog({ room, person, messages, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selected, pick] = useState(""),
    [error, warn] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const message = messages.find((m) => m.id === selected);
  return (
    <dialog
      ref={ref}
      className="report panel"
      aria-labelledby="report-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          if (selected && !message) {
            warn("Message changed. Select again or report the conversation.");
            return;
          }
          lock(true);
          warn("");
          try {
            await api.post("/moderation/reports", {
              ...fields,
              reportedUserId: person.id,
              reportedContentType: message ? "MESSAGE" : "BEHAVIOR",
              reportedContentId: message?.id || room,
              excerpt: message?.endToEnd ? undefined : message?.content,
            });
            close("Report submitted. Use Block to stop contact.");
          } catch (e: any) {
            warn(e.response?.data?.message || "Could not submit this report.");
            lock(false);
          }
        }}
      >
        <h2 id="report-title">Report @{person.name}</h2>
        <p>
          {message?.endToEnd &&
            "Encrypted text stays private. Only the message ID and your report will be sent. "}
          Only the details you submit here go to the review queue. For immediate
          danger, contact local emergency services.
        </p>
        <label className="stack">
          Reason
          <select name="reason" required defaultValue="">
            <option value="" disabled>
              Choose a category
            </option>
            {Object.entries(reasons).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="stack">
          Details (optional)
          <textarea
            name="description"
            rows={3}
            maxLength={750}
            placeholder="Describe what happened without sharing private information."
          />
        </label>
        <label className="stack">
          Share one message (optional)
          <select value={selected} onChange={(e) => pick(e.target.value)}>
            <option value="">No message attached</option>
            {messages.map((m) => (
              <option key={m.id} value={m.id}>
                {new Date(m.createdAt).toLocaleTimeString()} ·{" "}
                {m.content.slice(0, 42)}
              </option>
            ))}
          </select>
        </label>
        {message && <blockquote dir="auto">{message.content}</blockquote>}
        <p className="muted">
          {message?.endToEnd
            ? "Reviewers receive a reference only."
            : "Selected server-readable text is saved with the report, even after deletion."}{" "}
          Do not copy or attach illegal material.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => close()}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Submit report
          </button>
        </div>
      </form>
    </dialog>
  );
}
