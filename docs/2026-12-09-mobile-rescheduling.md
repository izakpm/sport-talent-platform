# Mobile session rescheduling — 9 December 2026

## Changes

Editing a session previously updated the calendar record without publishing a Team Feed message. Date, start-time, end-time and venue changes now automatically create a session-update announcement containing the old and new details, including the team's timezone. The announcement is saved in the same database transaction as the edit. Unchanged retries and notes-only changes do not publish duplicate schedule announcements. The coach's edit dialog explains this behavior.

The calendar details already refreshed the event itself, but the embedded availability panel could retain an old Going response after a date/start-time change. Athlete and family calendars now reload that panel when the selected session's schedule or venue changes. Existing backend rules ask for reconfirmation when the date or start time changes; parent view-only permissions remain unchanged.

## Validation before deployment

- Backend planning, archive and rescheduling suites: 20 tests passed.
- Frontend calendar, family, cancellation and rescheduling refresh suites: 26 tests passed.
- Backend and frontend production builds passed, including TypeScript checks.
- A rollback-only Supabase integration test passed: venue changes publish one update, unchanged retries do not duplicate it, and a simulated announcement failure rolls the session edit back. All temporary records were rolled back.
- No database migration required; the existing session_update post category is used.

## Repeating the checks

Build the backend, then run `node backend/test/reschedule.integration.cjs` from the repository root for the rollback-only database test. It reads the existing private database configuration from `.vercel/backend-production.env`.

The opt-in `backend/test/mobile-reschedule.live.cjs` test uses the deployed frontend, Vercel API and Supabase with existing test coach, athlete and parent accounts. Set `RUN_LIVE_RESCHEDULE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`, then run it from the repository root. `TEST_TEAM_NAME` optionally selects an existing linked test team.

It creates a unique temporary future session, records an athlete availability response, leaves both calendar details open, and changes date, time and venue through the coach's mobile form. It checks both calendar details and availability status, both Team Feeds, database values, and duplicate prevention on an unchanged save. Cleanup removes the test post before its session, then checks the post and availability records were removed. No account relationships are changed.

Mobile checks use Chrome emulation at 390px and 320px, not physical devices. Existing calendar refresh intervals remain one minute. Screenshots stay in the ignored output directory.

## Production result

Both deployments for f15c60d completed successfully. The full live mobile workflow passed: coach edit, old/new details in both Team Feeds, automatically refreshed date/time/venue in both open calendar dialogs, availability reconfirmation, and no duplicate announcement on an unchanged save. Cleanup confirmed the temporary session, feed post and availability record were removed.
