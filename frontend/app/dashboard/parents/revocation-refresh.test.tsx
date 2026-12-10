import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import ChildrenManager from "./ChildrenManager";
import { FamilyContent } from "./FamilyWorkspace";
import { fetchWithAuth } from "../../lib/api";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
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
const sibling = {
  ...child,
  id: "sibling",
  link_id: "sibling-link",
  first_name: "Senior",
};
const ok = (data: unknown) =>
  ({ ok: true, json: async () => data }) as Response;
beforeEach(() => {
  api.mockReset();
  sessionStorage.clear();
  localStorage.setItem(
    "user",
    JSON.stringify({ id: "parent", role: "GUARDIAN" }),
  );
});
afterEach(() => jest.restoreAllMocks());
it("refreshes child links on return without hiding the unaffected sibling", async () => {
  let linked = true;
  api.mockImplementation(async () => ok(linked ? [child, sibling] : [sibling]));
  render(<ChildrenManager />);
  await screen.findByRole("heading", { name: "Junior Test" });
  linked = false;
  fireEvent.focus(window);
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "Junior Test" }),
    ).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole("heading", { name: "Senior Test" }),
  ).toBeInTheDocument();
});
it("does not restore revoked child data when an older profile refresh finishes", async () => {
  let linked = true,
    hold = false;
  const pending: Array<() => void> = [];
  const profile = { details: {}, sports: [], entries: [] };
  api.mockImplementation(async (path) => {
    if (path === "/guardian/children")
      return ok(linked ? [child, sibling] : [sibling]);
    if (hold)
      return new Promise<Response>((resolve) =>
        pending.push(() => resolve(ok(profile))),
      );
    return ok(profile);
  });
  const intervals = jest.spyOn(global, "setInterval");
  render(<FamilyContent section="profile" />);
  await screen.findByRole("heading", { name: "Junior Test" });
  const refresh = intervals.mock.calls.find(
    ([, ms]) => ms === 60000,
  )![0] as () => Promise<void>;
  const access = intervals.mock.calls.find(
    ([, ms]) => ms === 15000,
  )![0] as () => void;
  hold = true;
  let running!: Promise<void>;
  await act(async () => {
    running = refresh();
  });
  expect(pending).toHaveLength(2);
  linked = false;
  await act(async () => {
    access();
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "Junior Test" }),
    ).not.toBeInTheDocument(),
  );
  await act(async () => {
    pending.forEach((resolve) => resolve());
    await running;
  });
  expect(
    screen.queryByRole("heading", { name: "Junior Test" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Senior Test" }),
  ).toBeInTheDocument();
});
