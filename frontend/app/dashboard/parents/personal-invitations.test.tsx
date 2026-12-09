import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SessionInvitations from "../athlete/calendar/SessionInvitations";
import { fetchWithAuth } from "../../lib/api";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
it("answers with the selected child context and the invitation version", async () => {
  const api = jest.mocked(fetchWithAuth);
  api.mockImplementation(
    async (_p, o) =>
      ({
        ok: true,
        json: async () =>
          o?.method
            ? { status: "accepted" }
            : [
                {
                  id: "invite",
                  title: "Kicking session",
                  date: "2090-01-01",
                  starts_at: "2090-01-01T10:00:00Z",
                  start_time: "12:00",
                  end_time: "13:00",
                  invitation_status: "pending",
                  invited_at: "2026-12-09T00:00:00Z",
                },
              ],
      }) as Response,
  );
  render(<SessionInvitations childId="child-one" childName="Anru Meyer" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Accept invitation" }),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/team-hub/personal-sessions/invite/respond",
      expect.objectContaining({
        headers: { "X-Athlete-Id": "child-one" },
        body: JSON.stringify({
          status: "accepted",
          invited_at: "2026-12-09T00:00:00Z",
        }),
      }),
    ),
  );
});
