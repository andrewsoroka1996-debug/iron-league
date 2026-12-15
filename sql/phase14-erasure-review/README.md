# Phase 14 — source-disabled integration

Do not execute any SQL in this directory. The combined R7 script is review-only, starts with a blocker, has no live grants and ends in ROLLBACK. Component scripts are retained for review/tests only.

The three new routes always return HTTP 404 before any auth/body/privileged adapter access. The cabinet control is not mounted. No environment variable can bypass the source interlock.

Before activation: verify actual SQL constraints and runtime, private read/write/RLS and OAuth signup fences, in-flight writer drain, recovery runbook, exact SDK OAuth flow, sports data hashes and production backup. Existing admin and public paths must remain compatible. Full typecheck/build on the operator PC is required before even the disabled deployment. This is not a working account deletion release.
