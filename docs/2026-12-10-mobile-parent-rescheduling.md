# Rescheduling after parent confirmation — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application changes were required.

The test used two temporary fictional managed children under the existing test parent, each in a separate temporary team with a different coach. Existing users and relationships were unchanged.

After the parent saved Going for the first child through the mobile calendar, the coach changed that session's date, start/end times and venue through the mobile edit form. The parent kept both children's session dialogs open, and a separate coach window kept the affected session's availability panel open.

- The affected availability response changed to Confirm new time for the parent and coach.
- The parent's open dialog refreshed to the new schedule and venue and displayed exactly one editable form for the correct child.
- The sibling's session, availability and Team Feed database rows were compared in full and remained unchanged. Its open dialog retained the original response without a reconfirmation prompt.
- The parent saved Maybe with a new transport note at 320px width. The coach's open panel automatically showed the correct player, note, Responded by parent attribution, one Maybe and zero pending reconfirmations.
- Supabase retained one availability row for that session with the correct child ID, parent actor ID and new date/start-time snapshot.
- Reloading the affected child's calendar retained Maybe and did not ask for confirmation again.
- Exactly one announcement referenced the latest venue and schedule. Cross-team read/write restrictions also passed during fixture validation.

Temporary children, guardian links, roster records, teams, second coach account, sessions, announcements and availability rows were cleaned up. The run completed with exit code 0.

## Repeatable test and limits

Run `backend/test/mobile-parent-reschedule.live.cjs` from the repository root with `RUN_LIVE_PARENT_RESCHEDULE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads private database configuration from `.vercel/backend-production.env`. Fixture creation uses a database transaction, and the temporary second coach signs in through the real API with a random password stored as a hash.

Initial fixture setup uses the database/API. The final reschedule and parent reconfirmation use the mobile UI. Screenshots and width assertions cover 320px and 390px Chrome mobile emulation, not physical phones. Screenshots remain in the ignored output directory.
