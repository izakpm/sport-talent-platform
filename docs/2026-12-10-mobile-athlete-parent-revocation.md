# Athlete revocation of parent access — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase after a parent-page refresh fix.

An isolated athlete used Remove access in the mobile Connections page. The parent remained signed in, with the child's profile and session details open. A second managed child provided the unaffected-sibling comparison.

- The relationship became revoked. The parent's existing token immediately lost access to the child's profile, calendar, teams, matches, feed, affiliations and availability (HTTP 403).
- The parent could not write availability or obtain a coach sharing code for the revoked relationship.
- On returning to the parent's tabs, My children removed the athlete, the profile and calendar cleared their details, and the open session dialog closed. Old URLs remained inaccessible after reload.
- Full database snapshots confirmed that both children's account/profile data, teams, roster links, sessions, attendance and availability were unchanged by revocation. The sibling's parent link was unchanged.
- The parent could send a new connection request, but it remained pending and exposed no child details. The revoked relationship could not be reapproved before a new request; self-approval and approval by a different athlete were rejected.
- The correct athlete approved the new request through the mobile UI. Parent read-only access returned, without duplicate links or elevated editing permissions.
- Verified attendance remained intact, and the parent could still update the sibling's availability, visible to its coach.

## Fix deployed

The initial live run confirmed immediate backend denial but found that an already-open My children page retained the removed child's card. It did not refresh on return. Other family pages depended on a one-minute data refresh.

My children now checks links on focus/visibility return and every 15 seconds. Family pages also recheck on return and perform a lightweight 15-second link check while retaining their one-minute full-data refresh. Revoked child rows and open editors/dialogs are removed before waiting for sibling data. Older in-flight data responses cannot restore a revoked child's rows.

Backend denial is immediate. Clearing information already displayed in an open browser depends on the next successful link check; this is polling and refresh-on-return, not server push.

Application commit `35755e6` deployed successfully. All 22 focused frontend tests and the production build passed, including a regression for a delayed old response after revocation. The complete live rerun exited with code 0.

## Repeatability and scope

Run `backend/test/mobile-athlete-revoke-parent.live.cjs` from the repository root with `RUN_LIVE_ATHLETE_REVOKE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private configuration is read from `.vercel/backend-production.env`.

Athlete revocation, parent reconnection and athlete approval use the UI. Fixture setup and record/access comparisons use the live API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

All temporary children, links, coach, teams, sessions, attendance, roster links, posts and responses were cleaned up after both runs. Existing family relationships were not changed.
