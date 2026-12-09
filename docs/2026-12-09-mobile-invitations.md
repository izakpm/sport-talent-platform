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

## New-account journey

The additional `backend/test/new-athlete-invitation.integration.cjs` check registers a new athlete and a new parent through the actual AuthController, AuthService, password hashing and TypeORM user repository. It follows the invitation through registration, date-of-birth entry, parent link request, athlete acceptance of that link, parent team approval, and coach confirmation. It checks roster/calendar access only after confirmation, rejection of unlinked-parent approval and premature coach confirmation, and rejection of invitation reuse. The full browser journey passed at 320px and 390px using real Nest services and Supabase in a rollback-only transaction. No temporary accounts or records remain.

Registration now signs the user in and resumes the saved invitation. Return navigation uses the saved session token instead of repeating the invitation fragment; browser testing found that the latter could be duplicated during client navigation. Parent-link instructions are available on the invitation and Connections pages, and incoming link requests refresh on return to the page. Registration fields stack on phones and the dialog header remains accessible while scrolling.

Coach confirmation now compares parent-link and approval timestamps inside PostgreSQL, preserving microseconds instead of round-tripping the approval time through a JavaScript Date. Revoked or subsequently changed parent links remain invalid.

Use the same prerequisites as the original integration script. It reads the deployed schema rather than applying migrations in a long-running transaction. Email/password registration is covered; Google authentication and delivery through WhatsApp are not automated. The browser check validates the WhatsApp invitation content but sends no message. Phone checks are emulated Chrome viewports, not physical iOS/Android devices.

## Google-registration coverage

Set `TEST_GOOGLE_FLOW=1` when running the new-account browser script to exercise Google-created accounts. The isolated test replaces only the external Google provider boundary with a verified profile fixture; it uses the actual GoogleStrategy validation, AuthService account creation, callback redirect, `/auth/me` JWT validation, frontend callback processing, and the full parent/coach approval workflow. The complete 390px/320px journey passed, including checking that password login is disabled for the new Google account. This is not evidence of live Google consent or authorization-code exchange; those require a separate interactive check.

The frontend callback regression also verifies that the login fragment is removed and the athlete returns to the saved invitation rather than the dashboard. No production application changes were needed for this controlled Google path.

## Live Google invitation check

The interactive production check also passed with a previously unregistered Google athlete account. The user completed Google sign-in and entered the athlete's correct birth date manually. Google returned the athlete to the original invitation. The parent requested a link, the athlete accepted it, the parent approved team participation, and the coach confirmed the player. The athlete's Connections page then displayed the confirmed coach and team.

The live backend checks rejected approval without the parent link and coach confirmation before parent approval. No roster access was granted before coach confirmation; the final roster contained the athlete exactly once. Parent and coach review dialogs were inspected at 320px and 390px. These are Chrome mobile emulation checks, not physical-device tests, and no WhatsApp message was sent.

After verification, the temporary team, invitation, roster association and test parent link were removed. A separate database check confirmed cleanup and that the Google athlete account and correct birth date were retained. The focused frontend callback/invitation suites passed (12 tests), as did the backend Google/auth suites (19 tests). No additional production application changes were required.
