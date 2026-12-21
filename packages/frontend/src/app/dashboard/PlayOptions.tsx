"use client";
import { useEffect, useState } from "react";
import { MessageCircle, Gamepad2, Users, Search, Flag } from "lucide-react";
import api from "@/lib/api";
import { socketService } from "@/lib/socket";

export function Difficulty({
  level,
  change,
  disabled = false,
}: {
  level: string;
  change: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      aria-label="Roo difficulty"
      disabled={disabled}
      value={level}
      onChange={(e) => change(e.target.value)}
    >
      <option value="beginner">Beginner</option>
      <option value="intermediate">Intermediate</option>
      <option value="advanced">Advanced</option>
    </select>
  );
}
export default function PlayOptions({ friends }: { friends: () => void }) {
  const [level, setLevel] = useState("intermediate"),
    [game, setGame] = useState("FOOTBALL_STADIUM"),
    [busy, lock] = useState(false),
    [waiting, wait] = useState(false),
    [note, say] = useState("");
  function open(id: string, mode: string) {
    location.assign("/chat/" + id + "?enter=" + mode);
  }
  useEffect(() => {
    const socket = socketService.getSocket() || socketService.connect();
    const ready = ({ id }: { id: string }) => {
      wait(false);
      open(id, "match");
    };
    const expire = () => {
      wait(false);
      say("No friend matched this time. Try again or choose Roo.");
    };
    const lost = () => {
      if (waiting) {
        wait(false);
        say("Search stopped. Reconnect and try again.");
      }
    };
    socket.on("match:ready", ready);
    socket.on("match:expired", expire);
    socket.on("disconnect", lost);
    return () => {
      socket.off("match:ready", ready);
      socket.off("match:expired", expire);
      socket.off("disconnect", lost);
    };
  }, [waiting]);
  useEffect(
    () => () => {
      socketService.getSocket()?.emit("match:cancel", {});
    },
    [],
  );
  function cancel() {
    if (waiting) socketService.getSocket()?.emit("match:cancel", {});
    wait(false);
    say("");
  }
  async function start(mode: string) {
    cancel();
    lock(true);
    try {
      const { data } = await api.post("/messages/roo", {
        action: "start",
        mode,
        game,
        level,
      });
      open(data.id, mode);
    } catch (e: any) {
      say(e.response?.data?.message || "Roo is unavailable. Try again later.");
      lock(false);
    }
  }
  async function find() {
    const socket = socketService.getSocket();
    if (!socket?.connected) {
      say("Reconnecting. Please try again.");
      return;
    }
    wait(true);
    say("");
    try {
      const res = await socket
        .timeout(8000)
        .emitWithAck("match:find", { game });
      if (!res.ok) {
        wait(false);
        say(res.error);
      }
    } catch {
      cancel();
      say("Could not start a search. Try again.");
    }
  }
  return (
    <section className="play-options stack" aria-label="Chat and play">
      <div className="row">
        <div className="roo-face" aria-hidden="true">
          <i />
        </div>
        <div className="grow">
          <h3>
            Roo <small>Computer player</small>
          </h3>
          <p className="muted">Local replies · No external AI</p>
        </div>
        <button
          className="primary"
          disabled={busy}
          onClick={() => start("chat")}
        >
          <MessageCircle size={17} /> Chat with Roo
        </button>
      </div>
      <div className="play-actions">
        <select
          aria-label="Choose game"
          disabled={busy || waiting}
          value={game}
          onChange={(e) => setGame(e.target.value)}
        >
          <option value="FOOTBALL_STADIUM">Football</option>
          <option value="GAMING_ARENA">Beacon Dash</option>
        </select>
        <Difficulty level={level} change={setLevel} disabled={busy} />
        <button disabled={busy} onClick={() => start("play")}>
          <Gamepad2 size={18} />
          Play with Roo
        </button>
        <button disabled={busy} onClick={() => start("practice")}>
          <Flag size={16} />
          Practice with Roo
        </button>
      </div>
      <p className="muted">
        {game === "FOOTBALL_STADIUM"
          ? "Blue attacks right. Score before the clock runs out."
          : "Race to the mint diamond. First to five wins."}{" "}
        Practice waits for your first move.
      </p>
      <div className="row">
        <button
          disabled={busy}
          onClick={() => {
            cancel();
            friends();
          }}
        >
          <Users size={17} /> Play with friends
        </button>
        <button disabled={busy} onClick={waiting ? cancel : find}>
          <Search size={16} />
          {waiting ? "Cancel search" : "Find an opponent"}
        </button>
        <span className="muted">Friends looking for the same game only</span>
      </div>
      <small role="status">
        {waiting
          ? "Searching for up to 45 seconds. Choose Roo anytime to cancel."
          : note}
      </small>
    </section>
  );
}
