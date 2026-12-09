# Workflow review — 9 December 2026, round 2

## Changes

- Parents can accept or decline personal session invitations for managed children in the family calendar. Pending invitations also appear in notifications. View-only and revoked guardian links cannot respond.
- Parents can request attendance verification directly from the family attendance list.
- Athlete and family attendance support historical months. Athletes retain access to their own recorded attendance after leaving a team, without gaining access to its current roster or feed.
- Coaches can select eligible players and confirm attendance together. The operation validates the full selection and saves atomically; existing attendance decisions and QR check-ins are protected from bulk overwrites.
- Schools can assign connected coaches to school teams. Coaches see these assignments in Connections. Assignments use organisation membership and do not grant private team access or bypass parent approvals. Removing membership removes its assignments.

## Database

Apply `docs/sql/school-team-coaches.sql` before deploying the API. This adds an RLS-enabled assignment table; it does not modify existing sporting records. Demo school accounts remain read-only.

## Validation

- Full automated suites: 359 backend tests and 250 frontend tests passed.
- Backend and frontend production builds checked; targeted attendance and invitation tests rerun after final refinements.
- Real Supabase integration tests cover assignments and revocation, atomic attendance updates, historical attendance, managed-parent invitations, notifications and access restrictions. Test writes are rolled back.
- Chrome journeys through the actual Nest API and Supabase cover parent acceptance and attendance requests, coach bulk attendance, historical athlete attendance, school coach assignment and coach visibility. Layouts checked at 1440px, 390px and 320px.
- Production checks are read-only, apart from normal test-account sign-in. This review covers these workflows and the automated regression suite, not every possible manual interaction on the platform.
