# Mobile availability after rescheduling — 9 December 2026

## Finding and fix

The deployed API saved athlete responses correctly, but already-open coach and parent availability panels did not refresh. The initial live test reproduced this: the athlete's Going response was stored, while the coach panel retained Confirm new time.

The shared availability panel now refreshes every 15 seconds and when the browser regains focus or visibility. Unsaved choices and notes are preserved. Revision checks prevent delayed reads from overwriting a newly saved response or a different session/child. No backend or database changes were required.

## Validation

- Seven frontend tests passed across availability, rescheduling and cancellation refresh suites, including observer updates, draft preservation and a delayed-read/save race.
- Four backend availability tests passed.
- The frontend production build passed, including TypeScript. The first sandboxed build could not spawn a worker; the permitted build completed successfully.
- Both Vercel deployments for `50dea3e` completed successfully.
- Live Chrome mobile emulation at 320px and 390px used the deployed frontend, API and Supabase with the existing test coach, athlete and view-only parent.
- After a start-time change, all three profiles showed Confirm new time. The athlete then saved Going, Maybe and Can't attend with distinct notes. Coach counts and the already-open parent details updated automatically for each response.
- Database checks confirmed the actor and updated schedule snapshot, one response record after repeated changes, and no attendance record. The view-only parent could see the response but could not edit it (API returned 403).

## Repeatable live check

Run `backend/test/mobile-availability.live.cjs` from the repository root with `RUN_LIVE_AVAILABILITY_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads private database settings from `.vercel/backend-production.env`. `TEST_TEAM_NAME` can select another existing linked test team.

The test creates one uniquely named future session, reschedules it through the coach API, and exercises athlete availability through mobile forms. Rescheduling through the coach's mobile form was covered separately in the preceding rescheduling test. Cleanup removes its feed post and session and checks cascading availability cleanup. Existing account relationships remain untouched.

Screenshots are retained in the ignored output folder. These checks emulate phone dimensions and touch input; they do not constitute physical iOS or Android testing.
