# Single-occurrence rescheduling — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application change was needed.

The real recurrence endpoint created three weekly sessions sharing one non-null series ID. The test recorded confirmed availability on the other two occurrences and used the parent's mobile form to confirm the selected occurrence. A sibling in a separate team provided an additional isolation check.

The coach edited the first occurrence's date, start/end times and venue through the mobile session form. Only that event ID was updated; its series ID was retained.

- The correct child's already-open calendar dialog refreshed with the new details and Confirm new time.
- The parent saved Maybe with a new transport note. The coach's open availability panel updated with the correct child, counts and Responded by parent attribution.
- The new response persisted after a calendar reload without another reconfirmation prompt.
- Full database comparisons confirmed that the other two recurring event rows, their availability rows and their feed posts were unchanged.
- Separate parent and coach API reads still reported Going for both untouched occurrences, with zero pending reconfirmations.
- The sibling's session, response and feed remained unchanged.
- Temporary teams, children, guardian links, roster entries, second coach, all recurring occurrences, announcements and responses were removed. The run exited successfully.

## Repeatable check and limits

Run `backend/test/mobile-recurring-parent-reschedule.live.cjs` from the repository root with `RUN_LIVE_RECURRING_PARENT_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private database configuration comes from `.vercel/backend-production.env`.

Recurrence creation and fixture setup use the live API/database. The single-occurrence edit and parent reconfirmation use the mobile UI. Checks cover 320px and 390px Chrome mobile emulation rather than physical devices. Screenshots remain in the ignored output directory.
