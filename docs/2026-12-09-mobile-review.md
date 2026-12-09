# Mobile workflow review — 9 December 2026

## Improvements

- All four profile menus use a compact, expandable two-column menu on phones. The current page remains visible on the menu button; selecting a page closes the menu. Desktop navigation remains unchanged.
- Shared dialogs retain their title and close control while the form body scrolls. Background scrolling is locked and restored on close, field text is 16px on phones, paired fields stack vertically, and action controls have larger touch targets. Form action rows stay accessible near the bottom.
- Athlete calendars retain the compact month view, with a full-size planning button in the selected-day panel instead of tiny mobile plus buttons.
- Family calendars fit the phone width. Tapping a day filters the session list, with a whole-month reset. Changing months clears the day filter.
- Coaches can jump directly to a month and use an accessible add-session action near the bottom of the schedule.

## Verification

- Frontend regression suite: 55 suites, 253 tests passed. Production build passed.
- Real Nest API and Supabase browser checks use transaction rollback for temporary data. Coverage includes parent invitation acceptance, day filtering, inline attendance requests, coach bulk attendance, historical attendance, school lead-coach assignments, athlete personal-session creation and school profile saving.
- Browser layouts checked at 320px, 390px and 1440px. Phone tests check menu expansion and horizontal overflow.
- These are Chrome viewport checks, not physical iPhone/Safari or Android keyboard tests. No database migration or backend API change is needed.
