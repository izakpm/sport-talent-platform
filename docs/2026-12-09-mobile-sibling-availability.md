# Two-child mobile availability — 9 December 2026

## Finding and fix

A long child name made the family child selector exceed the phone width. On a 390px emulated phone this expanded the layout viewport to 560px, shrinking the page and preventing reliable calendar taps. The family selector and its label now stay within their container. The production build, including TypeScript, passed; the frontend fix was deployed in `8e0e080`.

## Live result

The deployed frontend, Vercel API and Supabase workflow passed at 320px and 390px. The existing test parent's managed child and a temporary fictional second managed child shared one test-team session. An existing view-only child also appeared in the shared calendar without gaining editing permissions.

- Both managed children showed separate Confirm new time forms after the coach API rescheduled the session.
- The parent drafted the second child's response, then saved Going for the first child. The sibling's unsaved choice and note survived, while its database response remained unchanged.
- Saving Can't attend for the sibling produced separate coach rows, correct counts and notes, and Responded by parent attribution.
- Changing the first child to Maybe and the sibling to Going preserved the other child's saved response each time.
- Reloading each child's filtered calendar showed exactly one editable availability form with that child's own saved status and note.
- Database checks confirmed exactly two response records, the correct child and parent actor IDs, the new session date/start time, and no attendance record.
- Layout assertions checked document width and viewport width to catch mobile viewport expansion, not just visible horizontal overflow.

Temporary session, announcement, availability, fictional child, profile, guardian link and roster records were removed. Existing users and relationships were not changed.

## Repeatable test and limits

Run `backend/test/mobile-sibling-availability.live.cjs` from the repository root with `RUN_LIVE_SIBLING_AVAILABILITY_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. `TEST_TEAM_NAME` optionally selects the existing test team. Private database configuration is read from `.vercel/backend-production.env` without logging secrets.

The script creates the fictional sibling fixture directly in a database transaction; this is not a test of child registration or invitation approval. Session creation/rescheduling use the live API, while parent availability edits use the mobile UI and coach updates are observed in an already-open mobile dialog. Initial attempts stopped at the calendar tap because of the viewport expansion; each cleaned up its temporary data. The full post-deployment run passed.

Screenshots remain in the ignored output directory. Phone checks use Chrome touch/mobile emulation rather than physical iOS or Android devices.
