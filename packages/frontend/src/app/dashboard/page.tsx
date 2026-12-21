"use client";
import PlayOptions from "./PlayOptions";
import { useState, useEffect, useRef } from "react";
import { Boxes, LogOut, Search, MessageCircle } from "lucide-react";
import api, { authApi, usersApi, friendsApi, messagesApi } from "@/lib/api";
import { socketService } from "@/lib/socket";
type User = {
  id: string;
  username: string;
  displayName: string;
  isOnline: boolean;
  bio?: string;
};
export default function Dashboard() {
  const [inbox, setInbox] = useState<{
    invites: {
      conversationId: string;
      status: string;
      conversation: { name: string };
    }[];
    notifications: {
      id: string;
      title: string;
      message: string;
      isRead: boolean;
      createdAt: string;
    }[];
  }>({ invites: [], notifications: [] });
  const [profile, setProfile] = useState<
    User & { lastSeen: string; isFriend: boolean; isPending: boolean }
  >();
  const [me, set] = useState<any>(),
    [error, notice] = useState(""),
    [tab, select] = useState("Chats"),
    [friends, setFriends] = useState<User[]>([]),
    [requests, setRequests] = useState<any[]>([]),
    [rooms, setRooms] = useState<any[]>([]),
    [results, setResults] = useState<User[]>([]),
    [blocked, setBlocked] = useState<any[]>([]),
    [restrictions, setRestrictions] = useState<any[]>([]),
    [picked, setPicked] = useState<string[]>([]);
  const loadRevision = useRef(0);
  async function load() {
    const version = ++loadRevision.current;
    const [user, people, requests, rooms, blocked, restrictions, mail] =
      await Promise.all([
        usersApi.getMe(),
        friendsApi.getFriends(),
        friendsApi.getRequests(),
        messagesApi.getConversations(),
        api.get("/friends/blocked"),
        api.get("/moderation/restrictions/me"),
        api.get("/messages/inbox"),
      ]);
    if (version !== loadRevision.current) return;
    set(user.data);
    setInbox(mail.data);
    setFriends(people.data.map((x: any) => x.friend));
    setRequests(requests.data.received);
    setRooms(rooms.data);
    setBlocked(blocked.data);
    setRestrictions(restrictions.data);
  }
  async function run(fn: () => Promise<unknown>, success = "") {
    try {
      notice("");
      await fn();
      if (success) notice(success);
      await load();
    } catch (e: any) {
      notice(
        e.response?.data.message || "Connection failed. Please try again.",
      );
    }
  }
  useEffect(() => {
    if (!localStorage.sessionRevision) {
      location.replace("/login");
      return;
    }
    const socket = socketService.connect();
    const refresh = () =>
      load().catch((e) =>
        e.response?.status === 403
          ? location.replace("/security")
          : notice("Could not refresh. Check connection."),
      );
    refresh();
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    socket.on("notify", () => {
      if (!scheduled)
        scheduled = setTimeout(() => {
          scheduled = undefined;
          refresh();
        }, 300);
    });
    socket.on("expired", () => setTimeout(refresh, 1200));
    const timer = setInterval(refresh, 30000);
    const renew = () => {
      socket.disconnect().connect();
    };
    window.addEventListener("renew", renew);
    return () => {
      clearTimeout(scheduled);
      clearInterval(timer);
      window.removeEventListener("renew", renew);
      socketService.disconnect();
    };
  }, []);
  function chat(ids: string[], name?: string) {
    run(async () => {
      const x = await messagesApi.createConversation(
        ids,
        name ? "GROUP" : "DIRECT",
        name,
      );
      location.assign("/chat/" + x.data.id);
    });
  }
  function signout() {
    localStorage.removeItem("sessionRevision");

    localStorage.removeItem("user");
    location.replace("/login");
  }
  const av = me?.avatarCustomization;
  return (
    <main className="shell">
      <nav>
        <strong>
          <Boxes />
          Chatverse
        </strong>
        <button
          onClick={() =>
            authApi
              .logout()
              .then(signout)
              .catch(() => notice("Sign out failed. Please retry."))
          }
        >
          <LogOut size={16} /> Sign out
        </button>
      </nav>
      {error && (
        <p role="status" className="flash">
          {error}
        </p>
      )}
      {!me ? (
        <p>Opening your space…</p>
      ) : (
        <div className="grid2">
          <aside className="stack panel">
            <h1>{me.displayName}</h1>
            <small>@{me.username}</small>
            <div className="row">
              {["Chats", "Friends", "Inbox", "Profile", "Safety"].map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  className={tab === t ? "primary" : ""}
                  onClick={() => {
                    select(t);
                    notice("");
                  }}
                >
                  {t}
                  {t === "Inbox" && inbox.notifications.some((n) => !n.isRead)
                    ? " •"
                    : ""}
                  {t === "Friends" && requests.length
                    ? " · " + requests.length
                    : ""}
                </button>
              ))}
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                const q = String(new FormData(e.currentTarget).get("q"));
                run(async () => {
                  const r = await usersApi.search(q);
                  setResults(r.data);
                  if (!r.data.length) notice("No matching people");
                });
              }}
            >
              <input
                name="q"
                className="grow"
                required
                maxLength={50}
                aria-label="Find people"
                placeholder="Find people"
              />
              <button aria-label="Search">
                <Search size={18} />
              </button>
            </form>
            {profile && (
              <section className="panel stack">
                <div className="line">
                  <h3>{profile.displayName}</h3>
                  <button onClick={() => setProfile(undefined)}>Close</button>
                </div>
                <p>
                  @{profile.username} ·{" "}
                  {profile.isOnline
                    ? "Online"
                    : "Last seen " +
                      new Date(profile.lastSeen).toLocaleString()}
                </p>
                <p>{profile.bio || "No bio yet"}</p>
                <small>
                  {profile.isFriend
                    ? "Friends"
                    : profile.isPending
                      ? "Request pending"
                      : "Not connected"}
                </small>
              </section>
            )}
            {results.map((u) => (
              <div className="line" key={u.id}>
                <button
                  onClick={() =>
                    run(async () =>
                      setProfile((await usersApi.getProfile(u.id)).data),
                    )
                  }
                >
                  {u.displayName} <small>@{u.username}</small>
                </button>
                {friends.some((f) => f.id === u.id) ? (
                  <button onClick={() => chat([u.id])}>Chat</button>
                ) : (
                  <button
                    onClick={() =>
                      run(
                        () => friendsApi.sendRequest(u.id),
                        "Request processed",
                      )
                    }
                  >
                    Add friend
                  </button>
                )}
              </div>
            ))}
            {requests.map((r) => (
              <div className="line" key={r.id}>
                @{r.sender.username} wants to connect
                <div className="row">
                  <button
                    onClick={() =>
                      run(() => friendsApi.acceptRequest(r.id), "Friend added")
                    }
                  >
                    Accept
                  </button>
                  <button
                    onClick={() =>
                      run(() => friendsApi.rejectRequest(r.id), "Declined")
                    }
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </aside>
          <section className="panel stack">
            <h2>{tab}</h2>
            {inbox.invites.map((i) => (
              <div className="line" key={i.conversationId}>
                <div>
                  <h3>{i.conversation.name}</h3>
                  <p>
                    {i.status === "PAUSED"
                      ? "Paused after a block. Unblock before rejoining."
                      : "Group invitation · Joining gives access to shared history."}
                  </p>
                </div>
                <div className="row">
                  <button
                    onClick={() =>
                      run(
                        () =>
                          api.post(
                            "/messages/conversations/" +
                              i.conversationId +
                              "/accept",
                            {},
                          ),
                        "Group joined",
                      )
                    }
                  >
                    {i.status === "PAUSED" ? "Rejoin" : "Join group"}
                  </button>
                  <button
                    onClick={() =>
                      run(
                        () =>
                          api.post(
                            "/messages/conversations/" +
                              i.conversationId +
                              "/decline",
                            {},
                          ),
                        "Invitation dismissed",
                      )
                    }
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
            {tab === "Inbox" && (
              <>
                {inbox.notifications.length ? (
                  <button
                    onClick={() =>
                      run(
                        () => api.post("/messages/inbox/read", {}),
                        "Inbox marked as read",
                      )
                    }
                  >
                    Mark all read
                  </button>
                ) : (
                  <p>You're all caught up.</p>
                )}
                {inbox.notifications.map((n) => (
                  <article key={n.id} className="line">
                    <div>
                      <h3>
                        {!n.isRead ? "● " : ""}
                        {n.title}
                      </h3>
                      <p>{n.message}</p>
                    </div>
                    <time>{new Date(n.createdAt).toLocaleString()}</time>
                  </article>
                ))}
              </>
            )}
            {tab === "Chats" && (
              <>
                <PlayOptions friends={() => select("Friends")} />
                {!rooms.length && (
                  <p className="muted">
                    Find someone by username, then open Friends to start your
                    first conversation.
                  </p>
                )}
                {rooms.map((c) => (
                  <a
                    className="line"
                    key={c.id}
                    href={
                      "/chat/" +
                      c.id +
                      (c.rooOwnerId && c.rooMode === "chat"
                        ? "?enter=chat"
                        : "")
                    }
                  >
                    <MessageCircle />
                    <div className="grow">
                      <h3>
                        {c.matchGame && !c.rooOwnerId
                          ? c.matchGame === "GAMING_ARENA"
                            ? "Beacon Dash · "
                            : "Football · "
                          : ""}
                        {c.name ||
                          c.members.find((m: any) => m.userId !== me.id)?.user
                            .displayName}
                      </h3>
                      <p className="muted">
                        {c.endToEnd
                          ? "End-to-end encrypted"
                          : c.messages[0]?.content.slice(0, 80) ||
                            (c.rooOwnerId
                              ? "Continue with Roo"
                              : "Enter shared world")}
                      </p>
                    </div>
                    <small>
                      {c.members.find((m: any) => m.userId === me.id)
                        ?.unreadCount || ""}
                    </small>
                  </a>
                ))}
              </>
            )}
            {tab === "Friends" && (
              <>
                {!friends.length && <p>Search for a friend to get started.</p>}
                {friends.map((u) => (
                  <div className="line" key={u.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={picked.includes(u.id)}
                        onChange={(e) =>
                          setPicked(
                            e.target.checked
                              ? [...picked, u.id]
                              : picked.filter((x) => x !== u.id),
                          )
                        }
                      />{" "}
                      {u.displayName}{" "}
                      <small>
                        @{u.username} · {u.isOnline ? "Online" : "Offline"}
                      </small>
                    </label>
                    <div className="row">
                      <button onClick={() => chat([u.id])}>Chat</button>
                      <button
                        onClick={() =>
                          run(() => friendsApi.removeFriend(u.id), "Removed")
                        }
                      >
                        Remove
                      </button>
                      <button
                        onClick={() =>
                          run(() => friendsApi.blockUser(u.id), "Blocked")
                        }
                        title="Blocking pauses your access to shared groups"
                      >
                        Block
                      </button>
                    </div>
                  </div>
                ))}
                {friends.length > 0 && (
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      chat(
                        picked,
                        String(new FormData(e.currentTarget).get("name")),
                      );
                    }}
                  >
                    <input
                      required
                      name="name"
                      placeholder="Group name"
                      aria-label="Group name"
                    />
                    <button disabled={!picked.length}>
                      Invite to group ({picked.length})
                    </button>
                  </form>
                )}
              </>
            )}
            {tab === "Profile" && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.currentTarget);
                  run(async () => {
                    await usersApi.updateProfile({
                      displayName: d.get("displayName"),
                      bio: d.get("bio"),
                      allowMessages: d.has("messages"),
                      allowInvites: d.has("invites"),
                      allowRequests: d.has("requests"),
                    });
                    await api.put("/users/me/avatar", Object.fromEntries(d));
                  }, "Saved");
                }}
              >
                <label>
                  Display name{" "}
                  <input
                    name="displayName"
                    defaultValue={me.displayName}
                    required
                    maxLength={40}
                  />
                </label>
                <label>
                  Bio <input name="bio" defaultValue={me.bio} maxLength={200} />
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="requests"
                    defaultChecked={me.allowRequests}
                  />{" "}
                  Allow friend requests
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="messages"
                    defaultChecked={me.allowMessages}
                  />{" "}
                  Allow messages and shared worlds
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="invites"
                    defaultChecked={me.allowInvites}
                  />{" "}
                  Allow group invitations from friends
                </label>
                <a href="/security">Security, sessions &amp; accessibility →</a>
                <a href="/account#verify">
                  {me.isVerified ? "Email verified" : "Verify email"}
                </a>
                <h3>Voxel avatar</h3>
                <div className="row">
                  {["skinTone", "hairColor", "clothingColor"].map((k, i) => (
                    <label key={k}>
                      {["Skin", "Hair", "Shirt"][i]}{" "}
                      <input type="color" name={k} defaultValue={av?.[k]} />
                    </label>
                  ))}
                  <label>
                    Hair{" "}
                    <select name="hairStyle" defaultValue={av?.hairStyle}>
                      <option>short</option>
                      <option>long</option>
                      <option>cap</option>
                    </select>
                  </label>
                </div>
                <button type="submit">Save profile</button>
              </form>
            )}
            {tab === "Safety" && (
              <>
                <h3>Blocked accounts</h3>
                {!blocked.length && <p>None</p>}
                {blocked.map((b) => (
                  <button
                    key={b.id}
                    onClick={() =>
                      run(
                        () => api.delete("/friends/unblock/" + b.blockedUserId),
                        "Unblocked",
                      )
                    }
                  >
                    Unblock @{b.blockedUser.username}
                  </button>
                ))}
                <h3>Warnings and restrictions</h3>
                {!restrictions.length && <p>None</p>}
                {restrictions.map((r) => (
                  <form
                    className="row"
                    key={r.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const reason = new FormData(e.currentTarget).get(
                        "reason",
                      );
                      run(
                        () =>
                          api.post("/moderation/appeals", {
                            restrictionId: r.id,
                            reason,
                          }),
                        "Appeal submitted",
                      );
                    }}
                  >
                    {r.restrictionType} · {r.reason}
                    <input name="reason" required aria-label="Appeal reason" />
                    <button>Appeal</button>
                  </form>
                ))}
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = Object.fromEntries(new FormData(e.currentTarget));
                    run(async () => {
                      await api.post("/auth/change-password", d);
                      signout();
                    });
                  }}
                >
                  <h3>Change password</h3>
                  <input
                    name="currentPassword"
                    type="password"
                    required
                    aria-label="Current password"
                    placeholder="Current password"
                  />
                  <input
                    required
                    minLength={10}
                    type="password"
                    name="newPassword"
                    placeholder="New password"
                    aria-label="New password"
                  />
                  <button>Change and sign out</button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
