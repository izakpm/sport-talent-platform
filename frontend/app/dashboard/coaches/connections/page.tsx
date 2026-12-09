"use client";
import CoachDirectory from "../../schools/CoachDirectory";
import Link from "next/link";
import { useEffect, useState } from "react";
import { family } from "../../parents/family-api";
import TeamInvitations from "../../parents/TeamInvitations";
import { planningRequest, type Team } from "../planning";
import ConnectedPlayerPicker, {
  type ConnectedAthlete,
} from "../ConnectedPlayerPicker";
import s from "../workspace.module.css";
import c from "./page.module.css";
import type { Player } from "../TeamRoster";
export default function CoachConnections() {
  const [athletes, setAthletes] = useState<ConnectedAthlete[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [team, setTeam] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [adding, setAdding] = useState(false);
  const [players, setPlayers] = useState<Player[]>([]);
  const [rosterReady, setRosterReady] = useState(false);
  useEffect(() => {
    let active = true;
    setRosterReady(false);
    setPlayers([]);
    if (team)
      planningRequest<{ players: Player[] }>(`/teams/${team}/players`)
        .then((d) => {
          if (active) {
            setPlayers(d.players);
            setRosterReady(true);
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [team, retry]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      family<{ athletes: ConnectedAthlete[] }>("/coach-connections"),
      planningRequest<Team[]>("/teams"),
    ])
      .then(([data, ts]) => {
        if (active) {
          setAthletes(data.athletes);
          setTeams(ts);
          setTeam((old) =>
            ts.some((t) => t.id === old) ? old : ts[0]?.id || "",
          );
        }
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
  }, [retry]);
  const filtered = athletes.filter((a) =>
    `${a.first_name} ${a.last_name} ${a.teams.map((t) => t.name).join(" ")}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div className={s.workspace}>
      <header className={s.header}>
        <div>
          <p className={s.eyebrow}>Your sporting community</p>
          <h1>My connections</h1>
          <p className={s.subtitle}>
            Your athletes, your teams and the invitations bringing them
            together.
          </p>
        </div>
      </header>
      <CoachDirectory coach />
      <section className={c.summary}>
        <div>
          <h2>Build your team with confidence.</h2>
          <p>
            Invite players, review approvals and confirm who joins each team.
          </p>
        </div>
        <div>
          <strong>{athletes.length}</strong>
          <span>connected athletes</span>
        </div>
        <div>
          <strong>{teams.length}</strong>
          <span>active teams</span>
        </div>
      </section>
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button
            className={s.secondary}
            onClick={() => setRetry((v) => v + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading connections…</p>
      ) : (
        <>
          <section className={c.panel}>
            <div className={c.heading}>
              <h2>Athletes</h2>
              <label>
                Search connections
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name or team"
                />
              </label>
            </div>
            <p>
              Players connected through your active teams. School and club
              affiliations do not grant access to an athlete.
            </p>
            <div className={c.grid}>
              {filtered.map((a) => (
                <article className={c.person} key={a.id}>
                  <h3>
                    {a.first_name} {a.last_name}
                  </h3>
                  <div className={c.teams}>
                    {a.teams.map((t) => (
                      <Link
                        key={t.id}
                        href={`/dashboard/coaches/teams/${t.id}`}
                      >
                        {t.name}
                      </Link>
                    ))}
                  </div>
                </article>
              ))}
            </div>
            {!filtered.length && (
              <p>
                {query
                  ? "No athletes match your search."
                  : "No connected athletes yet. Invite a player to one of your teams to get started."}
              </p>
            )}
          </section>
          <section className={c.panel}>
            <div className={c.heading}>
              <div>
                <h2>Invitations & approvals</h2>
                <p>Choose a team to invite players or review requests.</p>
              </div>
              <label>
                Team
                <select value={team} onChange={(e) => setTeam(e.target.value)}>
                  {teams.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {team ? (
              <>
                <button className={s.primary} onClick={() => setAdding(true)}>
                  Add player
                </button>
                {rosterReady && (
                  <TeamInvitations
                    key={`${team}-${retry}`}
                    teamId={team}
                    players={players}
                    teamName={teams.find((t) => t.id === team)?.name}
                    onConfirmed={() => setRetry((v) => v + 1)}
                  />
                )}
              </>
            ) : (
              <p>
                <Link href="/dashboard/coaches/teams">Create a team</Link>{" "}
                before inviting players.
              </p>
            )}
          </section>
        </>
      )}
      {adding && team && (
        <ConnectedPlayerPicker
          teamId={team}
          close={() => {
            setAdding(false);
            setRetry((v) => v + 1);
          }}
          manual={() => {
            window.location.assign(`/dashboard/coaches/teams/${team}`);
          }}
        />
      )}
    </div>
  );
}
