# Cancellation after parent confirmation — 9 December 2026

## Finding and fix

The live baseline correctly closed availability at the API and refreshed the parent's open session dialog. A second already-open coach schedule remained stale after the cancellation was made in another coach window.

Coach workspace data now refreshes every minute and on window focus or document visibility. Refreshes avoid overlapping requests, discard responses from obsolete month/filter loads, and do not reset open editor form state. A regression test confirms that the cancelled session appears while an unsaved session draft remains intact.

## Validation

- Twelve focused frontend tests passed across planning, cancellation refresh and availability refresh suites.
- The production build passed, including TypeScript.
- Both Vercel deployments for `48301cd` completed successfully.
- The full live test passed against the deployed frontend, Vercel API and Supabase with isolated fictional children in separate teams and different coaches.

The parent confirmed Going for the first child and a separate response for the sibling through mobile calendar forms. The coach then cancelled the confirmed session through the mobile cancellation form, with a reason.

The backend returned `can_respond: false` and HTTP 409 for a further parent availability write. The existing response and note were retained without being overwritten. The parent's already-open dialog showed cancellation and removed response controls. The independent open coach schedule refreshed to show Cancelled.

The sibling's session and availability rows were compared in full before and after cancellation and remained identical. Its parent dialog stayed open for responses; saving Maybe afterwards succeeded and appeared in its coach's open panel. The cancellation announcement existed only for the cancelled team's session, not the sibling's team. The fixture checks also confirmed no attendance records were created by availability responses.

All temporary teams, children, guardian links, roster records, second coach, sessions, posts and availability data were removed. Existing user relationships were unchanged.

## Repeating the test and limits

Run `backend/test/mobile-parent-cancellation.live.cjs` from the repository root with `RUN_LIVE_PARENT_CANCEL_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads private database settings from `.vercel/backend-production.env`. The temporary second coach uses a random password stored as a hash and removed afterwards.

Fixture creation and initial scheduling/rescheduling use the database/live API; parent responses and coach cancellation use the mobile UI. Screenshots and width checks cover 320px and 390px Chrome mobile emulation, not physical iOS or Android devices. Screenshots remain in the ignored output folder. The coach refresh test covers the schedule list and preserving unsaved forms; it does not automatically replace an open coach editor's draft with remote edits.
