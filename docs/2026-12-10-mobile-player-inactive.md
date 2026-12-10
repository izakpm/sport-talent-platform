# Mobile inactive players and reactivation — 10 December 2026

## Marking a player inactive

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required.

The test added the test athlete to two isolated temporary teams and created a verified historical attendance record in one team. The coach changed that player's squad status to Inactive through the mobile roster editor.

- Permanent deletion first returned HTTP 409 because the player had attendance history.
- Inactivation retained the roster entry and athlete account link.
- The full historical attendance record, its session and existing availability responses remained unchanged.
- The athlete's attendance endpoint and coach's historical register retained the verified attendance.
- Athlete and parent calendar/team endpoints excluded the inactive team's upcoming session while retaining the other team.
- Direct reads and writes of availability returned HTTP 403 for the inactive team. Its Team Feed was also denied. The athlete could not request attendance verification for the upcoming session.
- Already-open athlete and parent session dialogs closed through normal calendar refresh. Reloading maintained the restrictions.
- The coach's upcoming-session availability excluded the inactive player and counted the remaining active player's response.
- Full records for the other team, its session and its availability were unchanged. The athlete could still change availability in that team, and the parent could see that response.
- The existing parent–athlete relationship was unchanged.

## Follow-up: reactivating the player

The coach selected the inactive roster filter and changed the player back to Active through the mobile editor.

- The same roster entry and account link were retained.
- Athlete and parent calendars showed the team's session again after reload; the other team's session remained visible.
- Availability reads succeeded again. The athlete saved a new Maybe response and the parent could read it.
- The historical session and verified attendance remained identical, with no duplicate attendance record.

## Test scope and cleanup

`backend/test/mobile-player-inactive.live.cjs` completed with exit code 0. Run from the repository root with `RUN_LIVE_PLAYER_INACTIVE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`; private settings are read from `.vercel/backend-production.env`.

Fixture setup and backend assertions use the live API/database. Inactive/active status changes use the mobile UI. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones. Temporary teams, children, guardian links, second coach, sessions, attendance, roster links, posts and responses were removed afterwards.

The existing parent link to the test athlete is view-only. Its calendar and availability visibility were tested; direct attendance-history access remains outside that link's approved scope. An initial run incorrectly expected that access and stopped with HTTP 403; its fixtures were cleaned up, the expectation was corrected, and the complete rerun passed. Existing parent permissions were not broadened.
