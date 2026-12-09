import { render, screen, waitFor } from "@testing-library/react";
import AthleteDashboardPage from "../athlete/page";
import CoachDashboardPage from "../coaches/page";
import SchoolDashboardPage from "../schools/page";

const pushMock = jest.fn();
const replaceMock = jest.fn();
const routerMock = {
  push: pushMock,
  replace: replaceMock,
};

jest.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

jest.mock("../../lib/api", () => ({
  fetchWithAuth: jest.fn(async (path: string) => {
    if (path.startsWith("/athletes/user/")) {
      return {
        ok: true,
        text: async (): Promise<string> => JSON.stringify({ id: "athlete-1" }),
      };
    }

    if (path.startsWith("/athlete-sports/")) {
      return {
        ok: true,
        json: async () => [{ sport_id: "soccer" }, { sport_id: "rugby" }],
      };
    }

    if (path === "/athlete-profile")
      return { ok: true, json: async () => ({ entries: [] }) };
    if (path === "/schools/workspace")
      return {
        ok: true,
        json: async () => ({
          school: {
            id: "school",
            name: "Montana",
            division: "plaat",
            is_demo: true,
          },
          teams: [],
          fixtures: [],
        }),
      };
    if (path === "/activities") {
      return {
        ok: true,
        json: async () => [{ id: 1 }, { id: 2 }, { id: 3 }],
      };
    }

    if (path === "/verification") {
      return {
        ok: true,
        json: async () => [{ id: 1 }, { id: 2 }],
      };
    }

    if (path.startsWith("/users/")) {
      return {
        ok: true,
        json: async () => ({ id: "user-1", role: "ATHLETE" }),
      };
    }

    return {
      ok: true,
      json: async () => [],
      text: async (): Promise<string> => "",
    };
  }),
}));

function seedAuthStorage(role: "ATHLETE" | "COACH" | "SCHOOL") {
  localStorage.setItem("token", "test-token");
  localStorage.setItem(
    "user",
    JSON.stringify({
      id: "user-1",
      first_name: "Test",
      role,
    }),
  );
}

function setViewport(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    writable: true,
    value: height,
  });
  window.dispatchEvent(new Event("resize"));
}

function assertResponsiveLayoutContracts() {
  expect(screen.getByRole("link", { name: "View fixtures" })).toHaveAttribute(
    "href",
    "/dashboard/schools/fixtures",
  );
}

describe("T019 responsive role layout tests", () => {
  beforeEach(() => {
    localStorage.clear();
    pushMock.mockReset();
    replaceMock.mockReset();
  });

  it("keeps athlete actions available at mobile and desktop widths", async () => {
    seedAuthStorage("ATHLETE");
    for (const width of [390, 1280]) {
      setViewport(width, 844);
      const { unmount } = render(<AthleteDashboardPage />);
      expect(
        await screen.findByText("You haven’t joined a team yet."),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "View my attendance" }),
      ).toHaveAttribute("href", "/dashboard/athlete/activities#attendance");
      unmount();
    }
  });

  it("keeps coach planning actions available at mobile and desktop widths", async () => {
    seedAuthStorage("COACH");
    for (const width of [390, 1280]) {
      setViewport(width, 844);
      const { unmount } = render(<CoachDashboardPage />);
      expect(
        await screen.findByRole("heading", {
          name: "Welcome back, Test.",
        }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole("link", { name: /Create your first team/ }),
      ).toHaveAttribute("href", "/dashboard/coaches/teams");
      unmount();
    }
  });

  it("renders school layout at mobile and desktop breakpoints", async () => {
    seedAuthStorage("SCHOOL");

    setViewport(390, 844);
    const { unmount } = render(<SchoolDashboardPage />);

    expect(
      await screen.findByRole("heading", { name: "Montana" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Montana" }),
    ).toBeInTheDocument();
    assertResponsiveLayoutContracts();
    await waitFor(() => expect(pushMock).not.toHaveBeenCalled());

    unmount();

    setViewport(1280, 800);
    render(<SchoolDashboardPage />);

    expect(
      await screen.findByRole("heading", { name: "Montana" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Montana" }),
    ).toBeInTheDocument();
    assertResponsiveLayoutContracts();
    await waitFor(() => expect(pushMock).not.toHaveBeenCalled());
  });
});
