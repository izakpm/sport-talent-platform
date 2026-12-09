"use client";
import { useEffect, useState } from "react";
import { childContext } from "../../lib/guardian-context";
import ParentLinkHelp from "./ParentLinkHelp";
import { family } from "./family-api";
import s from "../coaches/workspace.module.css";
import p from "./parents.module.css";
type Request = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  status: string;
};
export default function GuardianRequests() {
  const [rows, setRows] = useState<Request[]>([]),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const delegated = !!childContext();
  useEffect(() => {
    if (delegated) return;
    let active = true;
    let inFlight = false;
    const load = () => {
      if (inFlight) return;
      inFlight = true;
      return family<Request[]>("/requests")
        .then((r) => {
          if (active) {
            setRows(r);
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          inFlight = false;
        });
    };
    const visible = () => {
      if (!document.hidden) void load();
    };
    void load();
    window.addEventListener("focus", visible);
    window.addEventListener("workspace-updated", load);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      window.removeEventListener("focus", visible);
      window.removeEventListener("workspace-updated", load);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [retry, delegated]);
  async function decide(id: string, status: string) {
    setBusy(true);
    setError("");
    try {
      await family("/requests/" + id, { status });
      setNotice(
        status === "accepted"
          ? "Parent linked. Any team invitations needing their approval will appear in their notification bell."
          : "Parent link updated.",
      );
      setRetry((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (delegated) return null;
  return (
    <section id="parent-links" className={p.card} style={{ marginTop: 24 }}>
      <div className={s.header}>
        <h2>Parents & guardians</h2>
        <button className={s.secondary} onClick={() => setRetry((v) => v + 1)}>
          Refresh parent links
        </button>
      </div>
      <p>
        Approve people you know to give them read-only access to your sporting
        profile, achievements, performance metrics, calendar, matches and team
        feed. They cannot edit your records. If you are under 18, a linked
        parent can also approve your team invitations. You can remove access at
        any time; this invalidates their pending team approvals.
      </p>
      {notice && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      {!rows.some((r) => r.status === "accepted") && <ParentLinkHelp />}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!rows.length && !error && <p>No parent links or requests yet.</p>}
      {rows.map((r) => (
        <article key={r.id}>
          <h3>
            {r.first_name} {r.last_name}
          </h3>
          <p>
            {r.email} ·{" "}
            {r.status === "accepted"
              ? "Can view your sporting information"
              : "Requesting access"}
          </p>
          <div className={p.actions}>
            {r.status === "pending" ? (
              <>
                <button
                  className={s.primary}
                  disabled={busy}
                  onClick={() => decide(r.id, "accepted")}
                >
                  Approve parent link
                </button>
                <button
                  className={s.secondary}
                  disabled={busy}
                  onClick={() => decide(r.id, "declined")}
                >
                  Decline
                </button>
              </>
            ) : (
              <button
                className={s.secondary}
                disabled={busy}
                onClick={() => decide(r.id, "revoked")}
              >
                Remove access
              </button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
