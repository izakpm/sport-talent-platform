"use client";
import { useState } from "react";
import type { GuardianChild } from "../../lib/guardian-context";
import { attendanceLabel, type HubEvent } from "../team-hub/api";
import { Modal } from "../coaches/CoachWorkspace";
import { childWrite } from "./family-data";
import s from "../coaches/workspace.module.css";
export default function ParentAttendanceRequest({
  child,
  event,
  saved,
}: {
  child: GuardianChild;
  event: HubEvent;
  saved: () => void;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  if (child.mode !== "managed" || event.cancelled || event.attendance_status)
    return null;
  return (
    <>
      <button
        className={s.secondary}
        disabled={Date.parse(event.starts_at) > Date.now()}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        Request attendance verification
      </button>
      {notice && <p role="status">{notice}</p>}
      {open && (
        <Modal
          title="Request attendance verification"
          description={`${child.first_name} ${child.last_name} · ${event.title} · ${event.date}`}
          close={() => !busy && setOpen(false)}
        >
          <div className={s.form}>
            <label>
              Note to the coach (optional)
              <textarea
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <p>
              The coach will be asked to confirm your child attended this
              session.
            </p>
            {error && <p role="alert">{error}</p>}
            <div className={s.formFooter}>
              <button
                className={s.secondary}
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                className={s.primary}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const d = await childWrite<{ status: string }>(
                      child,
                      `/team-hub/sessions/${event.id}/request`,
                      "POST",
                      { note },
                    );
                    setNotice(
                      d.status === "pending"
                        ? "Verification request sent to the coach."
                        : attendanceLabel(d.status),
                    );
                    setOpen(false);
                    saved();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Sending…" : "Send request"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
