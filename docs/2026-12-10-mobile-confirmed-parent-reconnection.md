# Parent reconnection after team confirmation — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required.

The test confirmed an isolated athlete into a team through parent approval and coach confirmation, then removed the parent link. The parent sent a fresh link request through the mobile My children form, and the athlete approved it through mobile Connections.

- Revocation denied child data and invitation-history access without altering the confirmed membership.
- The renewed request remained pending until fresh athlete approval. Profile, calendar and availability reads stayed blocked, and invitation history stayed hidden.
- The parent could not self-approve. A repeated request retained a single parent link and did not create another team membership.
- Athlete approval restored read access to profile, teams, calendar, matches, feed and availability. The parent still could not edit the independent athlete's availability.
- My children, Connections, calendar and profile refreshed correctly on mobile; restored access persisted after reload.
- The original confirmed invitation returned once in the parent list, still confirmed. Its full database record and the original roster/account membership remained identical.
- Full record comparisons found no changes to either child's account/profile data, existing teams, sessions, attendance and availability. The sibling's parent link was unchanged.
- Replaying coach confirmation returned HTTP 409. Exactly one roster entry and one membership remained in the confirmed team.
- The parent could still update the managed sibling's availability, and its coach saw the response. The original coach still saw the confirmed player.

## Repeatability and limits

`backend/test/mobile-confirmed-parent-reconnect.live.cjs` completed with exit code 0. Run from the repository root with `RUN_LIVE_CONFIRMED_PARENT_RECONNECT_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private settings come from `.vercel/backend-production.env`.

Initial parent approval, coach confirmation, athlete revocation, new parent-link request, fresh athlete approval and page checks use the UI. Fixture setup and access/data assertions use the live API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

All temporary children, parent links, invitations, teams, roster entries, sessions, attendance, second coach, posts and availability responses were cleaned up. Existing family relationships were not changed.
