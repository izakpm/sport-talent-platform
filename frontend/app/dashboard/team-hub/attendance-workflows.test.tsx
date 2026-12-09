import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SessionAttendance from "./SessionAttendance";
import AttendancePage from "./AttendancePage";
import { fetchWithAuth } from "../../lib/api";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
const api = jest.mocked(fetchWithAuth),
  ok = (d: unknown) => ({ ok: true, json: async () => d }) as Response;
beforeEach(() => api.mockReset());
it("requires explicit selection and confirmation, excluding existing QR attendance", async () => {
  const event = {
    id: "e",
    starts_at: "2020-01-01",
    ends_at: "2020-01-02",
    title: "Practice",
    cancelled: false,
  };
  api.mockImplementation(async (_p, o) =>
    ok(
      o?.method
        ? { count: 1 }
        : {
            event,
            players: [
              {
                id: "a",
                first_name: "Izak",
                last_name: "Meyer",
                player_status: "active",
                status: "pending",
              },
              {
                id: "b",
                first_name: "Already",
                last_name: "Checked in",
                player_status: "active",
                status: "verified",
                method: "qr",
              },
            ],
          },
    ),
  );
  render(<SessionAttendance sessionId="e" />);
  fireEvent.click(await screen.findByLabelText("Select Izak Meyer"));
  expect(
    screen.queryByLabelText("Select Already Checked in"),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Mark selected attended (1)" }),
  );
  expect(api.mock.calls.some(([, o]) => o?.method === "POST")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Confirm attendance" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/team-hub/sessions/e/attendance-batch",
      expect.objectContaining({
        body: JSON.stringify({ player_ids: ["a"], status: "verified" }),
      }),
    ),
  );
});
it("loads the chosen historical month and shows an honest empty filtered result", async () => {
  api.mockImplementation(async (path) =>
    ok(
      path === "/team-hub/teams"
        ? []
        : [
            {
              id: "old",
              team_id: "team",
              team_name: "Old team",
              title: "Old practice",
              attendance_status: "verified",
              date: "2020-01-02",
            },
          ],
    ),
  );
  render(<AttendancePage />);
  await screen.findByText("Old practice");
  fireEvent.change(screen.getByLabelText("Attendance month"), {
    target: { value: "2020-01" },
  });
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/team-hub/sessions?month=2020-01",
      undefined,
    ),
  );
  await screen.findByText("Old practice");
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "pending" },
  });
  expect(
    screen.getByText("No sessions match these filters."),
  ).toBeInTheDocument();
});
