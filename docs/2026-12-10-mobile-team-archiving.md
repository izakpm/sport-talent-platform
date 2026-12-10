# Mobile team archiving — 10 December 2026

## Change

The backend already recorded archived teams and closed their availability, but calendar responses did not include team archive status. Athlete and parent calendars therefore could not explain that a session belonged to an archived team.

Team session responses now include `team_archived_at`. Both calendar lists label archived teams, and open session dialogs display Team archived, preserve history, and suppress availability controls. No migration was needed.

## Validation

- Five frontend tests passed across archive, reschedule and cancellation refresh suites. The new tests cover archive status arriving in already-open athlete and parent dialogs and availability controls disappearing.
- Forty-one backend tests passed across archive, calendar and availability suites.
- Backend and frontend production builds passed. Both Vercel deployments for `7507f1e` completed successfully.
- The final live test passed against the deployed frontend, API and Supabase.

The coach's mobile archive action first rejected a temporary team with an upcoming active session. This existing safeguard requires completing or cancelling upcoming sessions before archiving; it was preserved. After cancelling the fixture session through the API, the coach archived the team through the mobile confirmation dialog and viewed it in the Archived filter.

The parent and athlete kept their calendar details open. Both automatically displayed Team archived and no availability selector. The team API returned its archive timestamp. Availability returned `can_respond: false`, and parent/athlete write attempts returned HTTP 409. The cancelled fixture also remained visibly cancelled.

A second team's full team row, session row and availability rows were compared before and after and remained identical. Parent and athlete availability remained open for that team's session.

All temporary teams, roster links (including the existing test athlete's temporary links), fictional children, guardian links, second coach, sessions, posts and responses were removed. Existing account records and relationships were unchanged. Early harness attempts stopped on a hidden athlete calendar target or a team-list refresh timing issue; cleanup succeeded and the corrected final run exited with code 0.

## Repeatable test and limits

Run `backend/test/mobile-team-archive.live.cjs` from the repository root with `RUN_LIVE_TEAM_ARCHIVE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads private `.vercel/backend-production.env` settings. Fixture creation uses database/API setup; archive attempts and confirmation use the coach mobile UI. The fixture cancellation uses the live API because mobile cancellation was tested separately.

Checks use Chrome mobile emulation at 320px and 390px, not physical iOS or Android devices. Screenshots remain in the ignored output directory.
