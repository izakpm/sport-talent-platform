"use client";
import { useState } from "react";
import { calendarFile, type ExportEvent } from "./calendar-export";
import s from "./coaches/workspace.module.css";
export default function CalendarExport({
  events,
  name = "playverified-calendar",
  disabled = false,
}: {
  events: ExportEvent[];
  name?: string;
  disabled?: boolean;
}) {
  const [error, setError] = useState("");
  function download() {
    try {
      setError("");
      const url = URL.createObjectURL(
        new Blob([calendarFile(events)], {
          type: "text/calendar;charset=utf-8",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = name.replace(/[^a-z0-9_-]/gi, "-") + ".ics";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div>
      <button
        className={s.secondary}
        disabled={disabled || !events.length}
        onClick={download}
        title="Download sessions matching your current filters. Import this .ics file into your calendar. It will not update automatically."
      >
        Download calendar{events.length ? ` (${events.length})` : ""}
      </button>
      <small style={{ display: "block", color: "#637c90", marginTop: 5 }}>
        Filtered events · .ics file · One-time copy
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
