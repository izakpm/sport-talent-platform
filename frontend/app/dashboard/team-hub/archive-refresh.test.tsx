import { act, fireEvent, render, screen, within } from "@testing-library/react";
import AthleteCalendar from "../athlete/calendar/AthleteCalendar";
import { FamilyContent } from "../parents/FamilyWorkspace";
import { hub } from "./api";
import { fetchWithAuth } from "../../lib/api";
import { todayDate } from "../coaches/planning";
jest.mock("./api", () => ({ hub: jest.fn() }));
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
const child = {
  id: "child",
  link_id: "link",
  first_name: "Junior",
  last_name: "Test",
  mode: "view",
  status: "accepted",
};
const event = {
  id: "session",
  team_id: "team",
  team_name: "First XV",
  title: "Training",
  kind: "practice",
  date: todayDate(),
  start_time: "16:00",
  end_time: "17:00",
  starts_at: todayDate() + "T14:00:00Z",
  ends_at: todayDate() + "T15:00:00Z",
  timezone: "Africa/Johannesburg",
  venue: "Field A",
  notes: "",
  source: "team",
  cancelled: false,
};
afterEach(() => jest.restoreAllMocks());
it.each(["athlete", "parent"])(
  "shows archive status and closes availability in an open %s session",
  async (role) => {
    sessionStorage.clear();
    localStorage.setItem(
      "user",
      JSON.stringify({
        id: "user",
        role: role === "parent" ? "GUARDIAN" : "ATHLETE",
      }),
    );
    let changed = false;
    const session = () => ({
      ...event,
      ...(changed
        ? {
            team_archived_at: "2026-12-10T08:00:00Z",
          }
        : {}),
    });
    jest
      .mocked(hub)
      .mockImplementation(async (path) =>
        path.startsWith("/calendar?")
          ? [session()]
          : path === "/teams"
            ? [{ id: "team", name: "First XV" }]
            : [],
      );
    jest.mocked(fetchWithAuth).mockImplementation(
      async (path) =>
        ({
          ok: true,
          json: async () =>
            path === "/guardian/children"
              ? [child]
              : String(path).includes("/calendar?")
                ? [session()]
                : String(path).endsWith("/availability")
                  ? {
                      can_respond: true,
                      response: {
                        status: changed ? "needs_confirmation" : "going",
                      },
                      players: [],
                    }
                  : [],
        }) as Response,
    );
    const timers = jest.spyOn(global, "setInterval");
    render(
      role === "parent" ? (
        <FamilyContent section="calendar" />
      ) : (
        <AthleteCalendar />
      ),
    );
    fireEvent.click(
      (await screen.findAllByRole("button", { name: /Training/ }))[0],
    );
    await within(screen.getByRole("dialog")).findByText("Going", {
      selector: "strong",
    });
    changed = true;
    await act(async () => {
      for (const [fn, ms] of timers.mock.calls)
        if (ms === 60000) await (fn as () => Promise<void>)();
    });
    expect(screen.getByRole("dialog")).toHaveTextContent("Team archived");
    expect(
      within(screen.getByRole("dialog")).queryByRole("combobox"),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("dialog")).queryByRole("button", {
        name: "Save availability",
      }),
    ).not.toBeInTheDocument();
  },
);
