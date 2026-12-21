"use client";
import { useState, useEffect, useRef } from "react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import api from "@/lib/api";
import {
  keyFile,
  remember,
  setup,
  unlock,
  pin,
  safety,
  type Participant,
} from "@/lib/private-chat";
import type { PrivateKey } from "openpgp";
export default function Encryption({
  me,
  id,
  people,
  active,
  unlocked,
  onKey,
  reload,
  verified,
  onVerify,
}: {
  me: string;
  id: string;
  people: Participant[];
  active: boolean;
  unlocked: boolean;
  onKey: (key: PrivateKey) => void;
  reload: () => Promise<void>;
  verified: boolean;
  onVerify: (code: string) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [notice, say] = useState(""),
    [code, setCode] = useState(""),
    [file, setFile] = useState("");
  const self = people.find((p) => p.userId === me);
  const ready = people.filter((p) => p.consent).length;
  useEffect(() => {
    let current = true;
    setCode("");
    if (people.every((p) => p.user.chatKey))
      void safety(id, people).then((h) => {
        if (current) setCode(h);
      });
    return () => {
      current = false;
    };
  }, [id, people]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      await fn();
    } catch (e: any) {
      say(
        e.response?.data?.message ||
          "Could not unlock. Check your passphrase and the key file for this account.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!self) return null;
  return (
    <>
      <button
        className="privacy-toggle"
        onClick={() => {
          say("");
          modal.current?.showModal();
        }}
      >
        {active ? <LockKeyhole size={16} /> : <ShieldCheck size={16} />}
        {active
          ? "End-to-end encrypted · " +
            (!unlocked ? "Unlock" : verified ? "Verified" : "Verify identities")
          : ready
            ? "Encryption pending · " + ready + "/" + people.length
            : "Server-readable · Set up encryption"}
      </button>
      <dialog
        className="report panel private-dialog"
        ref={modal}
        aria-label="Chat encryption"
      >
        <div className="stack">
          <div className="row">
            <h2 className="grow">Chat encryption</h2>
            <button onClick={() => modal.current?.close()}>Close</button>
          </div>
          <p>
            {active
              ? "Only devices with a participant’s private key can read new message text."
              : "Everyone must opt in before encryption starts. Until then, chat text stays server-readable. Once enabled, encryption cannot be switched off."}
          </p>
          <p className="muted">
            Earlier messages keep their original protection. Membership,
            reactions, world commands and suggested scenes are visible to the
            server. Roo never joins this chat.
          </p>
          {!unlocked ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const passphrase = String(new FormData(form).get("passphrase"));
                form.reset();
                void run(async () => {
                  const { data } = await api.get("/messages/identity");
                  let identity = data.chatKey,
                    source = file || keyFile(me);
                  if (!identity) {
                    if (file) throw Error();
                    const pair = await setup(passphrase);
                    identity = pair.chatKey;
                    source = pair.file;
                    remember(me, source);
                    await api.post("/messages/identity", { chatKey: identity });
                  }
                  const key = await unlock(source, passphrase, identity);
                  remember(me, source);
                  onKey(key);
                  await reload();
                  say(
                    "Unlocked. Save your protected key file before clearing this browser.",
                  );
                });
              }}
            >
              <p>
                {self.user.chatKey
                  ? "Use your encryption passphrase. On a new browser, select your protected key file first."
                  : "Choose a separate passphrase of at least 16 characters. Your key stays in this browser. Losing it or your passphrase can permanently lock you out."}
              </p>
              {self.user.chatKey && (
                <label>
                  Restore key file
                  <input
                    type="file"
                    accept=".cvkey"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      setFile(f && f.size <= 4096 ? await f.text() : "");
                    }}
                  />
                </label>
              )}
              <input
                required
                type="password"
                name="passphrase"
                minLength={16}
                maxLength={256}
                autoComplete="off"
                aria-label="Encryption passphrase"
                placeholder="Encryption passphrase"
              />
              <button disabled={busy}>
                {self.user.chatKey ? "Unlock messages" : "Create private key"}
              </button>
            </form>
          ) : (
            <>
              <div className="row">
                <button
                  onClick={() => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(new Blob([keyFile(me)]));
                    a.download = "chatverse-" + me.slice(0, 8) + ".cvkey";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  }}
                >
                  Save protected key
                </button>
                <button onClick={() => location.reload()}>Lock now</button>
              </div>
              {!active && (
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api.post(
                        "/messages/conversations/" + id + "/encryption",
                        { enable: !self.consent },
                      );
                      await reload();
                    })
                  }
                >
                  {self.consent
                    ? "Withdraw request"
                    : "Agree to encrypt this chat"}
                </button>
              )}
              {active && code && (
                <>
                  <strong>
                    Compare the entire safety number outside ChatVerse with
                    every participant.
                  </strong>
                  <code className="safety-number">
                    {code.match(/.{4}/g)?.join(" ")}
                  </code>
                  <button
                    disabled={verified || busy}
                    onClick={() =>
                      run(async () => {
                        if (code !== (await safety(id, people))) throw Error();
                        for (const p of people)
                          if (p.user.chatKey)
                            localStorage.setItem(
                              "cv:peer:" + id + ":" + p.userId,
                              p.user.chatKey,
                            );
                        localStorage.setItem(pin(id, me), code);
                        onVerify(code);
                        modal.current?.close();
                        await reload();
                      })
                    }
                  >
                    {verified
                      ? "Identities verified"
                      : "All participants match"}
                  </button>
                </>
              )}
            </>
          )}
          {people.map((m) => (
            <div key={m.userId}>
              @{m.user.username} · {m.consent ? "Agreed" : "Waiting"}
            </div>
          ))}
          <p role="status">{busy ? "Working…" : notice}</p>
        </div>
      </dialog>
    </>
  );
}
