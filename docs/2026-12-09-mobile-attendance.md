# Mobile session and attendance verification — 9 December 2026

## Live result

Passed against the deployed PlayVerified frontend, Vercel API and Supabase database using coach@test.com, athlete@test.com and parent@test.com. These accounts already have the necessary team and accepted parent links; no relationship or access permissions were changed.

- Coach created one upcoming practice through the mobile schedule form. The database contained exactly one saved event.
- Athlete and parent calendars both displayed that event.
- The API rejected an attendance request before the session started (409).
- Coach edited the event through the mobile form to a past date for the attendance test.
- Athlete requested verification with a note. The database status was pending.
- Athlete self-verification was rejected (403).
- Coach reviewed and approved the request. Exactly one attendance record was verified, with the coach recorded in reviewed_by.
- Athlete's attendance page displayed the verified status.
- The view-only parent's calendar access worked. Their private-activities restriction remained in place; this approval does not include access to an older athlete's training log.
- The uniquely named test event was deleted afterwards. Its attendance record was also confirmed removed.

The browser used Chrome mobile emulation at 390px and 320px, with touch capability enabled. Request submission and coach approval were completed at 320px. Screenshots were checked for form usability and horizontal overflow. This does not establish physical iPhone/Safari, Android keyboard, WhatsApp delivery or push-notification behavior.

No application change or schema migration was required.

## Repeating the live check

`backend/test/mobile-attendance.live.cjs` is an opt-in live integration test, not part of the normal unit suite. Run it from the repository root with:

- `RUN_LIVE_ATTENDANCE_TEST=1`
- `PUPPETEER_MODULE` pointing to an installed Puppeteer package
- `CHROME_PATH` pointing to Chrome
- Optional `TEST_TEAM_NAME`, defaulting to the existing test team's name

It reads the private database configuration from `.vercel/backend-production.env`, signs into the three test accounts through the deployed login API, and uses separate browser contexts. It requires an existing active player link and an accepted view-only parent link. Authentication tokens are kept in memory. Temporary sessions receive a unique title; cleanup is scoped to that title and team, including on failure. Screenshots stay in the ignored output directory.

Run `node backend/test/mobile-attendance.live.cjs`. Do not run concurrently with changes to those test-account relationships. The test creates a future session and reschedules it to yesterday; it never verifies a real athlete session.

Focused regression checks also passed: backend attendance workflows (4 tests), and frontend attendance/verification suites (10 tests).
