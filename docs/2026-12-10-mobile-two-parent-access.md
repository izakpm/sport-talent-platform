# Two parents linked to one athlete — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required.

The test created a fictional athlete with two independently accepted view-only guardian links and a confirmed team membership. The second parent used a separate temporary account and browser session. The athlete removed only the first parent from mobile Connections.

- Exactly one guardian link was revoked; the second accepted link remained byte-for-byte unchanged.
- The removed parent lost child profile, team, calendar, matches, feed, availability and invitation-history access. Open parent pages cleared the child's information.
- The second parent retained the approved read access and could reopen the child's profile and calendar on mobile after reload.
- The second parent could read the athlete's updated availability but could not edit it, and could not access an unrelated child.
- An attempt by the first parent to remove the second parent's link returned HTTP 404 and did not change that relationship.
- The original confirmed roster/account membership and invitation remained unchanged. The athlete stayed in the team, retained calendar access and verified attendance history, and could update availability. The coach saw the response and retained the player.
- Full record comparisons confirmed that child account/profile data, team records, sessions, attendance and existing availability were preserved by revocation. The sibling's data and parent link were unchanged, and its availability remained usable.

## Repeatability and limits

`backend/test/mobile-two-parent-access.live.cjs` completed with exit code 0. Run from the repository root with `RUN_LIVE_TWO_PARENT_ACCESS_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private settings come from `.vercel/backend-production.env`.

Parent team approval, coach confirmation, athlete removal of the selected parent, and parent/athlete/coach screen checks use the UI. The second parent's link request and athlete acceptance use the API; record/access comparisons use the live API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

All temporary children, second parent, parent links, invitations, teams, roster entries, sessions, attendance, second coach, posts and responses were cleaned up. Existing family relationships were not changed.
