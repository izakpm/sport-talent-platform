# Parent access revoked before coach confirmation — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase. No application changes were required.

The test used a fictional under-18 athlete, an accepted parent link, an isolated invitation team and an unaffected sibling/team. The parent approved a team invitation on mobile. The coach opened its confirmation dialog, then the athlete removed the parent's access from Connections before the coach submitted.

- Coach confirmation before initial parent approval returned HTTP 409.
- After parent approval, the invitation was pending coach review with a recorded approval timestamp.
- Athlete revocation invalidated that approval. Direct coach confirmation returned HTTP 403.
- Submitting the coach's already-open mobile confirmation dialog displayed the parent-link-changed error. No roster entry or account membership was created.
- The coach invitation list reported `approval_invalid`.
- Sending a fresh parent-link request did not restore the old team approval. Confirmation stayed blocked while the link was pending and after the athlete approved the renewed parent link.
- The athlete withdrew the invalid invitation. A new invitation required new athlete acceptance and fresh parent approval; coach confirmation remained blocked before that approval.
- Fresh parent approval was recorded after the original approval. The coach then confirmed successfully through the mobile dialog, creating exactly one team membership.
- The old invitation stayed withdrawn and could not be confirmed.
- Existing child and sibling records, attendance, sessions and the sibling's parent link remained unchanged.

## Recovery behaviour

The existing UI directs the athlete to withdraw an invitation whose parent approval is invalid and ask the coach for a new invitation. Reconnecting the parent is not sufficient, and the old consent is never reused. This test exercised that explicit recovery path rather than reapproving the original invitation.

## Repeatability and scope

`backend/test/mobile-revoked-team-approval.live.cjs` completed with exit code 0. Run from the repository root with `RUN_LIVE_REVOKED_TEAM_APPROVAL_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`; it reads private settings from `.vercel/backend-production.env`.

Parent team approvals, athlete revocation/parent-link approval, stale coach submission and final coach confirmation use the mobile UI. Invitation creation/acceptance/withdrawal, parent-link request, and access/data assertions use the live API/database. No WhatsApp message was sent. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

All temporary invitations, team memberships, teams, children, parent links, second coach, sessions, attendance, posts and availability responses were cleaned up. Existing family relationships were not changed.
