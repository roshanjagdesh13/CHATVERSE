"use client";
import { useEffect, useState } from "react";
import api from "@/lib/api";
export default function Account() {
  const [verify, setVerify] = useState(false),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const sync = () => {
      setVerify(location.hash === "#verify");
      setStatus("");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>, send: boolean) {
    e.preventDefault();
    setBusy(true);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const r = await api.post(
        "/auth/" +
          (send
            ? verify
              ? "verification"
              : "forgot"
            : verify
              ? "verify-email"
              : "reset"),
        data,
      );
      setStatus(r.data.message);
    } catch (e: any) {
      setStatus(e.response?.data.message || "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="shell">
      <nav>
        <a href={verify ? "/dashboard" : "/login"}>← Back</a>
      </nav>
      <section key={String(verify)} className="panel stack max-w-lg mx-auto">
        <h1>{verify ? "Verify email" : "Recover access"}</h1>
        <form className="stack" onSubmit={(e) => submit(e, true)}>
          {!verify && (
            <input
              name="email"
              type="email"
              aria-label="Email"
              placeholder="Email"
              required
            />
          )}
          <button disabled={busy}>Send code</button>
        </form>
        <form className="stack" onSubmit={(e) => submit(e, false)}>
          <input
            name="token"
            aria-label="Email code"
            placeholder="Code from email"
            required
          />
          {!verify && (
            <input
              name="password"
              type="password"
              aria-label="New password"
              placeholder="New password (10+ characters)"
              required
              minLength={10}
            />
          )}
          <button disabled={busy}>
            {verify ? "Verify" : "Reset password"}
          </button>
        </form>
        <p role="status">{status}</p>
      </section>
    </main>
  );
}
