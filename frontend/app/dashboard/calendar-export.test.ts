/** @jest-environment node */
import { calendarFile, foldLine } from "./calendar-export";
it("exports UTC sessions and escapes text without allowing injected properties", () => {
  const text = calendarFile(
    [
      {
        id: "one",
        date: "2027-01-02",
        title: "Practice, A;B\nATTENDEE:evil",
        starts_at: "2027-01-02T16:00:00+02:00",
        ends_at: "2027-01-02T17:00:00+02:00",
      },
    ],
    new Date("2026-12-09T00:00:00Z"),
  );
  expect(text).toContain("DTSTART:20270102T140000Z\r\n");
  expect(text).toContain("Practice\\, A\\;B\\nATTENDEE:evil");
  expect(text).not.toContain("\r\nATTENDEE:");
});
it("exports all-day fixtures with an exclusive next-day end and stable deduplicated IDs", () => {
  const e = {
    id: "one",
    source: "fixture",
    date: "2026-12-31",
    title: "Match",
  };
  const t = calendarFile([e, e]);
  expect(t.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(t).toContain("DTEND;VALUE=DATE:20270101");
  expect(t).toContain("UID:fixture-one@playverified.app");
});
it("folds by UTF-8 bytes without splitting characters", () => {
  const line = "SUMMARY:" + "🏉é".repeat(40);
  const result = foldLine(line);
  expect(result.replace(/\r\n /g, "")).toBe(line);
  for (const part of result.split("\r\n"))
    expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
});
it("preserves cancelled status and rejects invalid timed events", () => {
  expect(
    calendarFile([
      { id: "a", date: "2027-01-01", title: "Match", cancelled: true },
    ]),
  ).toContain("STATUS:CANCELLED");
  expect(() =>
    calendarFile([
      {
        id: "a",
        date: "2027-01-01",
        title: "Match",
        starts_at: "bad",
        ends_at: "bad",
      },
    ]),
  ).toThrow("invalid time");
});
