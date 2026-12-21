"use client";
import { useEffect, useState, useRef } from "react";
import Encryption from "./Encryption";
import {
  safety,
  seal,
  reveal,
  pin,
  protectedRoom,
  type Participant,
} from "@/lib/private-chat";
import type { PrivateKey } from "openpgp";
import { suggest } from "@chatverse/shared/dist/intent";
import ReportDialog from "./ReportDialog";
import { Difficulty } from "../../dashboard/PlayOptions";
import Voice from "./Voice";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import type { State } from "./World";
import api, { messagesApi, worldsApi, friendsApi } from "@/lib/api";
import { socketService } from "@/lib/socket";
import { ArrowLeft, Send } from "lucide-react";
const World = dynamic(() => import("./World"), { ssr: false });
type Member = Participant & {
  userId: string;
  user: { username: string };
  lastReadAt: string;
};
type Message = {
  id: string;
  content: string;
  isDeleted: boolean;
  isEdited: boolean;
  createdAt: string;
  senderId: string;
  sender: { username: string; chatKey?: string };
  endToEnd?: boolean;
  clientId?: string;
  locked?: boolean;
  reactions: { userId: string; emoji: string }[];
};
export default function Chat() {
  const { id } = useParams<{ id: string }>();
  // The socket can report membership loss before the HTTP response arrives.
  const leaving = useRef(false);
  function returnToChats() {
    if (leaving.current) return;
    leaving.current = true;
    location.replace("/dashboard");
  }
  const [report, reporting] = useState<{ id: string; name: string }>();
  const [roo, configure] = useState<{
    level: string;
    muted: boolean;
    mode: string;
  }>();
  const [loaded, ready] = useState(false);
  function manage(action: string, level?: string) {
    if (
      action === "delete" &&
      !confirm(
        "Delete all Roo messages and this world? Submitted safety reports will remain.",
      )
    )
      return;
    attempt(async () => {
      const { data } = await api.post("/messages/roo", { action, id, level });
      if (["end", "delete"].includes(action)) {
        returnToChats();
        return;
      }
      configure((old) => old && { ...old, ...data });
    });
  }
  const [me, setMe] = useState(""),
    [group, setGroup] = useState(false),
    [members, setMembers] = useState<Member[]>([]),
    [worlds, setWorlds] = useState<string[]>([]),
    [state, setState] = useState<State>(),
    [messages, setMessages] = useState<Message[]>([]),
    [notice, setNotice] = useState(""),
    [status, setStatus] = useState("Connecting…"),
    [typing, setTyping] = useState(""),
    [text, setText] = useState(""),
    [edit, setEdit] = useState(""),
    [search, setSearch] = useState(""),
    [world, setWorld] = useState(true),
    [bubbles, setBubbles] = useState<Record<string, string>>({}),
    [time, setTime] = useState(0),
    [busy, setBusy] = useState(false),
    [more, setMore] = useState(true);
  const [summary, describe] = useState(""),
    [voice, choose] = useState<SpeechSynthesisVoice>(),
    [reading, readId] = useState("");
  useEffect(() => {
    if (!window.speechSynthesis || localStorage.localReader !== "yes") return;
    const synth = window.speechSynthesis;
    const voices = () =>
      choose(
        synth
          .getVoices()
          .filter((v) => v.localService)
          .sort(
            (a, b) =>
              Number(b.lang === navigator.language) -
              Number(a.lang === navigator.language),
          )[0],
      );
    voices();
    synth.addEventListener("voiceschanged", voices);
    return () => {
      synth.removeEventListener("voiceschanged", voices);
      synth.cancel();
    };
  }, [id]);
  function speak(m: Message) {
    const synth = window.speechSynthesis;
    synth.cancel();
    if (reading === m.id) {
      readId("");
      return;
    }
    if (!voice?.localService) return;
    const line = new SpeechSynthesisUtterance(m.content);
    line.voice = voice;
    line.lang = voice.lang;
    readId(m.id);
    line.onend = line.onerror = () =>
      readId((old) => (old === m.id ? "" : old));
    synth.speak(line);
  }
  function describeScene() {
    socketService
      .getSocket()
      ?.timeout(5000)
      .emit("scene:summary", {}, (err: any, r: any) => {
        const s = r?.summary;
        describe(
          err || !r?.ok
            ? "Could not refresh"
            : s
              ? s.environment.replaceAll("_", " ") +
                " · " +
                s.count +
                " in world" +
                (s.score ? " · " + s.score.join(" – ") : "")
              : "Nobody is in 3D",
        );
      });
  }
  const mode = useRef(true);
  const [switching, switchMode] = useState(false),
    [cue, setCue] = useState("");
  function toggle() {
    const socket = socketService.getSocket();
    if (!socket?.connected || switching) return;
    const next = !mode.current;
    switchMode(true);
    mode.current = next;
    socket
      .timeout(8000)
      .emit(
        "conversation:join",
        { conversationId: id, world: next },
        (err: any, res: any) => {
          switchMode(false);
          if (err || !res?.ok) {
            mode.current = !next;
            setNotice("Could not switch views. Reconnecting.");
            socket.disconnect().connect();
            return;
          }
          setWorld(next);
          describe("");
          setBubbles({});
          if (!next) setState(undefined);
        },
      );
  }
  const privateKey = useRef<PrivateKey>();
  const encrypted = useRef(false);
  const refresh = useRef<() => Promise<void>>(async () => {});
  const [protectedChat, protect] = useState(false),
    [unlocked, setUnlocked] = useState(false),
    [trusted, trust] = useState(""),
    [roster, setRoster] = useState("");
  const verified = !!trusted && trusted === roster;
  const liveBuffer = useRef<Map<string, Message>>();
  const sending = useRef<{
    text: string;
    key: string;
    packet?: string;
    roster?: string;
  }>();
  const version = useRef(0);
  const lastTyped = useRef(0);
  const log = useRef<HTMLDivElement>(null),
    query = useRef(""),
    bottom = useRef(true);
  function emit(event: string, data: any) {
    if (!socketService.getSocket()?.connected) {
      setNotice("Reconnecting…");
      return;
    }
    socketService.emit(event, data);
  }
  const cmd = (v: string) => emit("command", v);
  async function attempt(fn: () => Promise<any>) {
    try {
      await fn();
    } catch (e: any) {
      setNotice(
        e.response?.data?.message ||
          (protectedChat
            ? "Could not complete the request. Check your key, membership and message content."
            : "Could not complete request"),
      );
    }
  }
  const scanBefore = useRef<string | undefined>(undefined);
  async function history(q = "", before?: string) {
    const request = ++version.current;
    const buffer = new Map<string, Message>();
    liveBuffer.current = buffer;
    query.current = q;
    const r = await api.get("/messages/conversations/" + id + "/messages", {
      params: { before },
    });
    const rows: Message[] = r.data;
    const last = rows.length === 50 ? rows[0].id : undefined;
    const decoded: Message[] = [];
    for (let i = 0; i < rows.length; i += 5) {
      if (request !== version.current) return;
      decoded.push(
        ...(await Promise.all(
          rows.slice(i, i + 5).map((m) => reveal(id, m, privateKey.current)),
        )),
      );
    }
    r.data = q
      ? decoded.filter(
          (m) => !m.locked && m.content.toLowerCase().includes(q.toLowerCase()),
        )
      : decoded;
    if (request !== version.current || query.current !== q) return;
    liveBuffer.current = undefined;
    scanBefore.current = q ? last : undefined;
    setMore(!!last);
    setMessages((prev) =>
      before
        ? [
            ...new Map(
              [...r.data, ...prev].map((x: Message) => [x.id, x]),
            ).values(),
          ]
        : [
            ...new Map<string, Message>(
              [...r.data, ...buffer.values()].map(
                (m: Message) => [m.id, m] as const,
              ),
            ).values(),
          ].filter((m) => !m.isDeleted),
    );
  }
  useEffect(() => {
    if (!localStorage.sessionRevision) {
      location.replace("/login");
      return;
    }
    const user = JSON.parse(localStorage.user).id;
    setMe(user);
    privateKey.current = undefined;
    setUnlocked(false);
    trust("");
    setRoster("");
    ready(false);
    encrypted.current = !!localStorage.getItem(protectedRoom(id, user));
    protect(encrypted.current);
    setMessages([]);
    sending.current = undefined;
    setText("");
    setEdit("");
    let active = true,
      last = 0,
      timer: ReturnType<typeof setTimeout>;
    setBubbles({});
    setTyping("");
    const speech = new Map<string, string>();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const enter = new URLSearchParams(location.search).get("enter");
    let startGame = ["match", "play", "practice"].includes(enter || "");
    mode.current =
      startGame || (enter !== "chat" && localStorage.textFirst !== "yes");
    setWorld(mode.current);
    const socket = socketService.connect();
    let cueTimer: ReturnType<typeof setTimeout>;
    socket.on("cue", ({ name, text }) => {
      if (localStorage.quietCues === "yes") return;
      clearTimeout(cueTimer);
      setCue(name + " · " + text);
      cueTimer = setTimeout(() => setCue(""), 9000);
    });
    let rosterVersion = 0;
    async function refreshMembers() {
      const current = ++rosterVersion;
      const room = await messagesApi.getConversation(id);
      if (active && current === rosterVersion) {
        const locked = protectedRoom(id, user);
        if (room.data.endToEnd) localStorage.setItem(locked, "1");
        if (!room.data.endToEnd && localStorage.getItem(locked)) {
          ready(false);
          setNotice("Encryption state changed. Sending blocked.");
          return;
        }
        encrypted.current = !!room.data.endToEnd;
        protect(encrypted.current);
        if (encrypted.current) {
          const hash = await safety(id, room.data.members);
          if (!active || current !== rosterVersion) return;
          setRoster(hash);
          trust(localStorage.getItem(pin(id, user)) || "");
        }
        setMembers(room.data.members);
        setGroup(room.data.type === "GROUP");
        configure(
          room.data.rooOwnerId
            ? {
                level: room.data.rooLevel,
                muted: room.data.rooMuted,
                mode: room.data.rooMode,
              }
            : undefined,
        );
        ready(true);
      }
    }
    refresh.current = refreshMembers;
    socket.on("roster", () => attempt(refreshMembers));
    socket.on("membership:ended", (roomId) => {
      if (roomId === id) returnToChats();
    });
    const join = () =>
      socket.emit(
        "conversation:join",
        { conversationId: id, world: mode.current, startGame },
        (r: any) => {
          if (!active) return;
          if (!r.ok) {
            setStatus("Access denied");
            return;
          }
          startGame = false;
          setStatus("Live");
          setNotice("");
          attempt(async () => {
            await refreshMembers();
            await history(query.current);
            if (!document.hidden) await messagesApi.markAsRead(id);
          });
        },
      );
    socket.on("connect", join);
    socket.on("expired", () =>
      setTimeout(() => attempt(() => api.get("/users/me")), 1200),
    );
    socket.on("disconnect", (reason) => {
      setStatus(
        reason === "io server disconnect" ? "Disconnected" : "Reconnecting…",
      );
      setState(undefined);
    });
    const renew = () => {
      socket.disconnect().connect();
    };
    window.addEventListener("renew", renew);
    socket.on("connect_error", () => {
      setStatus("Reconnecting…");
      attempt(() => api.get("/users/me"));
    });
    socket.on("state", (s: State) => {
      if (!mode.current) return;
      setState(s);
      setTime(Date.now() - s.serverTime);
    });
    socket.on("notice", setNotice);
    socket.on("arrival", (name: string) => {
      setNotice(name + " entered the world");
      setTimeout(
        () =>
          setNotice((old) => (old === name + " entered the world" ? "" : old)),
        3500,
      );
    });
    socket.on("read", (m) =>
      setMembers((old) =>
        old.map((x) =>
          x.userId === m.userId ? { ...x, lastReadAt: m.lastReadAt } : x,
        ),
      ),
    );
    socket.on("typing", (m) => {
      clearTimeout(timer);
      setTyping(m.active ? m.userId : "");
      timer = setTimeout(() => setTyping(""), 3200);
    });
    const read = () => {
      if (!document.hidden) attempt(() => messagesApi.markAsRead(id));
    };
    document.addEventListener("visibilitychange", read);
    let incoming = Promise.resolve();
    socket.on("message:new", (wire: Message, updating = false) => {
      incoming = incoming
        .then(async () => {
          const m = await reveal(id, wire, privateKey.current);
          if (!active) return;
          if (updating && speech.get(m.senderId) === m.id)
            setBubbles((old) => ({
              ...old,
              [m.senderId]: m.isDeleted ? "" : m.content,
            }));
          if (query.current) {
            attempt(() => history(query.current));
            return;
          }
          liveBuffer.current?.set(m.id, m);
          setMessages((prev) =>
            m.isDeleted
              ? prev.filter((x) => x.id !== m.id)
              : prev.some((x) => x.id === m.id)
                ? prev.map((x) => (x.id === m.id ? m : x))
                : updating
                  ? prev
                  : [...prev, m],
          );
          if (updating || m.isDeleted) return;
          if (m.senderId !== user) read();
          if (!mode.current) return;
          speech.set(m.senderId, m.id);
          setBubbles((old) => ({ ...old, [m.senderId]: m.content }));
          clearTimeout(timers.get(m.senderId));
          timers.set(
            m.senderId,
            setTimeout(() => {
              speech.delete(m.senderId);
              setBubbles((old) => ({ ...old, [m.senderId]: "" }));
            }, 4500),
          );
        })
        .catch(() =>
          setNotice("Message unavailable. Reload the conversation."),
        );
    });
    function key(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        !mode.current ||
        /INPUT|SELECT|TEXTAREA/.test((e.target as Element).tagName) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.key === " " && (e.target as Element).tagName === "BUTTON") return;
      const dir: Record<string, string> = {
        ArrowLeft: "left",
        ArrowRight: "right",
        ArrowUp: "up",
        ArrowDown: "down",
        x: "find seat",
        a: "left",
        s: "down",
        d: "right",
        w: "up",
        " ": "kick",
      };
      if (dir[e.key]) {
        e.preventDefault();
        if (Date.now() - last > 95) {
          last = Date.now();
          cmd(dir[e.key]);
        }
      }
    }
    window.addEventListener("keydown", key);
    attempt(async () =>
      setWorlds(
        (await worldsApi.getWorlds()).data
          .map((w: any) => w.environment)
          .sort(),
      ),
    );
    const tick = setInterval(() => {
      if (socket.connected) attempt(() => api.get("/users/me"));
    }, 60000);
    return () => {
      active = false;
      version.current++;
      liveBuffer.current = undefined;
      clearTimeout(timer);
      timers.forEach(clearTimeout);
      clearInterval(tick);
      clearTimeout(cueTimer);
      window.removeEventListener("renew", renew);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("keydown", key);
      socketService.disconnect();
    };
  }, [id]);
  useEffect(() => {
    if (log.current && bottom.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);
  const [now, clock] = useState(0);
  useEffect(() => {
    if (
      state?.waiting ||
      !world ||
      !["FOOTBALL_STADIUM", "GAMING_ARENA"].includes(state?.environment || "")
    )
      return;
    clock(Date.now());
    const t = setInterval(() => clock(Date.now()), 500);
    return () => clearInterval(t);
  }, [world, state?.environment, state?.waiting]);
  const seconds = state
    ? (state.pausedSeconds ??
      Math.max(0, Math.ceil((state.end - (now || Date.now()) + time) / 1000)))
    : 0;
  const others = members.filter((x) => x.userId !== me);
  return (
    <main className="room">
      {report && (
        <ReportDialog
          room={id}
          person={report}
          messages={messages
            .filter(
              (m) => m.senderId === report.id && !m.isDeleted && !m.locked,
            )
            .slice(-30)
            .reverse()}
          close={(result) => {
            reporting(undefined);
            if (result) setNotice(result);
          }}
        />
      )}
      <nav>
        <a href="/dashboard">
          <ArrowLeft size={17} />
          Chats
        </a>
        <strong>
          {others
            .map((x) =>
              x.userId === "system-roo" ? "Roo · Computer" : x.user.username,
            )
            .join(", ")
            .slice(0, 38)}
        </strong>
        <small role="status">{status}</small>
        <button disabled={switching || status !== "Live"} onClick={toggle}>
          {world ? "Leave world" : "Enter world"}
        </button>
      </nav>
      <span role="status" className={cue ? "flash" : ""}>
        {cue}
      </span>
      {notice && (
        <div role="alert" className="flash">
          <button onClick={() => setNotice("")}>{notice} ×</button>
        </div>
      )}
      <div
        className="play"
        style={world ? {} : { display: "flex", justifyContent: "center" }}
      >
        {world && (
          <section className="stage" aria-label="Shared world">
            {state && (
              <>
                <World state={state} me={me} bubbles={bubbles} />
                <div className="overlay line">
                  <select
                    aria-label="World"
                    value={state.environment}
                    onChange={(e) => emit("scene", e.target.value)}
                  >
                    {worlds.map((v) => (
                      <option key={v} value={v}>
                        {v.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                  {state.manual && (
                    <button onClick={() => emit("scene", "AUTO")}>
                      Resume auto
                    </button>
                  )}
                  {["FOOTBALL_STADIUM", "GAMING_ARENA"].includes(
                    state.environment,
                  ) && (
                    <b>
                      {state.environment === "GAMING_ARENA"
                        ? "Beacon Dash · "
                        : ""}
                      {state.waiting && "Your move · "}
                      {state.goalUntil > now - time ? "GOAL! " : ""}
                      {state.score.join(" : ")} · {seconds}s{" "}
                      {!seconds &&
                        (state.score[0] === state.score[1]
                          ? "Draw"
                          : state.score[0] > state.score[1]
                            ? "Blue wins"
                            : "Red wins")}
                      {!seconds && (
                        <button onClick={() => cmd("restart")}>Restart</button>
                      )}
                    </b>
                  )}
                </div>
                <div className="controls row">
                  {[
                    "left",
                    "up",
                    "down",
                    "right",
                    "wave",
                    "jump",
                    state.environment === "FOOTBALL_STADIUM"
                      ? "kick"
                      : state.door
                        ? "close door"
                        : "open door",
                    ...(state.environment === "FOOTBALL_STADIUM"
                      ? []
                      : [
                          "toggle lamp",
                          "find seat",
                          state.players.find((p) => p.id === me)?.pose === "sit"
                            ? "stand"
                            : "sit",
                        ]),
                    ...(state.environment === "CITY_STREET"
                      ? [state.car.driver === me ? "exit car" : "enter car"]
                      : []),
                  ].map((v, i) => (
                    <button
                      key={v}
                      aria-pressed={v === "toggle lamp" ? state.lit : undefined}
                      aria-label={v}
                      onClick={() => cmd(v)}
                    >
                      {["←", "↑", "↓", "→"][i] || v}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
        <section
          className="panel stack"
          style={world ? {} : { width: "min(100%,760px)" }}
        >
          {loaded &&
            (roo ? (
              <small>
                Roo reads this chat on the server. Other chats stay separate.
              </small>
            ) : (
              <Encryption
                me={me}
                people={members}
                id={id}
                active={protectedChat}
                verified={verified}
                onVerify={trust}
                unlocked={unlocked}
                onKey={(key) => {
                  privateKey.current = key;
                  setUnlocked(true);
                }}
                reload={async () => {
                  await refresh.current();
                  await history(query.current);
                }}
              />
            ))}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              attempt(() => history(search));
            }}
          >
            <input
              className="grow"
              aria-label="Search messages"
              placeholder="Search messages"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (!e.target.value) attempt(() => history());
              }}
            />
            <button>Search</button>
          </form>
          {status === "Live" && loaded && !roo && (
            <>
              <Voice notice={setNotice} />
              <select
                aria-label="Send a live cue"
                value=""
                onChange={(e) => emit("cue", e.target.value)}
              >
                <option disabled value="">
                  Live cue
                </option>
                {["Please type", "One moment", "Please repeat", "Ready"].map(
                  (v) => (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
            </>
          )}
          {roo && (
            <div className="roo-tools stack">
              <p>
                <small>
                  {roo.mode === "practice" ? "Practice · " : ""}Roo · Computer
                </small>{" "}
                Local replies from this chat only. No external AI or microphone.
              </p>
              <div className="row">
                <Difficulty
                  level={roo.level}
                  change={(v) => manage("level", v)}
                />
                <button onClick={() => manage(roo.muted ? "unmute" : "mute")}>
                  {roo.muted ? "Unmute Roo" : "Mute Roo"}
                </button>
                <button onClick={() => manage("end")}>End chat</button>
              </div>
              {roo.muted && (
                <p role="status">Replies paused. Messages still save here.</p>
              )}
              {world && state?.environment === "GAMING_ARENA" && (
                <p>Reach the mint diamond first. Five points wins.</p>
              )}
              {world && state?.environment === "FOOTBALL_STADIUM" && (
                <p>You’re blue. Get close and type /kick right to shoot.</p>
              )}
            </div>
          )}
          {!world && (
            <div className="row">
              <button disabled={status !== "Live"} onClick={describeScene}>
                Check world
              </button>
              <small role="status">{summary}</small>
            </div>
          )}
          <details>
            <summary>People and safety</summary>
            {roo && (
              <div className="row">
                <a className="primary" href="/dashboard">
                  Play with friends
                </a>
                <button onClick={() => manage("delete")}>
                  Delete Roo chat
                </button>
              </div>
            )}
            {group && (
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      "Leave this group? You will lose access to this conversation.",
                    )
                  )
                    attempt(async () => {
                      await api.post(
                        "/messages/conversations/" + id + "/leave",
                        {},
                      );
                      returnToChats();
                    });
                }}
              >
                Leave group
              </button>
            )}
            {state?.environment === "FOOTBALL_STADIUM" && (
              <p>
                Blue attacks right. Red attacks left.{" "}
                {state.goals.map((g, i) => (
                  <span key={i}>
                    {g.team === 0 ? "Blue" : "Red"} {g.at}s ·{" "}
                  </span>
                ))}
              </p>
            )}
            {others.map((m) => (
              <div className="line" key={m.userId}>
                @{m.user.username}
                <button
                  onClick={() =>
                    reporting({ id: m.userId, name: m.user.username })
                  }
                >
                  Report
                </button>
                {!roo && (
                  <button
                    onClick={() =>
                      attempt(async () => {
                        if (
                          !confirm(
                            "Block this account and pause your access to shared groups?",
                          )
                        )
                          return;
                        await friendsApi.blockUser(m.userId);
                        returnToChats();
                      })
                    }
                  >
                    Block
                  </button>
                )}
              </div>
            ))}
          </details>
          <div
            className="log"
            ref={log}
            role="log"
            aria-label="Messages"
            onScroll={(e) => {
              const l = e.currentTarget;
              bottom.current =
                l.scrollHeight - l.scrollTop - l.clientHeight < 75;
            }}
          >
            {more && (messages.length > 0 || scanBefore.current) && (
              <button
                onClick={() => {
                  bottom.current = false;
                  attempt(() =>
                    history(
                      query.current,
                      scanBefore.current || messages[0]?.id,
                    ),
                  );
                }}
              >
                {scanBefore.current
                  ? "Search earlier messages"
                  : "Earlier messages"}
              </button>
            )}
            {!messages.length && (
              <p className="muted">
                {query.current
                  ? scanBefore.current
                    ? "No matches in this batch"
                    : "No matches"
                  : roo
                    ? "Try “football tips”, “hola”, “پہیلی” or “puzzle”. End chat keeps your history."
                    : "Say hello or type “let’s play football”. Move with WASD, drag to rotate, scroll to zoom. Try /wave or /kick right."}
              </p>
            )}
            {messages.map((m) => {
              const mine = m.senderId === me;
              return (
                <article
                  key={m.id}
                  className={"bubble " + (mine ? "mine" : "")}
                >
                  <time>
                    {m.senderId === "system-roo"
                      ? "Roo · Computer"
                      : m.sender.username}{" "}
                    ·{" "}
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    {m.endToEnd
                      ? m.locked
                        ? "Locked · "
                        : "Encrypted · "
                      : protectedChat
                        ? "Earlier · server-readable · "
                        : ""}
                    {m.isEdited ? "edited" : ""}{" "}
                    {mine && others.some((x) => x.lastReadAt >= m.createdAt)
                      ? "✓✓"
                      : ""}
                  </time>
                  <p dir="auto">{m.content}</p>
                  <div className="row">
                    {voice && !m.locked && (
                      <button onClick={() => speak(m)}>
                        {reading === m.id ? "Stop" : "Read aloud"}
                      </button>
                    )}
                    {["👍", "❤️", "😂"].map((emoji) => {
                      const hits = m.reactions.filter((r) => r.emoji === emoji),
                        on = hits.some((r) => r.userId === me),
                        path = "/messages/" + m.id + "/reactions";
                      return (
                        <button
                          key={emoji}
                          aria-pressed={on}
                          onClick={() =>
                            attempt(() =>
                              on
                                ? api.delete(
                                    path + "/" + encodeURIComponent(emoji),
                                  )
                                : api.post(path, { emoji }),
                            )
                          }
                        >
                          {emoji}
                          {hits.length || ""}
                        </button>
                      );
                    })}
                    {mine && (
                      <>
                        <button
                          disabled={
                            m.locked ||
                            (protectedChat && (!unlocked || !verified))
                          }
                          onClick={() => {
                            setEdit(m.id);
                            setText(m.content);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() =>
                            attempt(() => api.delete("/messages/" + m.id))
                          }
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {typing && <small>Someone is typing…</small>}
          {edit && (
            <button
              onClick={() => {
                setEdit("");
                setText("");
              }}
            >
              Cancel edit
            </button>
          )}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim() || busy) return;
              setBusy(true);
              bottom.current = true;
              attempt(async () => {
                if (
                  !loaded ||
                  (!protectedChat &&
                    localStorage.getItem(protectedRoom(id, me)))
                )
                  throw Error();
                if (
                  protectedChat &&
                  (!verified ||
                    !privateKey.current ||
                    trusted !== localStorage.getItem(pin(id, me)))
                )
                  throw Error();
                if (edit)
                  await api.put("/messages/" + edit, {
                    content: protectedChat
                      ? await seal(
                          id,
                          me,
                          members,
                          privateKey.current!,
                          text,
                          "edit:" + edit,
                        )
                      : text,
                  });
                else if (text.startsWith("/")) cmd(text);
                else {
                  if (sending.current?.text !== text)
                    sending.current = { text, key: crypto.randomUUID() };
                  const attempt = sending.current;
                  if (protectedChat) {
                    if (!attempt.packet || attempt.roster !== roster) {
                      attempt.packet = await seal(
                        id,
                        me,
                        members,
                        privateKey.current!,
                        text,
                        "send:" + attempt.key,
                      );
                      attempt.roster = roster;
                    }
                    const scene = suggest([
                      ...messages
                        .filter((m) => !m.locked)
                        .slice(-3)
                        .map((m) => m.content),
                      text,
                    ]);
                    await api.post(
                      "/messages/conversations/" + id + "/messages",
                      { content: attempt.packet, clientId: attempt.key, scene },
                    );
                  } else
                    await messagesApi.sendMessage(
                      id,
                      text,
                      "TEXT",
                      attempt.key,
                    );
                  sending.current = undefined;
                }
                setText("");
                setEdit("");
                emit("typing", false);
              }).finally(() => setBusy(false));
            }}
          >
            <input
              dir="auto"
              value={text}
              disabled={
                busy || !loaded || (protectedChat && (!verified || !unlocked))
              }
              className="grow"
              aria-label="Message"
              placeholder="Message or /command"
              maxLength={2000}
              onChange={(e) => {
                setText(e.target.value);
                if (!e.target.value || Date.now() - lastTyped.current > 1000) {
                  lastTyped.current = Date.now();
                  emit("typing", !!e.target.value);
                }
              }}
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={
                busy ||
                !loaded ||
                (protectedChat && (!verified || !unlocked)) ||
                status !== "Live"
              }
            >
              <Send size={18} />
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
