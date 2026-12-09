"use client";
import { useEffect, useState } from "react";
import { fetchWithAuth } from "../../lib/api";
import s from "../coaches/workspace.module.css";
import c from "../team-hub/availability.module.css";
type Invitation = {
  id: string;
  status: string;
  expired: boolean;
  organisation: string;
  coach_name: string;
};
type Directory = {
  assignments?: {id:string;name:string;sport:string;season:number;organisation:string}[];
  can_manage: boolean;
  school?: { name: string };
  coaches: {
    id: string;
    first_name: string;
    last_name: string;
    profile_image?: string;
  }[];
  invitations: Invitation[];
};
export default function CoachDirectory({ coach = false }: { coach?: boolean }) {
  const [data, setData] = useState<Directory | null>(null),
    [email, setEmail] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    [notice, setNotice] = useState("");
  async function request(path = "", body?: unknown) {
    const r = await fetchWithAuth("/organisation-coaches" + path, {
      cache: "no-store",
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const d = await r?.json();
    if (!r?.ok)
      throw Error(
        typeof d?.message === "string"
          ? d.message
          : "Unable to load coach connections.",
      );
    return d as Directory;
  }
  useEffect(() => {
    let live = true;
    setError("");
    request()
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  async function act(path: string, body: unknown, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setData(await request(path, body));
      setNotice(message);
      setEmail("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={c.panel} id="school-connections">
      <div className={c.heading}>
        <h2>{coach ? "School & club invitations" : "Your coaches"}</h2>
        <button
          className={s.textButton}
          disabled={busy}
          onClick={() => setRetry((v) => v + 1)}
        >
          Refresh
        </button>
      </div>
      <p className={c.muted}>
        {coach
          ? "Accept an invitation to appear in the organisation’s coach directory. Your private teams and player information remain separate."
          : "Invite a registered coach to your organisation. They must accept before appearing in your directory. Team rosters and athlete approvals remain separate."}
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p>Loading coaches…</p>}
      {data && !coach && (
        <>
          <ul className={c.players}>
            {data.coaches.map((p) => (
              <li key={p.id}>
                <strong>
                  {p.first_name} {p.last_name}
                </strong>
                <span className={c.badge} data-status="going">
                  Connected
                </span>
              </li>
            ))}
          </ul>
          {!data.coaches.length && <p>No coaches connected yet.</p>}
          {data.can_manage ? (
            <form
              className={c.form}
              onSubmit={(e) => {
                e.preventDefault();
                void act(
                  "/invite",
                  { email },
                  "Invitation added. The coach can accept it from Connections or their notification bell.",
                );
              }}
            >
              <label htmlFor="coach-email">Coach’s registered email</label>
              <input
                id="coach-email"
                type="email"
                maxLength={254}
                required
                value={email}
                disabled={busy}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  padding: 12,
                  border: "1px solid #cbd9e3",
                  borderRadius: 7,
                }}
              />
              <button className={s.primary} disabled={busy}>
                {busy ? "Saving…" : "Invite coach"}
              </button>
            </form>
          ) : (
            <p className={c.muted}>
              Coach invitations are available to authorised school or club
              administrators. Demonstration accounts have viewing access.
            </p>
          )}
        </>
      )}
      {data && coach && !!data.assignments?.length && <div><h3>School & club team assignments</h3><p className={c.muted}>Your confirmed lead-coach assignments. Private squads are managed separately under Teams.</p><ul className={c.players}>{data.assignments.map(t=><li key={t.id}><div><strong>{t.name}</strong><p>{t.organisation} · {t.sport} · {t.season}</p></div><span className={c.badge}>Lead coach</span></li>)}</ul></div>}
      {data && (
        <>
          <h3>{coach ? "Invitations" : "Invitation history"}</h3>
          {!data.invitations.length && <p>No invitations yet.</p>}
          <ul className={c.players}>
            {data.invitations.map((i) => (
              <li key={i.id}>
                <div>
                  <strong>{coach ? i.organisation : i.coach_name}</strong>
                  <p className={c.muted}>
                    {i.expired
                      ? "Expired"
                      : i.status === "pending"
                        ? "Awaiting coach"
                        : i.status === "accepted"
                          ? "Accepted"
                          : i.status === "declined"
                            ? "Declined"
                            : "Revoked"}
                  </p>
                </div>
                <div className={c.heading}>
                  {coach && i.status === "pending" && !i.expired && (
                    <>
                      <button
                        className={s.primary}
                        disabled={busy}
                        onClick={() =>
                          act(
                            `/${i.id}/respond`,
                            { status: "accepted" },
                            "You are now listed as a coach at this organisation.",
                          )
                        }
                      >
                        Accept
                      </button>
                      <button
                        className={s.secondary}
                        disabled={busy}
                        onClick={() =>
                          act(
                            `/${i.id}/respond`,
                            { status: "declined" },
                            "Invitation declined.",
                          )
                        }
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {!coach &&
                    data.can_manage &&
                    ["pending", "accepted"].includes(i.status) && (
                      <button
                        className={s.secondary}
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              i.status === "accepted"
                                ? "Remove this coach from your organisation directory? Their teams will remain unchanged."
                                : "Revoke this invitation?",
                            )
                          )
                            void act(
                              `/${i.id}/revoke`,
                              {},
                              "Connection revoked.",
                            );
                        }}
                      >
                        {i.status === "accepted"
                          ? "Remove connection"
                          : "Revoke"}
                      </button>
                    )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
