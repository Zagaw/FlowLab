# Deployment and operations

## Prepare and release

Use one application origin: HTTPS reverse proxy → Node service on 5000 → persistent MongoDB. The production Dockerfile builds the client, preserves npm workspace links/shared domain source, prunes development dependencies and runs as the `node` user. Compose provisions a local persistent MongoDB only; do not expose its unprotected development port publicly.

1. `npm ci`, all README checks, and `npm run build` must succeed.
2. Set `NODE_ENV=production`, `MONGODB_URI`, a private random `SESSION_SECRET` (at least 32 characters), HTTPS `APP_ORIGIN`, `PORT=5000`, and `TRUST_PROXY_HOPS` to the actual trusted proxy count. Missing/placeholder production settings fail startup. Keep environment files out of images/source control.
3. Configure MongoDB authentication/TLS and network rules on the hosting service. Use a persistent external/managed database. Create indexes with `npm run db:indexes` using release credentials before routing traffic.
4. Build `docker build -t flowlab:1 .` and run with runtime environment injection, or use `npm start` after a local build. Do not run Vite in production.
5. Terminate HTTPS and pass accurate forwarded protocol information. Secure cookies require correct proxy trust. The single-instance in-memory rate limiter resets on restart and must be redesigned before multiple API replicas.

Liveness `/api/v1/health/live` is process-only. Readiness `/api/v1/health/ready` checks both data and session clients and returns 503 without connection details on failure. SIGTERM stops accepting requests, closes idle connections, closes session/Mongoose clients, and bounds shutdown to ten seconds.

Permanent workflow deletion uses a persistent marker and removes child records before the parent. If interrupted, use **Retry deletion** in the workflow list after restoring database availability; do not clear the marker to attempt restoration, since some records may already be removed. Workflow mutations are coordinated within one API process. Do not run multiple API processes or external workflow writers concurrently without adding shared write coordination.

## Smoke checks

Register/login on HTTPS; reload; create/save/snapshot/run; stop/restart the app; reopen the saved run; refresh a nested browser URL; verify unknown `/api` URLs remain JSON 404; verify unowned access is 404 and cookies are Secure/HttpOnly/SameSite=Lax. Check the missing-rejection diagnostic demonstration and readiness during a database outage. Only authorized operators should deploy to a public target.

## Optional AI generation

Configure the AI environment from `.env.example` through server secrets and run `npm run db:indexes` to create the unique/TTL usage-counter indexes before enabling generation. A missing AI key disables only generation. Never use a `VITE_` key or include credentials in client files. Only explicit free models are accepted, with zero prompt/completion/request price caps and an optional free-only fallback.

Allow outbound HTTPS to `openrouter.ai` and a reverse-proxy response timeout above two provider timeouts plus overhead (for the default, at least 210 seconds). No streaming connection is required. Persist MongoDB `aiusages` counters across API restarts to retain daily limits. Usage records contain no descriptions/answers; they expire after a retention margin. Include the collection/indexes in backup verification while retaining the recorded historical drill results below. See [AI operations and provider data policies](ai-generation.md). Single-process concurrency/intent coordination remains a deployment constraint.

## Backup and restore

Use MongoDB Database Tools with private credentials supplied through the operator's secret manager. `mongodump --uri "$MONGODB_URI" --archive=flowlab.archive --gzip` captures users, workflows, versions, scenarios, runs and sessions. Encrypt/access-control backups and define retention. Session backups are sensitive; restoring them may revive still-valid sessions, so clear the restored session collection when appropriate and rotate session secrets after an incident.

Restore into a **separate isolated database** with `mongorestore --uri "$RESTORE_MONGODB_URI" --archive=flowlab.archive --gzip --nsFrom='flowlab.*' --nsTo='flowlab_restore.*'`. Never use `--drop` on the live database. Verify record counts, snapshot hashes, unique indexes, owner reads, scenario snapshots and run events before switching any connection. Keep a tested rollback backup and document the restore date.

Verified on 2026-12-13 with official MongoDB Database Tools **100.20.1**: dumped the disposable `flowlab_e2e_test` database, restored to the separate `flowlab_restore_drill_test` database without `--drop`, and compared **6 collections / 166 documents**, index definitions, and every immutable snapshot hash. All matched. `server/src/scripts/verify-restore.js` reproduces the read-only comparisons using explicit `BACKUP_SOURCE_URI` and `RESTORE_MONGODB_URI` values; it refuses equal URIs or database names outside the `flowlab*_test` convention. Archives and tools remain in ignored `.local/`.

## Environment-specific verification

This repository includes deployment preparation, not an authorized public deployment. Docker execution and external HTTPS/cookie checks require their respective runtimes/hosting environment. Record unverified items explicitly rather than treating configuration files as a successful deployment.
