import { fireEvent, render, screen } from "@testing-library/react";
import SidebarNavigation from "./SidebarNavigation";
import { Modal } from "./coaches/CoachWorkspace";
jest.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/athlete/calendar",
}));
it("opens the phone menu and closes it after selection or Escape", () => {
  render(
    <SidebarNavigation className="nav" label="Athlete navigation">
      <a href="/dashboard/athlete/calendar" aria-current="page">
        <span>Icon</span>
        <span>Calendar</span>
      </a>
    </SidebarNavigation>,
  );
  const toggle = screen.getByRole("button", { name: /Calendar.*Menu/ });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(screen.getByRole("navigation"), { key: "Escape" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveFocus();
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("link"));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
});
it("locks background scrolling while a form is open and restores it on unmount", () => {
  const close = jest.fn();
  document.body.style.overflow = "auto";
  const { unmount } = render(
    <Modal title="Edit session" description="Change details" close={close}>
      <input aria-label="Title" />
    </Modal>,
  );
  expect(document.body.style.overflow).toBe("hidden");
  expect(screen.getByRole("dialog")).toHaveAccessibleName("Edit session");
  fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
  expect(close).toHaveBeenCalled();
  unmount();
  expect(document.body.style.overflow).toBe("auto");
  document.body.style.overflow = "";
});
