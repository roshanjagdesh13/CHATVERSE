# Automated verification record

For the current candidate run the commands in [the README](../README.md) and inspect [CI](https://github.com/roshanjagdesh13/CHATVERSE/actions). The encryption suite uses three disposable accounts, checks network payloads, restarts the server, restores a protected key in a fresh browser context, modifies a received packet and checks recipient changes after a participant leaves. The encrypted browser workflow passed on Windows with isolated test accounts, including a three-member room and stale-roster rejection. An early run exceeded the local SQLite transaction timeout while several browser logins and load tests competed for memory. The API now queues SQLite transactions and the browser checks run separately. The following records describe the earlier storage-encryption release.

## Hardening checkpoint

- The production frontend and compiled API passed. All 25 Node tests passed with load fixtures enabled. The npm advisory audit returned zero known vulnerabilities at check time. Scene intent matched 16 of 16 benchmark cases.
- The new public-profile test exercises default-deny HTTP and WebSocket access, verification, expiration, revocation, audit records, private metrics and a 504-message encrypted search with an empty first batch. Migration preserves the original update timestamp and is repeatable. Damaged records, incorrect keys, corrupted recovery files and target conflicts are rejected.
- Twelve sockets sharing one account and 48 reads of 50 protected messages measured 217.7 ms p95 on one local run and 319.1 ms during a repeat. The separate history fixture measured 53.8 ms median and 74.4 ms p95 across 50 reads at concurrency ten. These are different workloads. Neither estimates public capacity.
- Chrome passed three-context messaging, reporting, reviewer MFA, synthetic voice, all 15 scenes, Roo desktop and mobile layouts, practice, deletion and friend matching. Test accounts used temporary databases. Browser runs preceded the final backend validation adjustments, which passed the Node suite.
- Chrome and Edge each passed five direct signed-out views at 320 and 1280 CSS pixels with reduced motion, keyboard tab order on login, horizontal overflow and axe checks. This covers direct verification links from other pages. The initial test changed only the fragment on the recovery page and incorrectly expected an HTTP response. It was corrected to load the verification link from another page.
- The Windows launch passed database integrity, content comparison and guest-access checks. No production mail, public relay, external monitoring, remote CI, real device fleet or Docker execution was available here.

## Earlier baseline

Windows local execution on 18 December 2026. Selected lines below are taken from the terminal logs. Raw diagnostic logs, credentials, databases and user content are excluded from the source bundle. See [release assessment](UPGRADE_RELEASE.md) for failure history, methodology and limitations.

## Node test runner with CHATVERSE_LOAD=1

~~~text
✔ scene intent and pinning (29.6084ms)
✔ bounds, goals, commands and time (5.4459ms)
✔ durable room state restores positions without reviving disconnected players (1.1585ms)
✔ world fixtures, seating, lights, car ownership and bounds (1.0455ms)
✔ ten distinct unobstructed spawns and scene changes across catalog (5.2495ms)
✔ automatic seat routes avoid obstacles in every furnished scene (15.9631ms)
✔ driver disconnect releases shared vehicle (0.4331ms)
✔ localized requests, topic conflicts and quoted plans (25.5506ms)
✔ relay configuration fails closed and issues ephemeral credentials (8.7017ms)
✔ recovery messages use short-lived digests, require TLS and invalidate failed deliveries (58.2509ms)
✔ retention previews counts and removes only expired authentication data (848.8599ms)
✔ Roo speaks from limited history, switches language and never relays input (9.0287ms)
✔ Difficulty changes real reaction, pursuit and scoring by shared physics (8.5011ms)
ℹ First shot delays (ms) 800,350,150 | Beacon Dash times (ms) 26400,8200,6100
✔ Practice waits, follows seat routing and poses, and CPU cannot bypass kick range (5.1691ms)
✔ Local game loop benchmark with 100 active computer opponents (53.1683ms)
ℹ 20,000 world steps in 47.2 ms, excluding network, storage and rendering
✔ Practice clock and solo checkpoints do not run while waiting or away (1.3825ms)
✔ Roo: lifecycle, consent, room isolation, opt-in matches, account closure, abuse and reporting (14181.004ms)
ℹ First local reply committed in 71.3 ms
ℹ Final tab transport loss unloaded both solo avatars and allowed rejoin
ℹ Migrated account required one explicit declaration and regained Roo access
✔ All HTTP routes handle guest requests without issuing sessions or disclosing records (5667.489ms)
ℹ 54 controller routes checked plus health
✔ age gate, session control, encrypted TOTP, one-use recovery and review quorum (13805.5598ms)
Snapshot counts { received: 0, active: 18 }
✔ private conversation through two real clients, third-party denial and session rotation (23077.7548ms)
ℹ SEARCH messages USING INDEX messages_conversationId_createdAt_id_idx (conversationId=?)
ℹ 1000 history items across 10 pages without duplicates
ℹ 50 authenticated reads at concurrency 10, median 49.6 ms, p95 68.0 ms
ℹ Fresh production-mode process restored a live backup, pinned house and group history without stale presence
ℹ tests 20
ℹ suites 0
ℹ pass 20
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 64249.9565
~~~

## Chrome regression with safety captures

~~~text
home axe []
registration axe []
Refresh round 1 requests 1
Refresh round 2 requests 2
Refresh round 3 requests 3
security axe []
Coordinated renewal verified
desktop axe []
mobile axe []
Idle instanced draw calls over 2.5 seconds 5
Voice track survived both mode transitions and live cue
Bidirectional WebRTC synthetic audio passed
Edit, reaction and stale speech checks passed
All 15 scene meshes, lamp and door synchronized
inbox axe []
Group invite and inbox verified
Three-peer synthetic voice, group exit and live roster verified
Text-first mode persisted without a canvas
report axe []
Categorized report submitted
One-time migrated account declaration verified
staff axe []
Staff factor enrollment, queue and review verified
PASS: three browser contexts, registration, friends, chat, scene and rejoin
~~~

## Portfolio captures before consolidation and Roo regression

~~~text
Captured Welcome
Captured Group_Invitation
Captured Main_Dashboard
Captured Avatar_and_Privacy
Captured Session_Security
Captured Direct_Messages
Captured Garden_Greeting
Captured Live_Voice
Captured Voice_In_Text_Mode
Captured Chat_to_Football
Captured First_Goal
Captured Group_Management
Captured City_Drive
Captured Cruise_Ship
Captured Arcade_Close_Up
Captured Find_a_Seat
Captured Three_Friends_at_the_Beach
Captured Mobile_Dashboard
Captured Mobile_Shared_Garden
Captured Tablet_Beach
Dashboard axe []
Captured Opponent_Search
Roo text axe []
Captured Roo_Conversation
Roo mobile axe []
Captured Mobile_Roo
Roo pitch axe []
Captured Roo_Practice
Captured Roo_Beacon_Dash
Captured Roo_At_Home
Captured Friends_Match
PASS: Roo desktop and mobile, consent, text, mute, practice, challenge, deletion and two-friend matchmaking
Local capture complete all
~~~

The browser renewal test intentionally invalidates credentials before exercising recovery. Negative HTTP and mail test cases also produce expected errors. No external mail is sent. A successful sample does not certify accessibility, real-world performance, hardware compatibility or clinical or legal safety.
