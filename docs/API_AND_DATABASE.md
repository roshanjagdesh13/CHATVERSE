# Upgrade API and data reference

The local web origin is http://127.0.0.1:3300. The API base is http://127.0.0.1:3301/api. The Socket.IO endpoint is at the API host, using WebSocket transport. Browser requests use credentials, a matching Origin and X-Chatverse set to 1. Access and rotating refresh cookies are HttpOnly. The client coordinates renewal between tabs. Production requires secure transport. Native integration tests use the existing bearer flow. Never put tokens in URLs.

## End-to-end text

Migration 0007 adds public key and recipient metadata to accounts, consent to membership, and endToEnd flags to conversations and individual messages. GET /api/messages/identity returns the caller’s public key. POST registers a public key once. POST /api/messages/conversations/:id/encryption takes a boolean enable. It switches the room permanently when every active member agrees. Open invitations must be resolved first. Encrypted sends require clientId and a signed OpenPGP payload for every current recipient. The service checks the recipient set, clients check signatures. The server rejects search strings for encrypted rooms. The current browser filters downloaded history locally for all rooms. See [encryption](ENCRYPTION.md).

## Protection and search

Migration 0006 adds users.adultReviewedUntil, messages.sealed and a VaultCheck key check. Protected content stores a base64 encoding of a 12-byte nonce, 16-byte authentication tag and AES-256-GCM ciphertext. Authentication binds the record ID, room and author. Existing unsealed messages remain readable during migration. The service decrypts authorized history, previews, edits, exports and Roo context. Explicit safety excerpts and metadata remain server-readable.

For server-readable conversations using the API directly, when a message key is present a search examines up to 500 records per request without writing a plaintext index. Supply the X-Search-Before response value as the next before parameter, even if the body is empty. Stop when the header is absent. The ordinary timeline continues to use the oldest returned message ID.

Public mode adds access and support to GET /api/auth/sessions. States are email, review and active. Account and appeal routes remain available during review. Private GET /internal/metrics requires the monitoring token. See [deployment](DEPLOYMENT.md).

## HTTP additions

| Method and route | Inputs | Result |
|---|---|---|
| POST /auth/register | email, username, displayName, password and boolean adult set to true | Account and session. Reserved names rejected. No date of birth requested. |
| POST /auth/login | email, password, code if enrolled, boolean adult when prompted for an older account | Session and account, or rejection of missing, stale or reused factors. |
| GET /auth/sessions | Authenticated session | Browser label, family, current flag, start and rotation times, factor flags. No access token or internal session ID in this result. |
| POST /auth/security | action revoke and family | Ends another session owned by the caller. |
| POST /auth/security | action begin with password, then confirm with password and code | Returns a seed once per setup and a one-use recovery value upon confirmation. Do not log either response. |
| POST /auth/security | action disable with password and current factor | Removes factor and ends other sessions. |
| POST /auth/security | action export, password, optional after message ID | Profile, up to 500 authored messages and more flag. For the next page pass the last returned ID. |
| POST /auth/security | action close, password, confirmation DELETE, code when enrolled | Closes the account and invalidates sessions. See deletion limits in the policy draft. |
| POST /messages/roo | action start, optional mode chat/play/practice, level beginner/intermediate/advanced, game FOOTBALL_STADIUM/GAMING_ARENA | Creates or reopens the caller's private thread. Returns id, muted and level. Default mode chat. |
| POST /messages/roo | action level with level and id, or mute/unmute/end/delete with id | Owner-only changes. End retains messages. Delete removes the thread and associated world. |
| GET or POST /messages/conversations/:id/messages | History query or text content plus unique clientId | Same path for human and system conversations. A write returns the user's message. The server publishes each committed message including a permitted reply. Reload history after a lost connection. |
| POST /moderation/reports | reportedUserId, reportedContentType, reason, optional description, reportedContentId and excerpt | Only active participants can submit a message from that sender. Supplied excerpt must exactly match current text. It is stored separately from the statement inside the report. |
| POST /moderation/review | command queue, or command report/appeal with id, decision and notes | Requires an enrolled allowlisted reviewer. Queue includes aggregate status counts, prioritizes child safety and returns at most 50 priority plus 50 general reports and 50 appeals. Severe actions first return pending. Review of the system account cannot sanction all users. |
| GET /moderation/restrictions/me and POST /moderation/appeals | Authenticated user, then restrictionId and reason | Own active restrictions and appeal submission. |
| GET /health | None | Database liveness without content or credentials. |

Errors include 400 for invalid payloads, 401 for missing or expired credentials, 403 for forbidden resources or rule violations and 429 for rate limiting. Roo limits new thread starts and message attempts separately to 16 per 30 seconds per account on this instance. The normal IP and per-socket limits remain in effect.

## Socket contracts

- **conversation:join** takes conversationId and world as a boolean. A same-room toggle updates 3D membership independently of voice. Optional startGame selects the configured game for explicit play. It does not add a new participant to a human room.
- **match:find** takes game on an authenticated dashboard socket. The server checks eligible reciprocal friends, blocks, adult status, communication preferences and restrictions. It serializes matching, rechecks active tickets and emits match:ready with a room ID to the two sockets. A cancelled or stale ticket cannot redirect a new tab. **match:cancel**, disconnect and entering another room remove the ticket. Expiry is checked against 45 seconds with cleanup on the three-second maintenance tick.
- **command** takes ordinary command text. **scene** takes a catalog identifier or AUTO. **state** includes players, world, ball, score, remaining time information, practice waiting state and optional beacon coordinates. Roo submits ordinary commands to the same server arena. The client never writes scores.
- **scene:summary** returns one room snapshot with scene, participant count and applicable score, without subscribing to positions. **cue** supports Please type, One moment, Please repeat and Ready in human rooms. Neither is a persisted message. Voice signaling is disabled in a Roo room.

## Persistence and recovery

SQLite migrations are ordered. 0001 sets up accounts, messaging, worlds and safety tables. 0002 adds consent fields and 0003 verification expiry. 0004 adds session families, encrypted factor state and review audit triggers. 0005 adds explicit adult declaration time and Roo room settings. It does not backfill declarations, create a system user eagerly or change human conversations. The system identity is lazily inserted at first authorized start. World checkpoint version 1 accepts optional remaining time for a paused solo room. Pending human searches and cues are ephemeral.

Use npm run setup in a separate checkout. Always check the effective DATABASE_URL first. Prisma resolves file:./dev.db relative to packages/backend/prisma. The launcher starts the backend in packages/backend. A fresh setup creates a local key in packages/backend/.env if absent. Supply an independent CHATVERSE_MFA_KEY before enabling MFA when providing a custom environment. The live key and database are excluded from packaging. To inspect expired credentials without writes run node scripts/retention.mjs packages/backend/prisma/dev.db. The optional --apply flag performs the limited cleanup in one transaction. Test restore in an isolated directory, never over a live database.
