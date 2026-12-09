import { act, fireEvent, render, screen } from "@testing-library/react";
import { FamilyContent } from "./FamilyWorkspace";
import { fetchWithAuth } from "../../lib/api";
import { todayDate } from "../coaches/planning";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("../team-hub/SessionAvailability", () => ({
  __esModule: true,
  default: () => <div>Availability controls</div>,
}));
const api = jest.mocked(fetchWithAuth);
const child = {
  id: "child",
  link_id: "link",
  first_name: "Junior",
  last_name: "Test",
  mode: "view",
  status: "accepted",
};
const session = {
  id: "session",
  title: "Team practice",
  date: todayDate(),
  start_time: "16:00",
  end_time: "17:00",
  starts_at: todayDate() + "T14:00:00Z",
  ends_at: todayDate() + "T15:00:00Z",
  timezone: "Africa/Johannesburg",
  kind: "practice",
  source: "team",
  cancelled: false,
};
const ok = (data: unknown) =>
  ({ ok: true, json: async () => data }) as Response;
afterEach(() => jest.restoreAllMocks());
it("updates open session details after cancellation and removes them when access is revoked", async () => {
  localStorage.setItem(
    "user",
    JSON.stringify({ id: "parent", role: "GUARDIAN" }),
  );
  sessionStorage.clear();
  let cancelled = false,
    linked = true;
  api.mockImplementation(async (path) =>
    path === "/guardian/children"
      ? ok(linked ? [child] : [])
      : String(path).includes("/calendar?")
        ? ok([{ ...session, cancelled }])
        : ok([]),
  );
  const intervals = jest.spyOn(global, "setInterval");
  render(<FamilyContent section="calendar" />);
  fireEvent.click(
    (await screen.findAllByRole("button", { name: /Team practice/ }))[0],
  );
  expect(screen.getByRole("dialog")).not.toHaveTextContent(
    "This session has been cancelled.",
  );
  const refresh = intervals.mock.calls.find(
    ([, delay]) => delay === 60000,
  )![0] as () => Promise<void>;
  cancelled = true;
  await act(async () => {
    await refresh();
  });
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "This session has been cancelled.",
  );
  expect(screen.queryByText("Availability controls")).not.toBeInTheDocument();
  linked = false;
  await act(async () => {
    await refresh();
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
