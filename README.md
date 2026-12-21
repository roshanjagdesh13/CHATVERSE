# ChatVerse

**Private conversations, shared 3D worlds and a computer opponent for when friends are offline.**

ChatVerse is a full-stack communication app for adults. Start with text, join a shared scene when you want to play and return to chat without having to end a voice call. A text-first setting keeps the canvas off quieter devices. The project runs locally with no paid service, model key or pre-existing account.

[Quick start](#quick-start) · [Encryption](docs/ENCRYPTION.md) · [Verification](#verification) · [Operations](docs/DEPLOYMENT.md) · [Release limits](REQUIREMENTS_MATRIX.md)

![Two participants exploring a beach in ChatVerse](PROJECT_SCREENSHOTS/APPLICATION/ChatVerse_Three_Friends_at_the_Beach.png)

## What to try

- **Talk and play.** Create a direct chat or a group with individual invitations. Search, edit, react, mark messages read and see typing and presence. Turn on end-to-end encryption together in a human chat. Use voice separately with consenting peers.
- **Meet Roo.** Choose **Chat with Roo**. Ask for football tips, answer “yes”, try “hola”, “پہیلی” or a puzzle hint. Roo is a bounded local computer player with English, Spanish and Urdu responses. Practice football or race for beacons at three difficulties. Mute, resume, end or delete a Roo conversation. Roo never joins private human rooms.
- **Explore 15 scenes.** Use WASD, arrows or touch controls. Try `/find seat`, `/dance` and `/kick right`. Matchmaking pairs eligible friends who opt in to the same game. Use the scene selector to override automatic suggestions.
- **Control access.** Set contact preferences, enable an authenticator, inspect sessions, revoke access, export authored messages and report or block a participant. Review tools require allowlisted staff accounts with MFA.

| Roo practice | Driving in the city |
| --- | --- |
| ![Roo practice](PROJECT_SCREENSHOTS/APPLICATION/ChatVerse_Roo_Practice.png) | ![City drive](PROJECT_SCREENSHOTS/APPLICATION/ChatVerse_City_Drive.png) |

The screenshots show disposable accounts from an earlier local capture. Labels may differ from the current release. See [the full gallery](PROJECT_SCREENSHOTS/index.html) after cloning.

## Quick start

Install Git, Node.js 24 LTS with npm and a modern browser. Use a directory where you can write files. Initial dependency installation needs internet access. Free TCP ports 3300 and 3301. The services bind to 127.0.0.1. Use the same numeric hostname throughout.

### Windows PowerShell

```powershell
git clone https://github.com/roshanjagdesh13/CHATVERSE.git
Set-Location CHATVERSE
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\START_CHATVERSE.ps1
```

You can also double-click **START_CHATVERSE.cmd**. Use `-NoBrowser` for a terminal launch or `-Rebuild` after updating sources. On an existing checkout with changed dependencies run `npm.cmd run bootstrap` after stopping the application.

### Linux and macOS

```sh
git clone https://github.com/roshanjagdesh13/CHATVERSE.git
cd CHATVERSE
sh start.sh
```

### All platforms

From a clean clone, `npm run bootstrap` installs locked packages, initializes configuration and SQLite, deploys migrations, builds all workspaces, generates local keys and starts the application. Use `npm run bootstrap -- --prepare-only` for the same steps without starting the servers. Then `npm start` starts the built services. Use `npm.cmd` in PowerShell if script execution is restricted. Stop with Ctrl+C.

1. Open [ChatVerse](http://127.0.0.1:3300) and create your own account. A fresh checkout contains no accounts or messages. The [readiness check](http://127.0.0.1:3301/api/health) should return an ok status.
2. Open another browser profile and register a second account. Search for the other username, send a friend request and accept it. Open Friends → Chat. For group chat each invitee must accept.
3. Try “Let's play football”, then switch scenes or leave the world. To start alone choose Roo on the dashboard.

## Architecture

```mermaid
flowchart LR
  A[Next.js and React] -->|REST| B[NestJS API]
  A <-->|Socket.IO| C[Room gateway]
  A <-->|WebRTC audio| D[Other browser]
  A --> E[Three.js and local OpenPGP.js]
  C --> F[Game loop and room state]
  B --> G[Prisma]
  F --> G
  G --> H[(SQLite)]
  B --> I[Roo dialogue in Roo rooms]
```

| Location | Responsibility |
| --- | --- |
| [Frontend](packages/frontend/src) | Next.js App Router, React, TypeScript, Tailwind, Three.js, Socket.IO client, WebRTC and client key management |
| [Backend](packages/backend/src/modules) | NestJS controllers, session guards, room gateway, moderation, [Roo](packages/backend/src/modules/roo) and [game simulation](packages/backend/src/modules/game) |
| [Shared](packages/shared/src) | World fixtures, types, scene intent and input rules |
| [Database](packages/backend/prisma) | Prisma schema and ordered SQLite migrations for people, sessions, memberships, messages, world checkpoints and review records |
| [Scripts](scripts) and [tests](tests) | Setup, operations, benchmarks, isolated API tests and Playwright browser flows |
| [Docs](docs) | [API](docs/API_AND_DATABASE.md), [architecture](docs/ARCHITECTURE.md), [Roo](docs/ROO.md), deployment and safety review |

One API process owns active rooms and the matchmaking queue. The server simulates movement and scoring, persists room checkpoints and broadcasts changes. Socket.IO carries events and WebRTC signaling. Peer audio uses a separate media path. A network volume shared between multiple SQLite writers is unsupported.

## Privacy

Standard chat and Roo are server-readable. The launcher enables authenticated message storage encryption. **End-to-end chat is opt-in** for direct and group conversations. All participants must agree, save their protected key and compare the safety number out of band. Earlier messages retain their original protection. Search runs in the browser. Message metadata, scene suggestions and interactions remain visible to the service. [Read the recovery instructions and threat model before enabling encryption](docs/ENCRYPTION.md).

Protect `packages/backend/.env`, `packages/backend/prisma/dev.db`, device storage and any saved .cvkey files. Never commit these. Production requires separate key custody, independent review and external infrastructure. Avoid confidential data in this evaluation build.

## Configuration

Local setup generates secrets. You do not need to copy the examples for quick start. Shell variables take precedence in the API. The local launcher pins addresses and uses its own signing and storage keys. Examples are in [backend](packages/backend/.env.example) and [frontend](packages/frontend/.env.example).

| Variables | Purpose |
| --- | --- |
| DATABASE_URL | SQLite file URL. Default `file:./dev.db` relative to the Prisma schema. Use an absolute forward-slash path for a mounted database. |
| HOST, PORT, CORS_ORIGIN | API listener and exact browser origin |
| NEXT_PUBLIC_API_URL, NEXT_PUBLIC_WS_URL | Browser endpoints embedded at build time. Never use for secrets. |
| CHATVERSE_MFA_KEY, CHATVERSE_MESSAGE_KEY | Independent 32-byte hex keys for authenticator seeds and server storage |
| JWT_SECRET, JWT_REFRESH_SECRET | Independent production session signing secrets |
| CHATVERSE_ROO_CHAT | Set to off to pause local dialogue |
| MAIL_ENABLED, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM | Optional TLS mail delivery. Local recovery by email is unavailable until configured. |
| TURN_URL, TURN_SECRET | Optional TLS TURN credentials for relay-only calls. Direct local audio can reveal network information. |
| CHATVERSE_PUBLIC, CHATVERSE_DOMAIN, CHATVERSE_REVIEWERS, CHATVERSE_SUPPORT, CHATVERSE_METRICS_TOKEN | Public profile, HTTPS gateway, staff IDs, help address and private monitoring |

## Development and production build

```sh
npm ci --ignore-scripts
npm run setup
npm run build
npm start
```

Setup creates the database and runs `prisma migrate deploy`. Run `npm run setup` on a stopped installation after schema changes. Review migrations first on populated data. Use `npm run dev` after setup for the development servers. Do not mix development and production builds in one working tree. Keep test and deployment environments separate.

## Verification

Stop localhost services first. Use Node 24 and installed Google Chrome. The browser suites use temporary accounts, isolated databases and synthetic audio. Run the commands sequentially from a prepared checkout.

```sh
npm run lint
npm run typecheck
npm audit --audit-level=high
npm test
node scripts/benchmark.mjs
npm run test:launch
npm run test:encrypted
npm run test:browser
npm run test:roo
```

Set CHATVERSE_LOAD=1 to include the larger history fixture. With localhost running use `node tests/entrypoints.mjs chrome` for signed-out keyboard, layout and accessibility checks. [GitHub Actions](.github/workflows/ci.yml) defines additional OS, browser and container checks. See [verification evidence](docs/VERIFICATION.md). Browser automation creates temporary screenshots under tmp. Avoid committing them.

## Deployment

The Compose profile targets a dedicated host with a configured domain and secrets. Follow [the deployment guide](docs/DEPLOYMENT.md) before running `docker compose config --quiet` and `docker compose up --build -d`. Only Caddy publishes ports. A private network connects the web and API containers. Use `docker compose exec api npm run preflight -- --live` in staging. Check mail delivery, relay-only audio, protected metrics, recovery and reviewer access. Do not expose the local launcher.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Port occupied or Prisma DLL locked | Stop the previous launcher and any local test servers before rebuilding. Leave unrelated services alone. |
| Login loops | Use 127.0.0.1 consistently, allow first-party cookies and rebuild after changing browser endpoints. |
| Key error | Restore the matching local environment or protected device key. Generating replacements will not decrypt older data. |
| Slow graphics or audio failure | Use text-first mode or lightweight graphics. Check microphone access, WebGL support and network relay configuration. |
| Setup on a new machine | Check Node 24, npm, internet access, writable storage and available disk space. Do not copy another user's database. |

## Roadmap and ownership

Release candidate for engineering evaluation. Priorities include independent cryptographic review, device revocation, deeper accessibility and physical-device testing, staging load trials and reviewed policy and retention controls. [Known limits](REQUIREMENTS_MATRIX.md) · [Security reporting](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Maintained by [Roshan Jagdesh](https://github.com/roshanjagdesh13). Proprietary. All rights reserved. No new license is granted. Third-party libraries retain their own terms. See [dependency attributions](docs/DEPENDENCIES.md).
