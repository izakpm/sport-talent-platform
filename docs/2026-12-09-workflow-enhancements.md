# Session planning and organisation connections

## Delivered behaviour

- Athletes open a team session in Calendar and respond Going, Maybe or Can’t attend, with an optional 300-character note for their coach.
- Parents can respond from their family calendar for managed children. Older linked athletes remain read-only; the parent can see their response.
- Coaches open a scheduled session and choose Availability to see active players, counts, notes and parent responses. Refresh updates the list.
- Changing the session date or start time requires a new response. Cancelled, started and archived-team sessions cannot receive responses. Availability never creates attendance, training hours or badges.
- Athlete, parent and coach calendars can download the events matching their filters as an .ics file. School Fixtures has the same option. These are one-time copies, not subscriptions. Timed sessions use UTC; fixtures without times are all-day entries labelled time to be confirmed. Cancelled events retain their cancellation status when included by the filters.
- School/club administrators can invite an existing registered coach by email from Coaches. The invitation is delivered in-app, expires after 14 days and appears in the coach’s Connections and notification bell. No external email or WhatsApp is sent.
- Acceptance adds the coach to the organisation directory. Revoke removes only the membership created by that invitation, and only while it remains a coach membership. It does not remove private teams or parent approvals.
- Demonstration school accounts cannot invite or remove coaches. A real organisation requires an existing OWNER, ADMIN or SCHOOL_ADMIN membership. Self-reported affiliations do not grant administration or roster access.
- Fixed the roster’s “Keep adding players” workflow so the manual-entry form remains open after saving.

## Deployment

Apply these additive migrations before deploying the API:

1. `docs/sql/session-availability.sql`
2. `docs/sql/organisation-coach-invitations.sql`

Both tables have row-level security and deny direct access to anonymous/authenticated browser roles. The trusted API checks team membership, current guardian permissions and organisation roles.

## Verification

The full baseline suites were repaired without removing test cases: browser API mocks, current Add player navigation, dependency mocks for generated Nest construction tests, and unsupported Testing Library option types. Full run: 354 backend tests and 247 frontend tests passed. These include behavioural tests for guardian delegation, availability access control, school invitation permissions and calendar escaping/time handling. Construction-only tests remain smoke tests, not integration coverage.

`node backend/test/enhancements.integration.cjs` from the repository root runs the real Supabase workflows inside a transaction and rolls back all changes. It expects the private `.vercel/backend-production.env` file and the existing test accounts. Run `npm run build --prefix backend` first. Credentials are never printed. Do not run this script against an unrelated database.

Additional browser checks exercised the actual Nest JWT guard and guardian delegation against that transaction: athlete response, parent update, coach visibility, school invitation acceptance and 1440px/390px/320px layouts. No test teams, sessions, approvals or organisation memberships were retained.

Calendar serialization follows [RFC 5545](https://datatracker.ietf.org/doc/html/rfc5545): escaped text, UTF-8 line folding, CRLF, stable event identifiers and exclusive all-day end dates.
