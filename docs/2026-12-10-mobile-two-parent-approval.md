# Two parents approving one invitation — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required. Either parent's approval is sufficient; both approvals are not required.

Two independently linked parents opened the same under-18 athlete's invitation in separate mobile browser sessions. Both completed the consent checkbox, then the test submitted both forms without waiting for either response.

- Exactly one approval returned HTTP 201. The second returned HTTP 409 because the invitation was no longer awaiting approval.
- The invitation moved to pending coach review after that single approval.
- Supabase recorded the successful parent's exact user/link IDs and approval time. Later submissions from either parent were rejected and left that record unchanged.
- Parent approval alone created no team membership.

Two separate coach browser tabs then opened the pending invitation and submitted confirmation concurrently.

- Exactly one confirmation returned HTTP 201; the other returned HTTP 409.
- Exactly one roster entry and one athlete account membership existed after both submissions.
- Repeating confirmation remained blocked and did not alter that membership. The stale coach dialog displayed the no-longer-active error.
- The athlete could access the team. Existing child/sibling records and guardian links remained unchanged.

## Repeatability and limits

`backend/test/mobile-two-parent-approval.live.cjs` completed with exit code 0. Run from the repository root with `RUN_LIVE_TWO_PARENT_APPROVAL_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`; private settings come from `.vercel/backend-production.env`.

The test opens and prepares real mobile UI forms, then dispatches their native form submissions together to exercise concurrent requests. Setup and record/access assertions use the live API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones. No WhatsApp messages were sent.

All temporary children, second parent, guardian links, invitations, teams, roster links, sessions, attendance, second coach, posts and availability responses were cleaned up. Existing family relationships were not changed.
