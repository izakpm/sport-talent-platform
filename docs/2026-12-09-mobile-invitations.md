# Mobile team invitation review — 9 December 2026

## Journey

Coach creates a private invitation → athlete accepts → linked parent approves an under-18 athlete → coach recognises and confirms the player → roster and team calendar become accessible.

The browser check uses the existing test accounts with a temporary team and a linked parent. All database changes are wrapped in a transaction and rolled back. It verifies that acceptance and parent approval alone do not grant team access, that an athlete cannot approve as a parent, that explicit parent consent is required, and that the consumed invitation cannot be reused.

The WhatsApp link and message content are checked without sending a message or opening an external authentication flow. Signed-out entry and invitation preservation are checked; this does not retest Google authentication or new-account registration. Actual notification buttons are used to reach parent and coach review screens.

## Usability changes

- Compact invitation progress and expandable permission details.
- Larger mobile consent controls and readable public invitation fields.
- Invitation-link text selects on tap for manual copying.
- Lists refresh when returning from another app, with concurrent refreshes suppressed.
- Parent approval explains the coach's remaining step.
- Wrong-account or malformed stored-account state offers a direct login route while retaining the invitation.

## Repeating the integration check

From the repository root, build the API and frontend; run the frontend on port 3021 with its API configured for localhost:3001. The script starts the actual Nest modules on port 3001 with an isolated test JWT secret and a rollback-only Supabase adapter. Existing private database configuration is read from `.vercel/backend-production.env`.

Set `PUPPETEER_MODULE` to an installed Puppeteer package and `CHROME_PATH` to Chrome, then run `node backend/test/mobile-invitations.integration.cjs`. Screenshots go to `output/`. Do not run concurrently with other database-mutating integration tests. Screenshots of the temporary invitation contain a link which is invalid after rollback.

Phone checks use Chrome viewports at 390px and 320px, not physical mobile devices. No schema migration is required.

Validation: 55 frontend suites / 255 tests and the production build passed. The final real-backend browser journey passed at both phone widths, including notification handoffs and all approval boundaries described above.

Follow-up: production smoke testing found that a second invitation opened in the same tab did not reinitialise the page. Added hash-change handling, state reset and stale-response protection. The 15 targeted invitation tests, build and a Chrome same-tab check pass.
