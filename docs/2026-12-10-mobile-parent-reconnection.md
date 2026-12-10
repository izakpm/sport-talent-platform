# Mobile parent reconnection — 10 December 2026

## Live result

Passed against the deployed frontend, Vercel API and Supabase after correcting an approval response bug.

The test used a temporary independent athlete, an approved view-only parent link, and a separate managed sibling with its own team. It removed the first link through My children, sent a new request through the mobile Link an existing athlete form, and approved it through the athlete's mobile Connections page.

- Removal revoked access and cleared the open parent profile and calendar pages.
- Attempting to approve the revoked link before sending a fresh request returned HTTP 404.
- The new request changed the relationship to pending, without creating a duplicate link.
- While pending, the parent saw Awaiting athlete approval rather than the child's name/photo. Profile, calendar, matches, feed and availability reads remained blocked with HTTP 403.
- The parent could not self-approve (403), and a different athlete could not approve the request (404). The request remained pending after both attempts.
- The correct athlete approved through the mobile UI. Only then did the parent regain profile, calendar, match, feed and availability reads.
- Reconnection preserved view-only permissions: the parent still could not edit the athlete's availability.
- The parent's child list, profile and calendar refreshed correctly; access remained available after reload.
- Full before/after database comparisons found no changes to either child's user/profile data, teams, roster links, sessions, attendance or existing availability. The sibling's guardian link also remained unchanged.
- The athlete's verified attendance remained visible. The parent could still update the managed sibling's availability, and its coach saw the new response.

## Fix and validation

The approval endpoint returned success for an unavailable request because it treated TypeORM's raw UPDATE result as an ordinary array of returned rows. No access was granted by the failed update, but the success response was misleading. The query now uses a CTE/SELECT so an empty result correctly produces HTTP 404.

Application commit `52bb763` deployed successfully to both Vercel projects. All 69 guardian-related tests and the backend build passed. The complete live mobile test exited with code 0 after deployment.

## Repeatability and limits

Run `backend/test/mobile-parent-reconnect.live.cjs` from the repository root with `RUN_LIVE_PARENT_RECONNECT_TEST=1`, `PUPPETEER_MODULE` and `CHROME_PATH`. It reads private settings from `.vercel/backend-production.env`.

Link removal, new request, athlete approval and parent page refreshes use the mobile UI. Fixture setup and access/data comparisons use the API/database. Screenshots and overflow checks cover 320px and 390px Chrome mobile emulation, not physical phones.

Temporary children, guardian links, second coach, teams, sessions, attendance, roster links, posts and availability were cleaned up. Existing family relationships were not changed.
