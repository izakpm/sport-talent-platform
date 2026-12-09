import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RegisterForm from "./RegisterForm";
import { rememberTeamInvite } from "./lib/team-invite-return";
const replace = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: jest.fn() }),
}));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  replace.mockReset();
  window.history.replaceState({}, "", "/register?role=ATHLETE");
});
function fill() {
  for (const [label, value] of [
    ["First name", "New"],
    ["Last name", "Athlete"],
    ["Email", "New@example.com"],
    ["Password", "testing123"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
it("signs in a registered athlete and resumes their invitation", async () => {
  rememberTeamInvite("a".repeat(43));
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: "session",
        user: { id: "new", email: "new@example.com", role: "ATHLETE" },
      }),
    });
  render(<RegisterForm />);
  fill();
  expect(screen.getByLabelText("Password")).toHaveAttribute("minlength", "6");
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/join-team"));
  expect(localStorage.getItem("token")).toBe("session");
  expect(JSON.parse(localStorage.getItem("user")!)).not.toHaveProperty(
    "password",
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("preserves the invitation and falls back to login if automatic login fails", async () => {
  rememberTeamInvite("b".repeat(43));
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: true })
    .mockRejectedValueOnce(new Error("Offline"));
  render(<RegisterForm />);
  fill();
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() =>
    expect(replace).toHaveBeenCalledWith("/login?registered=1", {
      scroll: false,
    }),
  );
  expect(localStorage.getItem("token")).toBeNull();
  expect(sessionStorage.getItem("playverified-team-invite")).not.toBeNull();
});
