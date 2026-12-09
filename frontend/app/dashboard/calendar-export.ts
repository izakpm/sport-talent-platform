// RFC 5545: escaped TEXT, UTF-8 line folding, UTC timed events and exclusive all-day end.
export type ExportEvent = {
  id: string;
  title: string;
  date: string;
  starts_at?: string;
  ends_at?: string;
  venue?: string;
  notes?: string;
  team_name?: string;
  cancelled?: boolean;
  source?: string;
};
const escapeText = (v: string) =>
  v
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
const stamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
export function foldLine(line: string) {
  let result = "",
    length = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (length + bytes > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
}
export function calendarFile(events: ExportEvent[], now = new Date()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PlayVerified//Calendar Export//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:PlayVerified",
  ];
  const seen = new Set<string>();
  for (const e of events) {
    const uid = `${e.source === "invitation" ? "personal" : e.source || "team"}-${e.id}@playverified.app`;
    if (seen.has(uid)) continue;
    seen.add(uid);
    const date = e.date.slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(Date.parse(date + "T00:00:00Z"))
    )
      throw Error(
        "A session has an invalid date. Please refresh before exporting.",
      );
    const timed = !!e.starts_at;
    if (
      timed &&
      (!e.ends_at ||
        !Number.isFinite(Date.parse(e.starts_at!)) ||
        Date.parse(e.ends_at) <= Date.parse(e.starts_at!))
    )
      throw Error(
        "A session has an invalid time. Please refresh before exporting.",
      );
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeText(uid)}`,
      `DTSTAMP:${stamp(now)}`,
      "CLASS:PRIVATE",
    );
    if (timed)
      lines.push(
        `DTSTART:${stamp(new Date(e.starts_at!))}`,
        `DTEND:${stamp(new Date(e.ends_at!))}`,
      );
    else {
      const end = new Date(date + "T00:00:00Z");
      end.setUTCDate(end.getUTCDate() + 1);
      lines.push(
        `DTSTART;VALUE=DATE:${date.replace(/-/g, "")}`,
        `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replace(/-/g, "")}`,
      );
    }
    lines.push(
      `SUMMARY:${escapeText((e.cancelled ? "Cancelled: " : "") + e.title)}`,
      `LOCATION:${escapeText(e.venue || "")}`,
      `DESCRIPTION:${escapeText([e.team_name, e.notes, !timed ? "Time to be confirmed." : "", "Downloaded from PlayVerified. This copy does not update automatically."].filter(Boolean).join("\n"))}`,
      `STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
