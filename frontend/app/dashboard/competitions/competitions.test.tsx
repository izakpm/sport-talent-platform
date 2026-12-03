import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import CompetitionPage from "./CompetitionPage";
import CompetitionAdmin from "./CompetitionAdmin";
import CompetitionNavigation from "./CompetitionNavigation";
import { api } from "./api";
jest.mock("./api", () => ({ ...jest.requireActual("./api"), api: jest.fn() }));
jest.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/fixtures",
}));
const group = {
  id: "g",
  name: "Noordvaal",
  season: 2026,
  sport: "Rugby",
  sport_id: "s",
  division: "plaat",
  category: "U15A",
  version: 1,
  rules: { win: 4, draw: 2, loss: 0, confirmed: false },
  has_standings: false,
};
const teams = [
  {
    id: "a",
    name: "U15A",
    organisation: "Montana",
    organisation_id: "school-a",
    group_ids: ["g"],
  },
  {
    id: "b",
    name: "U15A",
    organisation: "Nelspruit",
    organisation_id: "school-b",
    group_ids: ["g"],
  },
];
const catalog = {
  can_manage: false,
  groups: [group],
  teams,
  sports: [{ id: "s", name: "Rugby" }],
  organisations: [
    { id: "school-a", name: "Montana" },
    { id: "school-b", name: "Nelspruit" },
  ],
};
beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/dashboard/fixtures");
});
it("filters fixtures by school, sport and season and remembers the selection", async () => {
  (api as jest.Mock).mockImplementation(async (path: string) =>
    path === "catalog"
      ? catalog
      : {
          fixtures: [],
          total: 0,
          pages: 1,
          summary: { total: 0, results: 0, upcoming: 0, schools: 0 },
        },
  );
  render(<CompetitionPage view="fixtures" />);
  await screen.findByLabelText("School or club");
  fireEvent.change(screen.getByLabelText("School or club"), {
    target: { value: "school-a" },
  });
  await waitFor(() =>
    expect(api).toHaveBeenLastCalledWith(
      expect.stringContaining("organisation_id=school-a"),
    ),
  );
  expect(
    screen.getByText("No upcoming games match these filters."),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Results" }));
  await waitFor(() =>
    expect(api).toHaveBeenLastCalledWith(
      expect.stringContaining("status=results"),
    ),
  );
  expect(
    JSON.parse(localStorage.getItem("competition-filters:undefined")!)
      .organisation_id,
  ).toBe("school-a");
});
it("retains the opposition in a school-filtered log and shows publication context", async () => {
  window.history.replaceState(
    null,
    "",
    "/dashboard/logs?organisation_id=school-a",
  );
  (api as jest.Mock).mockImplementation(async (path: string) =>
    path === "catalog"
      ? catalog
      : {
          logs: [
            {
              ...group,
              standings_published_at: "2026-08-22T12:00:00Z",
              needs_review: true,
              data: {
                basis: "provisional",
                source_label: "Published results",
                note: "Review pending",
                rows: teams.map((team, i) => ({
                  team_id: team.id,
                  team,
                  position: i + 1,
                  played: 1,
                  won: 1 - i,
                  drawn: 0,
                  lost: i,
                  points_for: 20,
                  points_against: 14,
                  difference: 6,
                  bonus: 0,
                  adjustment: 0,
                  points: 4 - i * 4,
                })),
              },
            },
          ],
        },
  );
  render(<CompetitionPage view="logs" />);
  await screen.findByText("Provisional");
  expect(
    screen.getByRole("rowheader", { name: /Montana/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("rowheader", { name: /Nelspruit/ }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Match records have changed/)).toBeInTheDocument();
});
it("does not expose admin controls when management access is refused", async () => {
  (api as jest.Mock).mockRejectedValue(
    new Error("Competition administrator access is required."),
  );
  render(<CompetitionAdmin />);
  expect(await screen.findByRole("alert")).toHaveTextContent("administrator");
  expect(
    screen.queryByRole("button", { name: "New competition" }),
  ).not.toBeInTheDocument();
});
it("does not allow provisional calculation until competition rules are confirmed", async () => {
  (api as jest.Mock).mockImplementation(async (path: string) =>
    path === "catalog?admin=true"
      ? { ...catalog, can_manage: true }
      : { fixtures: [], pages: 1 },
  );
  render(<CompetitionAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: "Standings" }));
  expect(
    screen.getByRole("button", { name: "Calculate provisional draft" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Publish saved standings" }),
  ).toBeDisabled();
});
it("shows shared navigation to readers and admin management only with permission", async () => {
  (api as jest.Mock).mockResolvedValue({ can_manage: false });
  const { unmount } = render(<CompetitionNavigation />);
  expect(screen.getByRole("link", { name: "Fixtures" })).toHaveAttribute(
    "href",
    "/dashboard/fixtures",
  );
  expect(screen.getByRole("link", { name: "Logs" })).toHaveAttribute(
    "href",
    "/dashboard/logs",
  );
  expect(
    screen.queryByRole("link", { name: "Manage competitions" }),
  ).not.toBeInTheDocument();
  unmount();
  (api as jest.Mock).mockResolvedValue({ can_manage: true });
  render(<CompetitionNavigation />);
  expect(
    await screen.findByRole("link", { name: "Manage competitions" }),
  ).toBeInTheDocument();
});
