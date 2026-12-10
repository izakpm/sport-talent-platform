import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import TeamInvitations from "./TeamInvitations";
import { fetchWithAuth } from "../../lib/api";
jest.mock("../../lib/api", () => ({ fetchWithAuth: jest.fn() }));
const api = jest.mocked(fetchWithAuth);
const invite = {
  id: "invite",
  team_name: "Junior Rugby",
  child_name: "Junior Test",
  coach_name: "Coach Test",
  parent_name: "Parent Test",
  status: "awaiting_parent",
  created_at: "2026-12-10",
  expires_at: "2026-12-17",
};
const ok = (data: unknown) =>
  ({ ok: true, json: async () => data }) as Response;
beforeEach(() => {
  api.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
it("clears a parent's open invitation review when access is revoked, retaining other children", async () => {
  let revoked = false;
  const sibling = {
    ...invite,
    id: "sibling",
    child_name: "Senior Test",
    team_name: "Senior Rugby",
    status: "confirmed",
  };
  api.mockImplementation(async () =>
    ok(revoked ? [sibling] : [invite, sibling]),
  );
  render(<TeamInvitations />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Review team invitation" }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent("Junior Test");
  revoked = true;
  fireEvent.focus(window);
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.queryByText("Junior Test")).not.toBeInTheDocument();
  expect(screen.getByText("Senior Test")).toBeInTheDocument();
});
