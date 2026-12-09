import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import CoachWorkspace from "./CoachWorkspace";
import {
  calendarDays,
  recurrenceCount,
  shiftMonth,
  todayDate,
} from "./planning";
import { fetchWithAuth } from "../../lib/api";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
const request = jest.mocked(fetchWithAuth);
const team = {
  id: "team-1",
  name: "First XV",
  age_group: "U18",
  venue: "Main field",
  sport: "Rugby",
  timezone: "Africa/Johannesburg",
};
it("confirms archiving, separates archived teams, and restores the same team", async () => {
  let archived: string | null = null;
  request.mockImplementation(async (path, options) => {
    if (path.endsWith("/archive"))
      archived = JSON.parse(options!.body as string).archived
        ? "2026-12-02"
        : null;
    return {
      ok: true,
      json: async () =>
        path.endsWith("/archive")
          ? { ...team, archived_at: archived }
          : path.split("?")[0].endsWith("/teams")
            ? [{ ...team, archived_at: archived }]
            : [],
    } as Response;
  });
  render(<CoachWorkspace mode="teams" />);
  fireEvent.click(await screen.findByRole("button", { name: "Archive team" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
  );
  expect(request.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Archive team" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Archive team",
    }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "First XV" }),
    ).not.toBeInTheDocument(),
  );
  fireEvent.change(screen.getByLabelText("Show teams"), {
    target: { value: "archived" },
  });
  expect(
    await screen.findByRole("heading", { name: "First XV" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View roster" })).toHaveAttribute(
    "href",
    "/dashboard/coaches/teams/team-1",
  );
  fireEvent.click(screen.getByRole("button", { name: "Restore team" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Restore team",
    }),
  );
  await screen.findByRole("heading", { name: "No archived teams" });
  fireEvent.change(screen.getByLabelText("Show teams"), {
    target: { value: "active" },
  });
  expect(
    await screen.findByRole("heading", { name: "First XV" }),
  ).toBeInTheDocument();
});
beforeEach(() => {
  request.mockReset();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  request.mockImplementation(
    async (path) =>
      ({
        ok: true,
        json: async () => (path.split("?")[0].endsWith("/teams") ? [team] : []),
      }) as Response,
  );
});
it("lays out leap February Monday-first and crosses year boundaries", () => {
  const days = calendarDays("2028-02");
  expect(days[0]).toBeNull();
  expect(days[1]).toBe("2028-02-01");
  expect(days.filter(Boolean)).toHaveLength(29);
  expect(days.length % 7).toBe(0);
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(recurrenceCount("2026-11-01", "2026-11-30", [1, 3])).toBe(9);
});
it("filters both schedule views and defaults new sessions to the selected team", async () => {
  const secondTeam = {
    ...team,
    id: "team-2",
    name: "Second XV",
    age_group: "U16",
  };
  const sessions = [team, secondTeam].map((t, i) => ({
    id: `session-${i}`,
    team_id: t.id,
    team_name: t.name,
    title: `${t.name} practice`,
    kind: "practice",
    date: todayDate(),
    start_time: "16:00",
    end_time: "17:30",
    venue: "Main field",
    notes: "",
  }));
  request.mockImplementation(
    async (path) =>
      ({
        ok: true,
        json: async () =>
          path.split("?")[0].endsWith("/teams") ? [team, secondTeam] : sessions,
      }) as Response,
  );
  render(<CoachWorkspace mode="schedule" />);
  const filter = await screen.findByRole("combobox", {
    name: "Show schedule for",
  });
  expect(screen.getAllByText("First XV practice").length).toBeGreaterThan(0);
  fireEvent.change(filter, { target: { value: secondTeam.id } });
  expect(screen.queryByText("First XV practice")).not.toBeInTheDocument();
  expect(screen.getAllByText("Second XV practice").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Agenda" }));
  expect(screen.queryByText("First XV practice")).not.toBeInTheDocument();
  expect(screen.getByText("Second XV practice")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Add session" }));
  expect(within(screen.getByRole("dialog")).getByLabelText("Team")).toHaveValue(
    secondTeam.id,
  );
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
  );
  fireEvent.change(filter, { target: { value: "all" } });
  expect(screen.getByText("First XV practice")).toBeInTheDocument();
  expect(screen.getByText("Second XV practice")).toBeInTheDocument();
});
it("creates a team and refreshes the persisted team list", async () => {
  let saved = false;
  request.mockImplementation(async (path, options) => {
    if (path === "/sports")
      return {
        ok: true,
        json: async () => [{ id: "hockey", name: "Hockey" }],
      } as Response;
    if (options?.method === "POST") {
      saved = true;
      return { ok: true, json: async () => team } as Response;
    }
    return {
      ok: true,
      json: async () =>
        path.split("?")[0].endsWith("/teams") && saved ? [team] : [],
    } as Response;
  });
  render(<CoachWorkspace mode="teams" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Create your first team" }),
  );
  const dialog = screen.getByRole("dialog");
  await within(dialog).findByRole("option", { name: "Hockey" });
  fireEvent.change(within(dialog).getByLabelText("Sport"), {
    target: { value: "Hockey" },
  });
  fireEvent.change(within(dialog).getByLabelText("Team name"), {
    target: { value: "First XV" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
  expect(
    await screen.findByRole("heading", { name: "First XV" }),
  ).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(
    "/coach-planning/teams",
    expect.objectContaining({ method: "POST" }),
  );
  const submitted = request.mock.calls.find(
    ([, options]) => options?.method === "POST",
  );
  expect(JSON.parse(submitted![1].body)).toMatchObject({ sport: "Hockey" });
});
it("sends weekly recurrence and keeps the form open on a conflict", async () => {
  request.mockImplementation(
    async (path, options) =>
      ({
        ok: !options?.method,
        json: async () =>
          options?.method
            ? { message: "This team already has a session at that time." }
            : path.split("?")[0].endsWith("/teams")
              ? [team]
              : [],
      }) as Response,
  );
  render(<CoachWorkspace mode="schedule" />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Add session" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Add session" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByLabelText(/Repeat weekly/));
  fireEvent.change(within(dialog).getByLabelText("Start date"), {
    target: { value: "2026-11-01" },
  });
  fireEvent.change(within(dialog).getByLabelText("Repeat until"), {
    target: { value: "2026-11-30" },
  });
  fireEvent.submit(
    within(dialog).getByLabelText("Session title").closest("form")!,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "already has a session",
  );
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  const call = request.mock.calls.find(
    ([, options]) => options?.method === "POST",
  );
  expect(JSON.parse(call![1].body).repeat.until).toBe("2026-11-30");
});
it("keeps repeat defaults aligned with a changed date but preserves explicit choices", async () => {
  render(<CoachWorkspace mode="schedule" />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Add session" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Add session" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Date"), {
    target: { value: "2026-12-07" },
  });
  fireEvent.click(dialog.getByLabelText(/Repeat weekly/));
  expect(dialog.getByRole("button", { name: "Mon" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(dialog.getByLabelText("Repeat until")).toHaveValue("2026-12-31");
  fireEvent.click(dialog.getByRole("button", { name: "Wed" }));
  fireEvent.change(dialog.getByLabelText("Repeat until"), {
    target: { value: "2027-01-20" },
  });
  fireEvent.change(dialog.getByLabelText("Start date"), {
    target: { value: "2027-01-05" },
  });
  expect(dialog.getByRole("button", { name: "Mon" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(dialog.getByRole("button", { name: "Wed" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(dialog.getByLabelText("Repeat until")).toHaveValue("2027-01-20");
});

it("refreshes cancelled sessions without losing a coach's unsaved session draft", async () => {
  jest.useFakeTimers();
  try {
    let cancelled = false;
    request.mockImplementation(
      async (path) =>
        ({
          ok: true,
          json: async () =>
            path.split("?")[0].endsWith("/teams")
              ? [team]
              : [
                  {
                    id: "refresh-session",
                    team_id: team.id,
                    team_name: team.name,
                    title: "Refresh practice",
                    kind: "practice",
                    date: todayDate(),
                    start_time: "16:00",
                    end_time: "17:00",
                    venue: "Field",
                    notes: "",
                    cancelled,
                  },
                ],
        }) as Response,
    );
    render(<CoachWorkspace mode="schedule" />);
    await screen.findAllByText("Refresh practice");
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    fireEvent.change(screen.getByLabelText("Session title"), {
      target: { value: "Unsaved coach draft" },
    });
    cancelled = true;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60000);
    });
    expect(
      screen.getAllByText("Cancelled · Refresh practice").length,
    ).toBeGreaterThan(0);
    expect(screen.getByLabelText("Session title")).toHaveValue(
      "Unsaved coach draft",
    );
  } finally {
    jest.useRealTimers();
  }
});
