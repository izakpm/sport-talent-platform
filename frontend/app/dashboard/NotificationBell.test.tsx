import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import NotificationBell from "./NotificationBell";
import { fetchWithAuth } from "../lib/api";
const push = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/parents",
  useRouter: () => ({ push }),
}));
jest.mock("../lib/api", () => ({ fetchWithAuth: jest.fn() }));
const api = fetchWithAuth as jest.Mock;
const items = [
  {
    id: "team:1",
    title: "Approve team invitation",
    detail: "Izak · U16",
    href: "/dashboard/parents/connections?child=#team-approvals",
    action: true,
    count: 1,
    read: false,
  },
  {
    id: "post:1",
    title: "Bring your boots",
    detail: "U16",
    href: "/dashboard/parents/feed?child=",
    action: false,
    count: 1,
    read: false,
  },
];
beforeEach(() => {
  api.mockReset();
  push.mockReset();
  api.mockResolvedValue({ ok: true, json: async () => ({ items, count: 2 }) });
});
it("routes approvals without approving or dismissing them", async () => {
  render(<NotificationBell />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Notifications, 2 need attention",
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /Approve team invitation/ }),
  );
  expect(push).toHaveBeenCalledWith(items[0].href);
  expect(api.mock.calls.some(([, o]) => o?.method === "POST")).toBe(false);
});
it("marks only team messages as read", async () => {
  render(<NotificationBell />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Notifications, 2 need attention",
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Mark team updates as read" }),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/notifications/read",
      expect.objectContaining({ body: JSON.stringify({ ids: ["post:1"] }) }),
    ),
  );
});
it("closes with Escape and returns focus to the bell", async () => {
  render(<NotificationBell />);
  const bell = await screen.findByRole("button", {
    name: "Notifications, 2 need attention",
  });
  fireEvent.click(bell);
  await screen.findByRole("region", { name: "Notifications" });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(
    screen.queryByRole("region", { name: "Notifications" }),
  ).not.toBeInTheDocument();
  expect(bell).toHaveFocus();
});
