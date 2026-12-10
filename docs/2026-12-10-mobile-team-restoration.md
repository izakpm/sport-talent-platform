# Mobile team restoration — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required.

The test archived an isolated temporary team after cancelling its future session, then restored it through the coach's mobile Restore team confirmation. The parent and athlete left their session dialogs open throughout.

- The restored team returned to the coach's Active list and its API archive timestamp became null.
- Both open calendar dialogs removed Team archived while keeping the cancellation visible.
- The cancelled session and its prior availability rows were compared in full and remained identical. Availability remained closed, and parent/athlete write attempts still returned HTTP 409.
- The coach created a new future session through the mobile schedule form on the restored team.
- The parent saved Going for the managed child, and the athlete saved Maybe with a separate note through their mobile calendars.
- The coach API reported one Going and one Maybe. Supabase held two records with the correct child/athlete IDs and parent/athlete actor attribution.
- Another team's full team, session and availability records remained unchanged.

Temporary teams, roster links, fictional children, guardian links, second coach, old/new sessions, posts and responses were removed. Existing account records and relationships were unchanged. An initial harness run stopped at a button-label mismatch; the selector was corrected and the complete rerun passed with exit code 0.

## Repeatable test and limits

Run `backend/test/mobile-team-restore.live.cjs` from the repository root with `RUN_LIVE_TEAM_RESTORE_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads private settings from `.vercel/backend-production.env`.

Fixture setup and the pre-archive cancellation use the database/API. Archive/restore confirmation, new-session creation and availability responses use the mobile UI. Screenshots and width checks cover 320px and 390px Chrome mobile emulation, not physical iOS or Android devices. Screenshots remain in the ignored output folder.
