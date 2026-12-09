# Parent-managed child availability — 9 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase using the existing test parent, managed child and test coach. No application changes were needed. Existing account relationships were not modified.

The test created a uniquely named future practice session and recorded the managing parent's original Going response. A coach API edit changed the start/end time from 16:00–17:00 to 17:00–18:00. Both parent and coach mobile dialogs then showed Confirm new time.

Through the parent's mobile calendar form, the test saved Going, Maybe and Can't attend with different notes. For every response:

- The already-open coach panel refreshed automatically, showing the correct count, note and Responded by parent label.
- A second already-open parent calendar view refreshed too.
- The API returned the expected response and `by_parent: true`.
- Supabase stored the child's response under the child's user ID, the parent's ID as the actor, and the updated date/start-time snapshot.
- Screenshots and document-width checks covered 320px and 390px layouts. The actual saves were performed at 320px.

Repeated changes left one availability record, and did not create an attendance record. Cleanup deleted the temporary announcement and session and verified no related availability or announcement records remained.

## Repeating the check

Run `backend/test/mobile-parent-availability.live.cjs` from the repository root with `RUN_LIVE_PARENT_AVAILABILITY_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads existing private database configuration from `.vercel/backend-production.env`. `TEST_TEAM_NAME` optionally selects the test team. The script requires exactly one existing accepted managed child linked to that team; it does not create or alter guardian permissions.

These are Chrome mobile-emulation checks, not physical iOS/Android tests. Authentication uses actual API login tokens in isolated browser contexts. Session creation and rescheduling use the live API; parent responses use the mobile UI. Coach mobile rescheduling was covered in the preceding rescheduling test. Screenshots remain in the ignored output directory.
