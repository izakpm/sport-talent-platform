# Mobile player removal — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required.

The test linked the existing test athlete to two isolated temporary teams, then removed the athlete from one team through the coach's mobile roster confirmation. The athlete and parent left that session's calendar dialog open during removal.

- Supabase confirmed deletion of only the selected roster entry and its account link.
- Athlete and parent requests for the removed team's session availability returned HTTP 403, for both reads and writes. Team Feed access also returned 403.
- Their team and calendar endpoints excluded the removed team/session while retaining the other team/session.
- Already-open athlete and parent calendars closed the removed session dialog and cleared the session through their normal refresh. Reloading retained the correct access restrictions.
- The coach's availability list excluded the removed player and counted only the remaining player's response.
- The other team's complete team, session and availability records remained unchanged. The athlete could subsequently save Maybe for that team's session, and the parent could read it.
- The existing parent–athlete relationship remained unchanged.

Temporary teams, roster links, fictional children, guardian links, second coach, sessions, posts and responses were cleaned up. The live script completed with exit code 0.

## Scope and repeatability

Run `backend/test/mobile-player-removal.live.cjs` from the repository root with `RUN_LIVE_PLAYER_REMOVAL_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private backend settings are read from `.vercel/backend-production.env`.

Setup and access assertions use the live API/database; removal uses the coach mobile UI. Calendar checks cover both open screens and reloads. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

The parent's calendar was filtered to the removed athlete. The parent's existing link to that athlete is view-only; successful availability reads before removal and denied reads afterwards establish the change in access independently of write permissions. A different managed child remains in the target team, so that child's access must remain available to the parent.

This scenario uses a roster entry with availability responses but no attendance history. Existing backend rules prevent permanently deleting a player with attendance history and direct the coach to mark the player inactive instead; that historical-record branch was not exercised in this run.
