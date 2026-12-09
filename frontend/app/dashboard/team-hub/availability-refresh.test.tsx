import { act, fireEvent, render, screen } from "@testing-library/react";
import SessionAvailability from "./SessionAvailability";
import { fetchWithAuth } from "../../lib/api";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
const api = jest.mocked(fetchWithAuth),
  ok = (d: unknown) => ({ ok: true, json: async () => d }) as Response;
const data = (status = "going", note = "Original note") => ({
  can_respond: true,
  response: { status, note },
  players: [],
  counts: {},
});
beforeEach(() => {
  api.mockReset();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());
it.each([true, false])(
  "refreshes an open observer panel (coach=%s)",
  async (coach) => {
    let changed = false;
    api.mockImplementation(async () =>
      ok(
        coach
          ? {
              players: [
                {
                  id: "p",
                  first_name: "Junior",
                  last_name: "Test",
                  status: changed ? "unavailable" : "going",
                  note: changed ? "Cannot travel" : "Original note",
                },
              ],
              counts: { going: changed ? 0 : 1, unavailable: changed ? 1 : 0 },
            }
          : data(
              changed ? "unavailable" : "going",
              changed ? "Cannot travel" : "Original note",
            ),
      ),
    );
    render(
      <SessionAvailability sessionId="s" coach={coach} readOnly={!coach} />,
    );
    await screen.findByText("Original note");
    changed = true;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(15000);
    });
    expect(screen.getByText("Cannot travel")).toBeInTheDocument();
  },
);
it("keeps unsaved choices and notes while refreshing the recorded response", async () => {
  api.mockResolvedValue(ok(data()));
  render(<SessionAvailability sessionId="s" />);
  await screen.findByText("Going", { selector: "strong" });
  fireEvent.change(screen.getByLabelText("Will you attend?"), {
    target: { value: "maybe" },
  });
  fireEvent.change(screen.getByLabelText(/Note for the coach/), {
    target: { value: "Waiting for transport" },
  });
  api.mockResolvedValue(ok(data("unavailable", "A newer stored note")));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(15000);
  });
  expect(
    screen.getByText("Can’t attend", { selector: "strong" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Will you attend?")).toHaveValue("maybe");
  expect(screen.getByLabelText(/Note for the coach/)).toHaveValue(
    "Waiting for transport",
  );
});
it("does not let a delayed read overwrite a just-saved response", async () => {
  api.mockResolvedValueOnce(ok(data()));
  render(<SessionAvailability sessionId="s" />);
  await screen.findByText("Going", { selector: "strong" });
  let resolve!: (r: Response) => void;
  api.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await act(async () => {
    await jest.advanceTimersByTimeAsync(15000);
  });
  fireEvent.change(screen.getByLabelText("Will you attend?"), {
    target: { value: "unavailable" },
  });
  api.mockResolvedValueOnce(ok(data("unavailable")));
  fireEvent.click(screen.getByRole("button", { name: "Save availability" }));
  await screen.findByText(/Availability saved/);
  await act(async () => {
    resolve(ok(data("going")));
  });
  expect(
    screen.getByText("Can’t attend", { selector: "strong" }),
  ).toBeInTheDocument();
});
