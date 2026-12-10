# Mobile parent link removal — 10 December 2026

## Result

Passed against the deployed frontend, Vercel API and Supabase after a backend fix.

The test used two fictional children under the existing test parent: an independently signed-in athlete with a view-only link and a managed sibling. Each had a separate team, session and availability record. The athlete also had verified historical attendance. Existing real family links were not changed.

The parent removed the temporary athlete's link through My children on mobile.

- The link became revoked and the child disappeared from the parent's child list.
- Previously successful reads of profile, calendar, teams, matches, feed, affiliations and availability returned HTTP 403 using the removed child's ID. Availability writes were also denied.
- Open calendar and profile pages cleared the child's data and showed Child no longer available. Reloading the old URLs did not restore access.
- Full database snapshots of both children's user/profile records, team memberships, sessions, attendance and availability remained unchanged by unlinking. The sibling's guardian link also remained unchanged.
- The athlete's own signed-in account retained access to its profile, upcoming session and verified attendance history.
- The parent could still open the sibling's session and save a Maybe response; the sibling's coach saw the updated count.
- A valid managed-child sharing-code request returned a code and expiry. Requests for unavailable child links and attempts to remove a managed child through the view-link endpoint were rejected.

## Fix deployed

The sharing-code endpoint incorrectly returned success for a revoked or non-managed relationship even though no code was persisted. The link-removal endpoint had the same result-handling problem for unavailable links. TypeORM's raw UPDATE result shape was being treated as an ordinary list of returned rows.

Both queries now return rows through a CTE/SELECT, so an empty result correctly produces HTTP 404 and valid code creation includes its expiry. Existing access guards already denied child data; this fix addresses false success responses rather than a demonstrated data-access bypass.

Application commit: `3fb9214`. Frontend and API Vercel deployments completed successfully. All 69 guardian-related tests and the backend build passed.

## Repeatability and limits

Run `backend/test/mobile-parent-unlink.live.cjs` from the repository root with `RUN_LIVE_PARENT_UNLINK_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. Private settings are read from `.vercel/backend-production.env`.

Removal and calendar/profile checks use the mobile UI. Fixture setup and data/access comparisons use the live API/database. Width and screenshot checks cover 320px and 390px Chrome mobile emulation, not physical phones. The runner was corrected to focus background tabs for browser polling and interaction; the final successful run included explicitly focusing the sibling calendar, which is now built into the script.

The final live run exited with code 0. Temporary children, guardian links, coach, teams, sessions, attendance, posts, roster links and availability responses were cleaned up, including after earlier test failures.

This tests removing a view-only link to an independent athlete. It deliberately does not detach a managed child who has no independent login.
