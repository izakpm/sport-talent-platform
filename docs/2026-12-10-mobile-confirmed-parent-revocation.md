# Parent access revoked after player confirmation — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase after fixing invitation-history visibility.

The parent approved an isolated under-18 athlete's invitation and the coach confirmed the player through mobile dialogs. After creating a session and saving athlete availability, the athlete removed the parent's access through Connections.

- The parent immediately lost profile, team, calendar, matches, feed and availability access through the existing authenticated session.
- The parent's invitation list no longer exposed records for the child.
- Full database comparisons confirmed the roster/account membership, confirmed invitation and approval record were unchanged.
- The athlete's account/profile data, sessions, attendance and existing availability remained intact. Existing team and sibling records, including the sibling's parent link, were unchanged.
- The parent’s open Connections, calendar and profile pages cleared the child's information and closed session details after refreshing on return.
- The athlete retained team/calendar access and verified attendance history, and could submit a new availability response. The coach saw that response and still displayed the confirmed player in the mobile roster.
- The parent could still update the other child's availability, visible to that child's coach.

## Fix deployed

The initial live run found that the parent invitation-history endpoint retained child and team details solely because the parent had previously approved the invitation. Other child endpoints already denied access.

The parent invitation list now requires a current accepted guardian link for both historical and awaiting-approval invitations. This filters visibility without changing the confirmed invitation or team membership. The parent invitation component also clears stale review/details dialogs, removes cached invitations on a failed refresh, and checks every 15 seconds as well as on focus/visibility return.

Application commit `30f5672` deployed successfully to both Vercel projects. All 69 guardian tests, seven focused frontend tests, and both production builds passed. A new frontend regression verifies that revocation closes an open parent review while retaining another child's invitation.

## Repeatability and limits

The complete deployed rerun of `backend/test/mobile-confirmed-parent-revoke.live.cjs` exited with code 0. Run from the repository root with `RUN_LIVE_CONFIRMED_PARENT_REVOKE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private settings come from `.vercel/backend-production.env`.

Parent approval, coach confirmation, athlete revocation and page checks use the UI. Setup, availability writes and record/access assertions use the live API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

All temporary children, links, invitations, teams, roster entries, sessions, attendance, second coach, posts and responses were cleaned up after both runs. Existing family relationships were not changed.
