# Upgrade deployment addendum

Keep this checkout isolated. The Windows launcher binds the web app and API at 127.0.0.1 on 3300 and 3301. Do not point DATABASE_URL at another installation. Use -Rebuild after updating sources. The source package deliberately excludes the application database, runtime secrets, build output and screenshots. [Review the new storage fields](API_AND_DATABASE.md) and [security requirements](SECURITY_ASSESSMENT.md) before deploying.

Fresh setup generates CHATVERSE_MFA_KEY when the backend environment file is absent. Existing environments require an independent random 64-hex value. Protect it separately. CHATVERSE_REVIEWERS is empty by default. Configure only verified, individually controlled staff account IDs. CHATVERSE_ROO_CHAT=off pauses the built-in dialogue without changing play or messaging between people. No cloud AI credentials are needed.

Preview expired authentication data with `node scripts/retention.mjs packages/backend/prisma/dev.db`. Use the optional --apply flag only after confirming the target and legal retention obligations. The utility leaves history and safety evidence alone.

# Local deployment and maintenance

Use the [installation instructions](../README.md) on an isolated host. Node 24 was used on Windows. The lockfile is the dependency baseline. Setup defaults to packages/backend/prisma/dev.db. DATABASE_URL can override this with an absolute file URL using forward slashes, for example file:/srv/chatverse/local.db. Create the parent directory first. Do not point this initial migration at pre-existing tables without reconciling their history.

## Runtime settings

The API reads packages/backend/.env. Shell variables take priority. A development restart invalidates previous tokens. In production set NODE_ENV to production and inject independent random JWT_SECRET and JWT_REFRESH_SECRET values of at least 32 characters from a secret manager. Generate each from 48 random bytes. Set CORS_ORIGIN to the exact frontend origin and use HOST and PORT for the API listener. Keep the listener isolated behind an HTTPS reverse proxy supporting WebSocket upgrades. Configure Next's NEXT_PUBLIC_API_URL including /api and NEXT_PUBLIC_WS_URL before building. Public variables are visible to browsers. Never put credentials there.

SMTP is disabled by default. Set MAIL_ENABLED=true only after configuring SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM in the backend. The client requests TLS. Use a test mailbox for acceptance. No email was sent during development. No model, media scanner or paid service is provisioned.

Start one backend process only. Probe GET /api/health for a database query. Monitor status, API latency, socket counts, database file size, disk and memory externally. Failed or slow requests log method, status and elapsed milliseconds. Do not log authorization headers, session tokens, SDP or message bodies. Test a trusted proxy configuration and per-user throttling before exposing the API beyond a private machine.

## Public release procedure

1. Keep ingress restricted to staging users. Set CHATVERSE_DOMAIN to the bare DNS name. Supply JWT_SECRET, JWT_REFRESH_SECRET, CHATVERSE_MFA_KEY, CHATVERSE_MESSAGE_KEY, CHATVERSE_METRICS_TOKEN and TURN_SECRET independently from a secrets manager. Generate at least 32 random bytes per key and encode as hex. Supply SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM, CHATVERSE_SUPPORT, TURN_URL and CHATVERSE_REVIEWERS. Compose enables production, public mode and mail. Avoid printing resolved configuration.
2. Use three distinct staff account IDs separated by commas. Bootstrap accounts on a private staging instance with verified email, MFA and reviewed eligibility before opening ingress. Provision the actual IDs and restart with those IDs. Configuration validation checks syntax. Preflight checks the accounts. Never enable public access while the reviewer roster is incomplete.
3. Validate with `docker compose config --quiet`, build with `docker compose build` and start with `docker compose up -d`. Run `docker compose exec api npm run preflight -- --live` on staging to verify staff, SMTP authentication, relay TLS and public health. Exercise a verification email, a failed reset, an appeal handled by a different reviewer, and two devices using distinct networks. Confirm relay-only ICE in browser diagnostics. Keep the service private if any release check fails.
4. After independent age assessment, use a restricted operator shell with DATABASE_URL and CHATVERSE_OPERATOR set by the authenticated runner. Run `node scripts/eligibility.mjs USER_ID approve DAYS` for 1–365 days or `node scripts/eligibility.mjs USER_ID revoke`. Revocation ends sessions. Socket audits run every 15 seconds. The operator ID is an audit label supplied by the trusted shell. Restrict database access and retain independent access logs. The command does not assess identity. Never collect documents in chat.
5. Scrape GET /internal/metrics directly over the private network with Authorization Bearer and CHATVERSE_METRICS_TOKEN. The gateway blocks this path. Alert on missing health, increasing mail or save errors, sustained 5xx responses and slow requests. Watch process memory, disk space, socket counts and event-loop delay. Counters reset at process restart. Test paging and failover before launch.

## Message key custody

Keep the Windows backend .env private. When the launcher first runs it adds missing local signing keys and a message key. Use encrypted storage and restrict access to both the project and any synchronization provider. A copy of the database together with that file can expose message content. For public use keep keys outside the database volume. Retain matching keys under separate access controls. Never replace an active key without a tested migration. The service refuses to open protected history with the wrong key.

To protect legacy content, stop writes and run `node scripts/seal-history.mjs` with the intended DATABASE_URL and CHATVERSE_MESSAGE_KEY. It verifies each record in transactions of 100 and can resume after interruption. Recheck plaintext-equivalent content and database integrity. Storage remnants, metadata and safety evidence need separate protection. See [OWASP storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html).

## Backup and rollback

No automatic backup runs on the workstation. In a dedicated deployment inject a separate 64-hex CHATVERSE_BACKUP_KEY into a restricted recovery job. Use `npm run recovery -- save /data/chatverse.db /secure/snapshot.cvbackup` and `npm run recovery -- restore /secure/snapshot.cvbackup /isolated/restored.db`. Both destinations must be new. Use a unique filename per scheduled run. Schedule against agreed recovery targets. Use an encrypted private local filesystem supporting hard links for staging because temporary SQLite data is plaintext. Transfer only the completed encrypted archive off-host. Restore into isolation, validate message access with matching keys and confirm deletion handling before any cutover. The older backup.mjs utility writes plaintext for isolated test fixtures.

Stop writes for recovery. Preserve the current database and its sidecars. Restore the verified backup to a new filename and point DATABASE_URL to the restored copy. Use the matching source archive and lockfile, reinstall, confirm migration status and run health and private-room smoke checks before reopening traffic. Rotate both signing keys before reopening a restored snapshot. Old passwords and recovery codes may have been restored. Invalidate recovery codes and reconcile password, block, deletion and moderation changes since the backup before allowing traffic. A rollback needs the prior compatible app and database snapshot. Do not apply migrations blindly to a newer database.

## Review operations

The local CLI requires trusted operating-system access. Set DATABASE_URL explicitly to the intended SQLite database and REVIEWER_ID to the operator identity. Run `node scripts/review.mjs list` privately. The queue contains sensitive reports. Review evidence first. Use `node scripts/review.mjs report ID DECISION "review note"` with dismiss, warn, mute, suspend or ban. Use `node scripts/review.mjs appeal ID DECISION "review note"` with approve or deny. A mute lasts an hour. A suspension lasts a day. The ban has no expiration. Restrictions gate posting and world access. Users retain access to appeal. Existing socket sessions are periodically rechecked. Database access itself bypasses application safeguards, so restrict this tool to trained staff.

The CI workflow is configured to run build, migration, audit, API and browser tests on Linux. Its remote execution and production deployment are unverified. There is no public deployment.

## Containers and voice

The Dockerfile defines non-root api and web targets. Compose runs one API and one web service on a private network. Caddy publishes 80 and 443 and proxies WebSocket upgrades. Only Caddy should reach the API as a trusted proxy. The API trusts one hop in public mode. The domain determines both browser URLs and the allowed origin. Use a dedicated host and the chatverse volume for SQLite. The API migrates before starting. Back up that volume first. Docker was unavailable on the development machine.

Default voice uses direct connections. To require relay-only audio, inject TURN_URL such as turns:relay.example.org:5349?transport=tcp and TURN_SECRET of at least 32 characters into the API environment. Set the matching secret on [coturn](https://github.com/coturn/coturn/wiki/turnserver) with TURN REST authentication. Do not expose it as a Next variable. The API issues credentials valid for one hour to joined conversation sockets. Verify relay quotas, certificate trust, expiry during long calls and cross-network audio before rollout. Missing half of a configuration stops startup.

## Windows launcher

START_CHATVERSE.ps1 runs the production Next build and a local-mode API bound to 127.0.0.1. It checks ports before launch and leaves unrelated processes alone. Use the default localhost URLs in the frontend environment. The launcher preserves the SQLite database. Always back up customized databases before applying migrations. The local API uses persistent local signing keys and loopback cookie settings, so this shortcut is intended for a private workstation.

The optional START_CHATVERSE.cmd entry point runs the PowerShell script with a process-scoped RemoteSigned policy. It leaves machine and user policy unchanged. The launcher starts only when the required ports are free. A second launch detects a healthy instance.

## Railway Free

Deploy only the public Git repository into an empty Free workspace without billing details. Do not upload a local checkout or import any workstation database or key. The default Docker target includes the API, Next.js and Caddy. Use one replica, a generated Railway HTTPS domain pointing at port 8080, and a new persistent volume mounted at /data. The launcher requires the Railway volume mount and public domain variables and pins SQLite to /data/chatverse.db. Keep the local launcher separate.

Set fresh independent random JWT_SECRET, JWT_REFRESH_SECRET, CHATVERSE_MFA_KEY, CHATVERSE_MESSAGE_KEY, CHATVERSE_METRICS_TOKEN, TURN_SECRET and TURN_URL, plus CHATVERSE_REVIEWERS, CHATVERSE_SUPPORT and EMAIL_FROM as described above. Use BREVO_API_KEY with a verified sender address instead of SMTP for this profile. Railway blocks SMTP on Free. The launcher sets production, public access controls, email delivery and origin automatically. Keep the hosted keys in service variables only. Never use local account IDs as production reviewers. Provision reviewer identities in a restricted staging environment and confirm the three actual accounts have MFA, email verification and eligible status before opening access.

Check the plan before deploying and never upgrade automatically. Free services can sleep, and the service stops when the monthly allowance is exhausted. External mail and relay providers have separate quotas. Only use accounts with no charges or overages. Verify a real confirmation email, reviewer access, HTTPS, WebSocket upgrades, a cross-network relay call, restart persistence and disk usage before announcing a public URL.
