# Two children in different teams — 9 December 2026

## Result

The live mobile workflow passed against the deployed frontend, Vercel API and Supabase. No application changes were needed.

The test created two fictional managed children under the existing test parent, each in a separate temporary team. One team belonged to the existing test coach; the other belonged to a temporary coach authenticated through the real login endpoint. Existing children, teams and permissions were not changed.

Both sessions were moved from 16:00 to 17:00 through the coach API after an initial Going response, so the UI requested reconfirmation.

- The parent's All children calendar showed both sessions.
- Selecting each child through the dropdown showed that child's session and excluded the sibling's session. The calendar API independently returned the same separation.
- Each session dialog had exactly one editable response form for the correct child.
- The parent saved Going with a transport note for the first child and Can't attend with a different note for the second.
- Each coach's already-open availability panel updated with only their own player, correct count and note, and Responded by parent attribution.
- Both coaches received HTTP 403 for direct availability reads and writes against the other team's session.
- The parent also received HTTP 403 when addressing a child's request to the sibling's team session. Managing both children does not grant either child membership in the other's team.
- Database checks confirmed one response per session, correct child/parent actor IDs, the new start time, and unchanged responses after rejected access attempts. No attendance records were created.

The temporary teams, fictional children, guardian links, roster records, coach account, sessions, posts and availability records were removed. An initial run stopped on an incorrect automated Close-button selector; cleanup succeeded, the selector was corrected to the existing Close dialog icon, and the complete rerun passed.

## Repeating the test

Run `backend/test/mobile-cross-team-availability.live.cjs` from the repository root with `RUN_LIVE_CROSS_TEAM_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads the existing private `.vercel/backend-production.env` configuration. Fixture records are created in a database transaction; the temporary coach uses a randomly generated password stored only as a hash in the database and removed afterwards.

This covers parent response forms, child filters, coach panels and live API authorization. Fixture creation is not a test of registration or invitations. Session creation/rescheduling use the live API. Mobile UI checks use Chrome touch emulation at 320px and 390px, not physical iOS or Android devices. Screenshots remain in the ignored output directory.
