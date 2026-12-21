# Earlier ChatVerse portfolio release

This is a historical baseline. See [the current release candidate](../README.md) and [privacy model](ENCRYPTION.md).

18 December 2026 · Windows · Node 24.19.0 · Chrome

**Ready for local evaluation.** Use [the Windows launcher](../START_CHATVERSE.ps1) or [manual setup](../README.md). The upgrade runs at http://127.0.0.1:3300 with a loopback API on 3301. The parent CHATVERSE directory is the single project. Migration 0006 adds message protection and expiring eligibility. Local signing keys persist across launcher restarts. See [current verification](VERIFICATION.md) and [operator instructions](DEPLOYMENT.md). Earlier performance and test figures below describe the prior baseline.

## Cleanup and fixes

- Replaced a redundant in-memory presence map with the existing SQLite presence record. Removed the unused online-friends helper, token arguments, unused event parameters and unused injected property. A missing status record now returns a controlled error. Session renewal fetches just six session fields and avoids loading the entire user record.
- Bound the web workspace commands to loopback, aligned the Windows launcher with Node 24 and restored initialization when the local environment file is missing. Added Roo and relay settings to the example environment.
- Regenerated the three workspace builds. Removed historical briefs, duplicate reports, stale screenshots, old logs and build outputs from the upgrade tree. Removed the obsolete recovery directories during consolidation. The gallery stores 19 original desktop and mobile PNGs. The numbered social selections and portfolio cover use hard links to the corresponding originals.
- Added a test covering guest behavior across 54 controller routes and the database health endpoint. The initial Prisma generation needed access to the Windows cache. A TypeScript check caught a mistaken session field name during query optimization. Both were corrected before the final successful build and tests.

- Fixed a group exit race where the membership event and the HTTP response could both navigate to the dashboard. The same guard covers ending or deleting a Roo chat and blocking a participant.

## Verification

The migrated sign-in prompt was exercised in Chrome with a test account. The production build and 20 tests passed with no skips. The final Chrome regression covered three contexts, token renewal, chat and reactions, group membership, 15 scenes, text-first mode, two-way and three-way synthetic audio, a live cue, reporting and staff review. The showcase exercised Roo on desktop and mobile, matchmaking, vehicle and seating controls and a tablet layout. The separate automation suite covers Urdu prompts, timers, difficulty, permissions and recovery. Twelve sampled axe scans found no violations. The dependency audit reported zero known vulnerabilities. The Windows launcher started and restarted the upgrade. Chrome rendered the live landing, registration and login screens. Guest account and socket access were denied.

The load-enabled tests read 1,000 items across ten pages from a 10,000-message fixture without duplicates. Fifty authenticated reads at concurrency ten measured 49.6 ms median and 68.0 ms p95. The text-only participant received zero state packets while an active participant received 18. A local Roo exchange took 71.3 ms. A simulated 20,000 world steps took 47.2 ms excluding network, rendering and storage. Software-rendered browser sessions sometimes took multiple seconds per request. These samples do not predict deployed capacity. [Recorded checks](VERIFICATION.md)

## Presentation

The 19-image gallery is a selection from 27 new browser captures with fictional accounts. The eight numbered social images open with the product identity, introduce the dashboard and a three-person world, then show local Roo conversation, both games, voice and phone controls. The original 1920 × 1080 welcome frame keeps its headline and island clear at thumbnail size. The published images match the browser files byte for byte. The offline viewer passed decoding, search, category, keyboard and narrow viewport checks.

## Release boundary

The build uses server-readable text, a bounded English, Spanish and Urdu dialogue engine, friends-only matchmaking, self-declared adult eligibility, one API process and SQLite. No general AI provider or paid API is used. No real-device, live microphone, WAN relay, production mail, external audit, hosted CI or legal acceptance is claimed. Guest coverage does not establish every authorized request permutation. See [requirements and limits](../REQUIREMENTS_MATRIX.md), [security](SECURITY_ASSESSMENT.md) and [legal review](JURISDICTIONS.md) before considering wider use.
