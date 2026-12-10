# Single-occurrence cancellation — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were needed.

The recurrence API created three weekly sessions with the same non-null series ID. Availability was confirmed for the series' other occurrences, and the parent confirmed the selected occurrence through the mobile form. A sibling in a separate team provided an additional isolation check.

The coach cancelled the first occurrence through the mobile cancellation form and supplied a reason. The test verified:

- The parent's already-open session dialog displayed cancellation and removed availability controls.
- An independent already-open coach schedule refreshed to show Cancelled.
- The cancelled occurrence returned `can_respond: false`; a further parent availability write returned HTTP 409 and did not overwrite the existing response or note.
- Full comparisons of the other recurring event rows, availability rows and feed posts showed no changes. Both untouched occurrences remained Going and open for responses.
- The parent opened an unaffected occurrence on mobile and still saw its Going response and editable availability form.
- The cancelled occurrence retained its series ID; cancellation did not propagate through the series.
- The sibling's separate session and response were unchanged by cancellation. A subsequent sibling response still saved successfully.
- The cancellation announcement was associated with the cancelled session and did not appear in the sibling team's records.

All temporary teams, fictional children, guardian links, roster entries, second coach account, sessions, announcements and responses were removed. The test exited successfully.

## Repeating the check and limits

Run `backend/test/mobile-recurring-parent-cancellation.live.cjs` from the repository root with `RUN_LIVE_RECURRING_CANCEL_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private database settings come from `.vercel/backend-production.env`.

Fixture and recurrence creation use the database/live API; coach cancellation and parent response forms use the mobile UI. Checks and screenshots cover 320px and 390px Chrome mobile emulation, not physical iOS or Android devices. Screenshots stay in the ignored output directory.
