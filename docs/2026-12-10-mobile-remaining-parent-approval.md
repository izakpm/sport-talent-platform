# Fresh team approval from the remaining parent — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application fixes were required.

The fictional under-18 athlete had two independently accepted parent links. The first parent approved a team invitation, then the athlete revoked that parent's access before the coach confirmed. The second parent remained linked throughout.

- Direct coach confirmation returned HTTP 403 after revocation. Submitting an already-open mobile confirmation dialog also failed, without creating a roster entry or membership.
- The remaining accepted parent link did not inherit or validate the first parent's approval. The coach invitation list marked the old approval invalid.
- The old invitation could not be silently reassigned to the remaining parent for approval.
- Following the existing recovery flow, the athlete withdrew the invalid invitation and accepted a new invitation. Coach confirmation remained blocked until fresh approval.
- The revoked parent could not approve the replacement invitation or see the child's invitation history.
- The remaining parent approved through the mobile interface. Supabase recorded that exact parent's ID, guardian-link ID and a new approval timestamp.
- The coach then confirmed through the mobile dialog, creating exactly one membership. The old invitation remained withdrawn and could not be confirmed.
- The remaining parent's link and the child/sibling's existing records remained unchanged.

## Repeatability and limits

`backend/test/mobile-remaining-parent-approval.live.cjs` completed with exit code 0. Run from the repository root with `RUN_LIVE_REMAINING_PARENT_APPROVAL_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`; private settings come from `.vercel/backend-production.env`.

Both parent team approvals, athlete removal of the selected parent, stale coach submission and final coach confirmation use the mobile UI. Invitation creation/acceptance/withdrawal, the second parent-link setup, and record/access comparisons use the live API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones. No WhatsApp message was sent.

All temporary children, second parent, guardian links, invitations, teams, roster links, sessions, attendance, second coach, posts and availability responses were cleaned up. Existing family relationships were not changed.
