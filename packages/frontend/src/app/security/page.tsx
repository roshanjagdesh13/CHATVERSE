"use client";
import { useEffect, useState } from "react";
import {
  ShieldCheck,
  Monitor,
  KeyRound,
  SlidersHorizontal,
} from "lucide-react";
import api from "@/lib/api";
type Session = {
  family: string;
  current: boolean;
  device: string;
  started: string;
};
type Details = {
  access?: "active" | "email" | "review";
  support?: string;
  enabled: boolean;
  staff: boolean;
  recovery: boolean;
  sessions: Session[];
};
export default function Security() {
  const [info, set] = useState<Details>(),
    [busy, lock] = useState(false),
    [notice, say] = useState(""),
    [seed, show] = useState(""),
    [backup, save] = useState(""),
    [preferences, prefs] = useState<Record<string, boolean>>({}),
    [queue, view] = useState<any>(),
    [restrictions, limits] = useState<any[]>([]);
  async function load() {
    set((await api.get("/auth/sessions")).data);
    limits((await api.get("/moderation/restrictions/me")).data);
  }
  async function run(fn: () => Promise<string>) {
    if (busy) return;
    lock(true);
    say("");
    try {
      say(await fn());
      await load();
    } catch (e: any) {
      say(e.response?.data?.message || "Could not complete this request");
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    if (!localStorage.sessionRevision) {
      location.replace("/login");
      return;
    }
    prefs({
      lightWorld: localStorage.lightWorld === "yes",
      localReader: localStorage.localReader === "yes",
      textFirst: localStorage.textFirst === "yes",
      quietCues: localStorage.quietCues === "yes",
    });
    run(async () => "");
  }, []);
  async function action(
    action: string,
    form?: HTMLFormElement,
    family?: string,
  ) {
    const values = form ? Object.fromEntries(new FormData(form)) : {};
    const call = async (after?: string) =>
      (await api.post("/auth/security", { action, family, ...values, after }))
        .data;
    const data = await call();
    if (action === "close") {
      localStorage.removeItem("user");
      localStorage.removeItem("sessionRevision");
      location.replace("/login");
      return "Account closed.";
    }
    if (action === "export") {
      const all = data.messages;
      let page = data;
      while (page.more) {
        page = await call(all.at(-1).id);
        all.push(...page.messages);
      }
      const a = document.createElement("a");
      a.download = "chatverse-private.json";
      a.href = URL.createObjectURL(
        new Blob(
          [JSON.stringify({ profile: data.profile, messages: all }, null, 2)],
          { type: "application/json" },
        ),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      form?.reset();
      return "Private copy downloaded. Keep it safe.";
    }
    if (action === "revoke") return "Signed out that session.";
    show(data.seed || "");
    save(data.recovery || "");
    if (!data.seed) form?.reset();
    return data.seed
      ? "Enter the key in your app within ten minutes."
      : "Protection updated. Other sessions signed out.";
  }
  async function review(values: any = {}) {
    if (values.id) await api.post("/moderation/review", values);
    view((await api.post("/moderation/review", { command: "queue" })).data);
    return values.id ? "Review recorded." : "Queue refreshed.";
  }
  return (
    <main className="shell vault">
      <nav>
        <a href="/dashboard">← Chats</a>
        <strong>
          <ShieldCheck /> Chatverse
        </strong>
        <button
          onClick={() =>
            run(async () => {
              await api.post("/auth/logout", {});
              localStorage.removeItem("sessionRevision");
              localStorage.removeItem("user");
              location.replace("/login");
              return "";
            })
          }
        >
          Sign out
        </button>
      </nav>
      <small>PRIVATE CONTROLS</small>
      <h1>Security & access</h1>
      {info?.access === "email" && (
        <section role="status">
          <h2>Verify your email</h2>
          <p>
            Before you can join chats,{" "}
            <a href="/account#verify">verify your address in Account</a>.
          </p>
        </section>
      )}
      {info?.access === "review" && (
        <section role="status">
          <h2>Adult eligibility review</h2>
          <p>
            Contact <a href={"mailto:" + info.support}>{info.support}</a> for
            the review process. Do not email identity documents. Once approved,
            return to Chats.
          </p>
        </section>
      )}
      <p role="status">{busy ? "Updating…" : notice}</p>
      {restrictions.map((r) => (
        <form
          className="panel stack"
          key={r.id}
          onSubmit={(e) => {
            e.preventDefault();
            const reason = new FormData(e.currentTarget).get("reason");
            run(async () => {
              await api.post("/moderation/appeals", {
                restrictionId: r.id,
                reason,
              });
              return "Appeal sent for review.";
            });
          }}
        >
          <h2>{r.restrictionType.replaceAll("_", " ")}</h2>
          {r.reason}
          <input
            required
            maxLength={1000}
            name="reason"
            placeholder="Explain what happened"
            aria-label="Reason for appeal"
          />
          <button disabled={busy}>Appeal decision</button>
        </form>
      ))}
      {info && (
        <div className="vaultgrid">
          <div className="stack">
            <section className="panel stack">
              <h2>
                <KeyRound />
                Authenticator <small>{info.enabled ? "On" : "Off"}</small>
              </h2>
              <p>
                Use a six-digit code alongside your password. Changing
                protection signs out other sessions.
              </p>
              {backup && (
                <div className="stack">
                  <strong>Save this one-use recovery code offline now</strong>
                  <code>{backup}</code>
                  <button onClick={() => save("")}>I saved it</button>
                </div>
              )}
              {info.enabled && !info.recovery && (
                <p>
                  Recovery code used. Set up your authenticator again to get a
                  new one.
                </p>
              )}
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  run(() =>
                    action(
                      info.enabled ? "disable" : seed ? "confirm" : "begin",
                      form,
                    ),
                  );
                }}
              >
                <input
                  name="password"
                  required
                  type="password"
                  autoComplete="current-password"
                  aria-label="Current password"
                  placeholder="Current password"
                />
                {seed && (
                  <>
                    <p>Add a time-based key in your app. Keep it private.</p>
                    <code>{seed}</code>
                  </>
                )}
                {(seed || info.enabled) && (
                  <input
                    name="code"
                    required
                    autoComplete="one-time-code"
                    placeholder="Authenticator or recovery code"
                    aria-label="Verification code"
                  />
                )}
                <button disabled={busy} className="primary">
                  {info.enabled
                    ? "Disable authenticator"
                    : seed
                      ? "Verify and enable"
                      : "Set up authenticator"}
                </button>
              </form>
            </section>
            <section className="panel stack">
              <h2>
                <SlidersHorizontal />
                Conversation preferences
              </h2>
              <p>Saved on this browser for all accounts.</p>
              {Object.entries({
                textFirst: "Start chats without 3D or movement updates",
                lightWorld: "Use lighter 3D graphics without shadows",
                quietCues: "Silence temporary live cues",
                localReader: "Show Read aloud when a local voice is available",
              }).map(([k, v]) => (
                <label className="row" key={k}>
                  <input
                    type="checkbox"
                    checked={!!preferences[k]}
                    onChange={(e) => {
                      localStorage.setItem(k, e.target.checked ? "yes" : "no");
                      prefs({ ...preferences, [k]: e.target.checked });
                    }}
                  />
                  {v}
                </label>
              ))}
            </section>
          </div>
          <div className="stack">
            <section className="panel stack">
              <h2>
                <Monitor />
                Active sessions
              </h2>
              <p>Browser names are estimates. Sign out anything unfamiliar.</p>
              {info.sessions.map((s) => (
                <div className="line" key={s.family}>
                  <div>
                    <strong>{s.device}</strong>
                    <p>{new Date(s.started).toLocaleString()}</p>
                  </div>
                  {s.current ? (
                    <small>This session</small>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(() => action("revoke", undefined, s.family))
                      }
                    >
                      Sign out device
                    </button>
                  )}
                </div>
              ))}
            </section>
            <form
              className="panel stack"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                run(() => action("export", form));
              }}
            >
              <h2>Download my data</h2>
              <p>
                Includes your profile and your own undeleted messages.
                End-to-end encrypted messages remain encrypted in this file.
              </p>
              <input
                required
                type="password"
                name="password"
                placeholder="Confirm password"
                aria-label="Export password"
                autoComplete="current-password"
              />
              <button disabled={busy}>Download JSON</button>
            </form>
            <details className="panel">
              <summary>Delete account</summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  run(() => action("close", form));
                }}
              >
                <p>
                  This permanently removes your profile, contacts and authored
                  message text. Groups pass to the earliest active member.
                  Safety records, membership history, copies held by others and
                  backups may remain. Export first.
                </p>
                <input
                  name="password"
                  required
                  type="password"
                  autoComplete="current-password"
                  placeholder="Confirm password"
                  aria-label="Deletion password"
                />
                {info.enabled && (
                  <input
                    required
                    name="code"
                    aria-label="Deletion code"
                    placeholder="Authenticator or recovery code"
                  />
                )}
                <input
                  required
                  pattern="DELETE"
                  aria-label="Type DELETE"
                  name="confirmation"
                  placeholder="Type DELETE"
                />
                <button disabled={busy}>Permanently delete account</button>
              </form>
            </details>
            {info.staff && (
              <button
                disabled={!info.enabled || busy}
                onClick={() => run(() => review())}
              >
                Review safety reports
              </button>
            )}
          </div>
        </div>
      )}
      {queue && (
        <section className="panel stack">
          <h2>Safety review</h2>
          <p>
            {queue.actions} audit entries · child safety first · two reviewers
            for suspensions and bans
          </p>
          <div className="row">
            {queue.counts.map((x: any) => (
              <small key={x.status}>
                {x.status} · {x._count}
              </small>
            ))}
          </div>
          {[...queue.reports, ...queue.appeals].map((r) => (
            <form
              key={r.id}
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                run(() =>
                  review({
                    ...values,
                    id: r.id,
                    command: r.restriction ? "appeal" : "report",
                  }),
                );
              }}
            >
              <strong>
                {r.restriction
                  ? "Appeal · " + r.restriction.reason
                  : r.system
                    ? "Roo · Computer"
                    : r.reportedContentType}{" "}
                · {new Date(r.createdAt).toLocaleString()}
              </strong>
              <p dir="auto">{r.reason}</p>
              {r.statement && <p dir="auto">Report details · {r.statement}</p>}
              {r.excerpt && (
                <blockquote dir="auto">
                  Submitted message · {r.excerpt}
                </blockquote>
              )}
              {r.reviewNotes && <p>Previous review · {r.reviewNotes}</p>}
              <select
                name="decision"
                aria-label="Decision"
                required
                defaultValue=""
              >
                <option disabled value="">
                  Choose decision
                </option>
                {(r.restriction
                  ? ["approve", "deny"]
                  : r.system
                    ? ["dismiss"]
                    : ["dismiss", "warn", "mute", "suspend", "ban"]
                ).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <input
                name="notes"
                aria-label="Review rationale"
                placeholder="Rationale without personal details"
                required
                minLength={4}
                maxLength={1000}
              />
              <button disabled={busy}>Record decision</button>
            </form>
          ))}
        </section>
      )}
    </main>
  );
}
