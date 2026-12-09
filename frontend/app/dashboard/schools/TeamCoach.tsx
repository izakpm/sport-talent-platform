"use client";
import { useState } from "react";
import { fetchWithAuth } from "../../lib/api";
import s from "../coaches/workspace.module.css";
export default function TeamCoach({
  teamId,
  name,
  coachId,
  coaches,
  canManage,
  onSaved,
}: {
  teamId: string;
  name?: string;
  coachId?: string;
  coaches: { id: string; first_name: string; last_name: string }[];
  canManage: boolean;
  onSaved: (id: string, name: string) => void;
}) {
  const [selected, setSelected] = useState(coachId || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetchWithAuth(
        `/organisation-coaches/teams/${teamId}/lead-coach`,
        {
          method: "POST",
          body: JSON.stringify({ coach_id: selected || null }),
        },
      );
      const d = await r?.json();
      if (!r?.ok)
        throw Error(
          typeof d?.message === "string"
            ? d.message
            : "Unable to save the coach assignment.",
        );
      onSaved(d.coach_id || "", d.coach_name || "");
      setNotice(
        selected ? "Lead coach assigned." : "Coach assignment removed.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ margin: "16px 0" }}>
      <p>
        <strong>Lead coach:</strong> {name || "Not assigned"}
      </p>
      {canManage && (
        <>
          <label htmlFor={teamId + "-coach"}>Assign a connected coach</label>
          <select
            id={teamId + "-coach"}
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setNotice("");
            }}
            style={{
              display: "block",
              width: "100%",
              padding: 10,
              border: "1px solid #cbd9e3",
              borderRadius: 7,
              margin: "8px 0",
              background: "white",
              color: "#0b1f2e",
            }}
          >
            <option value="">Not assigned</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.first_name} {c.last_name}
              </option>
            ))}
          </select>
          <button
            className={s.secondary}
            disabled={busy || selected === (coachId || "")}
            onClick={save}
          >
            {busy ? "Saving…" : "Save coach"}
          </button>
          {!coaches.length && <p>Connect a coach on the Coaches page first.</p>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
