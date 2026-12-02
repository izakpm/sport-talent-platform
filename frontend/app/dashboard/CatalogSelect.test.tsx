import { fireEvent, render, screen } from "@testing-library/react";
import CatalogSelect from "./CatalogSelect";
import { fetchWithAuth } from "../lib/api";
jest.mock("../lib/api", () => ({ fetchWithAuth: jest.fn() }));
const request = jest.mocked(fetchWithAuth);
beforeEach(() => request.mockReset());
it("loads positions for the selected sport rather than a fixed rugby list", async () => {
  request.mockImplementation(
    async (path) =>
      ({
        ok: true,
        json: async () =>
          path === "/sports"
            ? [{ id: "h", name: "Hockey" }]
            : [{ id: "g", name: "Goalkeeper" }],
      }) as Response,
  );
  render(
    <label>
      Position
      <CatalogSelect sport="Hockey" />
    </label>,
  );
  await screen.findByRole("option", { name: "Goalkeeper" });
  expect(request).toHaveBeenCalledWith("/positions/h");
  expect(
    screen.queryByRole("option", { name: "Flanker" }),
  ).not.toBeInTheDocument();
});
it("preserves a saved value if loading fails and allows retry", async () => {
  request
    .mockResolvedValueOnce({ ok: false } as Response)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [{ id: "r", name: "Rugby" }],
    } as Response);
  render(
    <label>
      Sport
      <CatalogSelect defaultValue="Rugby" />
    </label>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByRole("option", { name: "Rugby" });
  expect(screen.getByRole("combobox")).toHaveValue("Rugby");
});
