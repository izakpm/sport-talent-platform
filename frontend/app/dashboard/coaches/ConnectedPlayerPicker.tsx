"use client";
import { useEffect, useState } from "react";
import { family } from "../parents/family-api";
import { Modal } from "./CoachWorkspace";
import s from "./workspace.module.css";
export type ConnectedAthlete = {
  id: string;
  first_name: string;
  last_name: string;
  teams: { id: string; name: string; sport: string }[];
};
export default function ConnectedPlayerPicker({
  teamId,
  close,
  manual,
}: {
  teamId: string;
  close: () => void;
  manual: () => void;
}) {
  const [athletes, setAthletes] = useState<ConnectedAthlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    family<{ athletes: ConnectedAthlete[] }>("/coach-connections")
      .then((d) => {
        if (active) setAthletes(d.athletes);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function invite(athlete_id?: string) {
    setBusy(true);
    setError("");
    try {
      const d = await family<{ token: string }>(
        `/team-invites/teams/${teamId}`,
        athlete_id ? { athlete_id } : {},
      );
      setLink(`${window.location.origin}/join-team#invite=${d.token}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create invitation.");
    } finally {
      setBusy(false);
    }
  }
  const available = athletes.filter(
    (a) => !a.teams.some((t) => t.id === teamId),
  );
  return (
    <Modal
      title="Add player"
      description="Choose a connected athlete or invite someone new."
      close={close}
    >
      {error && <p role="alert">{error}</p>}
      {link ? (
        <>
          <h3>Invitation ready</h3>
          <p>
            Share privately with the athlete or their parent. They sign in or
            register, accept the invitation and obtain parent approval if under
            18. You then confirm the player from Team invitations.
          </p>
          <p>Valid for seven days. One invitation per athlete.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <a
              className={s.primary}
              href={`https://wa.me/?text=${encodeURIComponent(`Join my team on PlayVerified: ${link}`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Share via WhatsApp
            </a>
            <button
              className={s.secondary}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                } catch {
                  setError("Copy the invitation link below.");
                }
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <input
            aria-label="Invitation link"
            readOnly
            value={link}
            style={{ width: "100%", marginTop: 16 }}
          />
        </>
      ) : (
        <>
          <label htmlFor="connection-search">Find a connected athlete</label>
          <input
            id="connection-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name"
            style={{
              display: "block",
              width: "100%",
              padding: 12,
              margin: "8px 0",
            }}
          />
          <label htmlFor="connected-athlete">Connected athlete</label>
          <select
            id="connected-athlete"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={loading || busy}
            style={{
              display: "block",
              width: "100%",
              padding: 12,
              margin: "8px 0 16px",
            }}
          >
            <option value="">
              {loading ? "Loading connections…" : "Select an athlete"}
            </option>
            {available
              .filter((a) =>
                `${a.first_name} ${a.last_name}`
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.first_name} {a.last_name} —{" "}
                  {a.teams.map((t) => t.name).join(", ")}
                </option>
              ))}
          </select>
          {!loading && !available.length && (
            <p>No connected athletes available to invite to this team yet.</p>
          )}
          <p>
            Each new team invitation requires acceptance and, for under-18s,
            parent approval before your final confirmation.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <button
              className={s.primary}
              disabled={!selected || busy}
              onClick={() => invite(selected)}
            >
              Invite selected athlete
            </button>
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => invite()}
            >
              Invite a new player via WhatsApp
            </button>
          </div>
          <hr style={{ margin: "24px 0" }} />
          <button className={s.secondary} disabled={busy} onClick={manual}>
            Add a roster-only player
          </button>
          <p>
            A roster record does not create an account or grant team access.
          </p>
        </>
      )}
    </Modal>
  );
}
