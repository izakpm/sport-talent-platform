"use client";
import { useEffect, useId, useRef, useState } from "react";
import { fetchWithAuth } from "../../lib/api";
import s from "../coaches/workspace.module.css";
import c from "./availability.module.css";
type Response = { status: string; note?: string; by_parent?: boolean };
type Data = {
  can_respond: boolean;
  response?: Response;
  players: (Response & { id: string; first_name: string; last_name: string })[];
  counts?: Record<string, number>;
};
const labels: Record<string, string> = {
  going: "Going",
  maybe: "Maybe",
  unavailable: "Can’t attend",
  unanswered: "No response",
  needs_confirmation: "Confirm new time",
  not_linked: "No linked account",
};
export default function SessionAvailability({
  sessionId,
  childId,
  childName,
  readOnly = false,
  coach = false,
}: {
  sessionId: string;
  childId?: string;
  childName?: string;
  readOnly?: boolean;
  coach?: boolean;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [status, setStatus] = useState("going");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const saving = useRef(false);
  const dirty = useRef(false);
  const refreshRef = useRef<() => void>(() => {});
  const id = useId();
  async function request(body?: unknown): Promise<Data> {
    const res = await fetchWithAuth(
      `/team-hub/sessions/${sessionId}/availability`,
      {
        cache: "no-store",
        ...(childId ? { headers: { "X-Athlete-Id": childId } } : {}),
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      },
    );
    const value = await res?.json();
    if (!res?.ok)
      throw Error(
        typeof value?.message === "string"
          ? value.message
          : "Unable to load availability. Please try again.",
      );
    return value;
  }
  useEffect(() => {
    let active = true;
    let refreshing = false;
    revision.current++;
    saving.current = false;
    dirty.current = false;
    setBusy(false);
    setData(null);
    setNote("");
    setStatus("going");
    setError("");
    setMessage("");
    const refresh = async () => {
      if (refreshing || saving.current) return;
      refreshing = true;
      const version = ++revision.current;
      try {
        const d = await request();
        if (active && version === revision.current) {
          setData(d);
          setError("");
          if (!dirty.current) {
            setNote(d.response?.note || "");
            setStatus(
              ["going", "maybe", "unavailable"].includes(
                d.response?.status || "",
              )
                ? d.response!.status
                : "going",
            );
          }
        }
      } catch (e) {
        if (active && version === revision.current)
          setError((e as Error).message);
      } finally {
        refreshing = false;
      }
    };
    refreshRef.current = refresh;
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      revision.current++;
      refreshRef.current = () => {};
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
    // Session/child identity changes must discard the previous response.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, childId]);
  async function save() {
    if (saving.current) return;
    saving.current = true;
    const version = ++revision.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request({ status, note });
      if (version !== revision.current) return;
      setData(result);
      dirty.current = false;
      setNote(result.response?.note || "");
      setMessage("Availability saved. Your coach can see your response.");
    } catch (e) {
      if (version === revision.current) setError((e as Error).message);
    } finally {
      if (version === revision.current) {
        saving.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <section
      className={c.panel}
      aria-label={
        childName ? `${childName} availability` : "Session availability"
      }
    >
      <div className={c.heading}>
        <h3>
          {childName ? `${childName} · Availability` : "Session availability"}
        </h3>
        {coach && (
          <button
            className={s.textButton}
            disabled={busy}
            onClick={() => refreshRef.current()}
          >
            Refresh
          </button>
        )}
      </div>
      <p className={c.muted}>
        Plan ahead. Availability does not confirm attendance.
      </p>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className={s.textButton}
            disabled={busy}
            onClick={() => refreshRef.current()}
          >
            Try again
          </button>
        </p>
      )}
      {!data && !error && <p role="status">Loading availability…</p>}
      {data && coach && (
        <>
          <div className={c.summary}>
            {[
              "going",
              "maybe",
              "unavailable",
              "unanswered",
              "needs_confirmation",
            ].map((key) => (
              <span key={key}>
                <strong>{data.counts?.[key] || 0}</strong> {labels[key]}
              </span>
            ))}
          </div>
          {!data.players.length && <p>No active players in this team.</p>}
          <ul className={c.players}>
            {data.players.map((p) => (
              <li key={p.id}>
                <div>
                  <strong>
                    {p.first_name} {p.last_name}
                  </strong>
                  {p.note && <p>{p.note}</p>}
                  {p.by_parent && <small>Responded by parent</small>}
                </div>
                <span className={c.badge} data-status={p.status}>
                  {labels[p.status] || p.status}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {data && !coach && (
        <>
          <p>
            Current response:{" "}
            <strong>{labels[data.response?.status || "unanswered"]}</strong>
            {data.response?.by_parent ? " · Parent response" : ""}
          </p>
          {data.response?.status === "needs_confirmation" && (
            <p role="status">
              The session time changed. Please confirm your availability again.
            </p>
          )}
          {data.can_respond && !readOnly ? (
            <div className={c.form}>
              <label htmlFor={id}>Will {childName || "you"} attend?</label>
              <select
                id={id}
                value={status}
                disabled={busy}
                onChange={(e) => {
                  dirty.current = true;
                  setStatus(e.target.value);
                }}
              >
                {["going", "maybe", "unavailable"].map((key) => (
                  <option key={key} value={key}>
                    {labels[key]}
                  </option>
                ))}
              </select>
              <label htmlFor={id + "-note"}>
                Note for the coach <span className={c.muted}>(optional)</span>
              </label>
              <textarea
                id={id + "-note"}
                maxLength={300}
                rows={2}
                value={note}
                disabled={busy}
                onChange={(e) => {
                  dirty.current = true;
                  setNote(e.target.value);
                }}
                placeholder="For example, arriving 10 minutes late"
              />
              <button className={s.primary} disabled={busy} onClick={save}>
                {busy ? "Saving…" : "Save availability"}
              </button>
            </div>
          ) : (
            <>
              {data.response?.note && <p>{data.response.note}</p>}
              <p className={c.muted}>
                {readOnly
                  ? "This athlete manages their own availability."
                  : "Responses are closed for sessions that have started, been cancelled or belong to an archived team."}
              </p>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
