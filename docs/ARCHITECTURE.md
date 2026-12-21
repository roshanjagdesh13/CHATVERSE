# Upgrade architecture

[API contracts and storage](API_AND_DATABASE.md) · [Roo](ROO.md) · [Trust boundaries](SECURITY_ASSESSMENT.md)

The upgrade adds three independent types of participation. Authenticated conversation membership controls text and history. The room socket can independently subscribe to 3D state and a human-only audio channel. No simulated socket or microphone is created for Roo. A private room’s server-owned metadata authorizes its CPU player. All human sessions remain outside that scope.

1. The dashboard posts a choice to the guarded messages controller or uses an ephemeral socket ticket for human matchmaking. A unique owner key identifies the private thread. A different unique direct key separates matched friends from their normal direct conversation.
2. MessagesService validates membership, contact and restriction state. The Roo branch uses an in-process decision function, transactional persistence and ordinary message events. There is no global transcript cache. Muting, ending and deletion have distinct semantics.
3. The game gateway joins the human first. Only a private Roo room may add the computer player. A bounded decision function produces commands at a lower frequency than the physics step. Arena owns all state changes. Practice can pause. Server checkpoint restoration precedes re-entry.
4. WebGL rendering uses instanced geometry, idle throttling, lower pixel density and disabled shadows in light mode. A sustained sequence of slow active frames can also downgrade a mounted canvas. No rendering quality decision changes the server's movement limits or score.
5. Reviewers use a separate access check on a signed-in account with an enabled authenticator. The system participant cannot be suspended via an ordinary report. Decisions on people require an independent second review for severe actions. Reporting saves the statement and only the explicitly selected excerpt.

The single process owns queue tickets, throttles, game rooms, event listeners and socket routing. Persistent sessions, conversations, factors and safety records live in SQLite. A multi-node rollout needs coordinated match claims and room ownership, shared limits, independently secured logs, safe migrations and recovery tests.



## Runtime architecture

The Next.js App Router serves authentication, dashboard and conversation pages. The conversation route lazy-loads Three.js. Each static landscape uses a single instanced mesh. A separate render loop interpolates server positions. Per-avatar geometry shares materials. Canvas, observers and audio tracks are disposed on exit.

NestJS exposes REST under /api and Socket.IO over WebSocket. Passport and the gateway both check a signed access token against a database session. The refresh token has a separate signature, random session ID and stored SHA-256 digest. Browsers send HttpOnly cookies. Pending requests share one refresh within the tab. Web Locks and a nonsecret revision coordinate renewals across tabs. Private room membership, participant blocks and account restrictions gate entry. REST mutations notify sockets via a process-local event emitter. Message insertion, unread increments and conversation ordering use a single SQLite transaction.

Prisma stores accounts, sessions, friendships, conversations, messages, reactions, restrictions, reports, appeals and world records. A unique sorted pair identifies direct threads. Membership in a live world uses the conversation ID. WorldInstance.state holds versioned checkpoints with scene pin, positions, teams, goals, score, ball, clock, light, door and car location. Dirty rooms save every three seconds, on scene changes, at empty-room teardown and at orderly shutdown. Per-room writes serialize. Presence, driver and seat reservations and audio connections require fresh joins. An abrupt crash can lose unsaved changes. The shared fixture catalog supplies both drawn furniture and collision geometry. Breadth-first search on a half-unit grid selects a reachable free seat. SQLite provides one source for presence. Room simulations, rate windows and search tickets remain in memory. A second replica would split state.

The server ticks arenas at 20 Hz and runs four ball substeps per active tick. Control packets express intent. No client can directly submit a score or authoritative position. Motion stops after a bounded interval. The simulation broadcasts changed snapshots. Voice uses an opt-in WebRTC mesh with room-scoped offer and answer signaling and at most six sockets. The microphone meter processes samples locally. Direct connections are the default. Optional TLS TURN credentials force relay-only ICE. No live relay is provisioned.

For a multi-node deployment first separate durable storage from room ownership, assign one simulation owner per room, move rate counters and presence into shared storage, add cross-node revocation and validate recovery under partition. No such topology was tested.

Invitation acceptance, group exits and blocking publish membership changes after commit. Removed sockets leave the chat, world and audio channel. The roster is fetched again by remaining clients. The dashboard batches notification refreshes over 300 ms and suppresses stale results. Group owners who leave transfer ownership to the longest-standing active member. The single API process clears stale online flags at startup. Restoring a backup can restore old credentials and sessions. Rotate signing keys and follow the recovery procedure.
