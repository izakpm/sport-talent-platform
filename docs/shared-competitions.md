# Shared competitions: Noordvaal pilot

## Routes and access

- `/dashboard/fixtures`: published fixtures and results for every signed-in profile.
- `/dashboard/logs`: published competition standings, with full opposition tables retained when filtering by school.
- `/dashboard/competitions-admin`: competition administration. Permission is held in `competition_admins`, separate from resource publishing, team ownership and family relationships. The initial authorised account is `izakpm@gmail.com`.
- Legacy school Fixtures and Logs routes redirect to the shared pages.
- This phase does not introduce billing or a subscription restriction.

## Existing data and migration

Apply `docs/sql/shared-competitions.sql` before deploying the updated backend. It retains the existing `school_competition_teams` and `school_competition_fixtures` IDs, and groups existing fixtures by competition, season, sport, division and team category. The 2026 pilot contains 1,186 imported fixtures (1,183 with scores). Existing visible imported records receive an initial published snapshot; no future fixtures, kick-off times or official standings are invented.

Imported matches default to **excluded from calculated logs** because historical records do not reliably identify league versus knockout games. Admins must review stages before enabling calculation, or enter a complete official standings table with its source URL. Default example points rules are unconfirmed and calculation is disabled until reviewed.

Team identity is unique by organisation, name, season and sport. Competition teams refer to the shared organisation directory and remain separate from private coaching rosters, athlete attendance and family permissions.

## Publishing workflow

1. Select or create a competition/season/division/team level.
2. Add participating schools or clubs using the database directory. Team and sport choices use existing tables.
3. Save fixture details as a draft. A completed result requires both scores. Times are optional and displayed as TBC; entered times are SAST.
4. Preview the draft and publish the fixture/result. Editing a published fixture never changes the reader snapshot until publishing. Unpublish retains the draft and audit history.
5. For a calculated log, confirm points rules, classify league matches and capture bonus points per result. Only **published completed league matches** are included. Calculated standings remain provisional and rank by competition points, points difference, then points scored; equal records share ranks. Other official tie-breaks must be entered using the organiser's table.
6. Review all standings rows, save the draft and publish it separately. Official tables require a source URL. Points adjustments require a note; total points are entered inclusive of adjustments and bonuses when editing a table.

Publishing uses optimistic revision checks and transactional group locks. Changes to published fixtures, group membership or rules invalidate an existing standings draft until it is recalculated or reviewed and saved. Published tables display a review notice when fixture publications changed after that table was published.

All changes are recorded in `competition_audit`. The new tables use RLS with no browser-role grants; authenticated server endpoints enforce reading and administrator permissions. Parent competition requests retain the parent's identity, and delegated child requests cannot reach competition admin endpoints.

## Validation

- Unit tests: result validation, points/bonus calculations, excluded games, draws/shared ranks, sources, totals, adjustments, access control, guardian boundaries and UI filtering.
- Isolated Supabase transaction: schema migration, existing-record preservation, draft isolation, fixture/results publication, stale-version rejection, standings publication and unpublishing. Test records roll back.
- Browser: responsive fixtures, standings and admin screens; shared links for athlete, coach, parent and school profiles.

## Deliberately deferred

Subscriptions, organiser integrations, bulk spreadsheet imports, calendar subscriptions, knockout brackets and automated linkage into personal Matches/Calendar. Official points rules and historical standings still require organiser review; the fixture import is not an official table.
