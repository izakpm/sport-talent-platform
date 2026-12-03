"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  api,
  Catalog,
  Fixture,
  Filters,
  blankFilters,
  Group,
  Standing,
  groupLabel,
  divisionName,
  Team,
} from "./api";
import CompetitionFilters from "./CompetitionFilters";
import Dialog from "./Dialog";
import s from "./competitions.module.css";
export function TeamName({ team }: { team?: Team }) {
  return (
    <span className={s.team}>
      {team?.logo_url && (
        <img src={team.logo_url} alt="" width={32} height={32} />
      )}
      <span>
        {team?.organisation || "Team"} <small>{team?.name}</small>
      </span>
    </span>
  );
}
export function FixtureDetails({ fixture: f }: { fixture: Fixture }) {
  return (
    <>
      <p className={s.muted}>{groupLabel(f.group)}</p>
      <div className={s.matchTeams}>
        <TeamName team={f.home} />
        <strong>
          {f.match_status === "completed"
            ? `${f.home_score} – ${f.away_score}`
            : "vs"}
        </strong>
        <TeamName team={f.away} />
      </div>
      <dl className={s.details}>
        <dt>Date</dt>
        <dd>
          {new Date(f.match_date + "T12:00:00").toLocaleDateString("en-ZA", {
            dateStyle: "full",
          })}
        </dd>
        <dt>Kick-off</dt>
        <dd>{f.kickoff?.slice(0, 5) || "To be confirmed"} (SAST)</dd>
        <dt>Venue</dt>
        <dd>{f.venue || "To be confirmed"}</dd>
        <dt>Status</dt>
        <dd>{f.match_status}</dd>
        {f.round && (
          <>
            <dt>Round</dt>
            <dd>{f.round}</dd>
          </>
        )}
      </dl>
      {f.decision_note && <p>{f.decision_note}</p>}
      <p className={s.muted}>
        Source:{" "}
        {f.source_url ? (
          <a href={f.source_url} target="_blank" rel="noopener noreferrer">
            {f.source_label}
          </a>
        ) : (
          f.source_label
        )}
      </p>
    </>
  );
}
export default function CompetitionPage({
  view,
}: {
  view: "fixtures" | "logs";
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [filters, setFilters] = useState<Filters>(blankFilters),
    [ready, setReady] = useState(false),
    [status, setStatus] = useState("upcoming"),
    [page, setPage] = useState(1),
    [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0),
    [selected, setSelected] = useState<Fixture | null>(null);
  useEffect(() => {
    let active = true;
    setError("");
    api("catalog")
      .then((c) => {
        if (!active) return;
        setCatalog(c);
        let remembered: any = {};
        try {
          const id = JSON.parse(localStorage.getItem("user") || "{}").id;
          remembered = JSON.parse(
            localStorage.getItem("competition-filters:" + id) || "{}",
          );
        } catch {}
        const params = new URLSearchParams(window.location.search);
        const next = {
          ...blankFilters,
          season: String(c.groups[0]?.season || ""),
          ...remembered,
        };
        Object.keys(blankFilters).forEach((k) => {
          if (params.has(k)) next[k] = params.get(k) || "";
        });
        setFilters(next);
        setReady(true);
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [retry]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    setLoading(true);
    setData(null);
    setError("");
    const q = new URLSearchParams({
      ...filters,
      ...(view === "fixtures" ? { status, page: String(page) } : {}),
    });
    api(view + "?" + q)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    try {
      const id = JSON.parse(localStorage.getItem("user") || "{}").id;
      localStorage.setItem(
        "competition-filters:" + id,
        JSON.stringify(filters),
      );
    } catch {}
    return () => {
      active = false;
    };
  }, [filters, status, page, view, ready, retry]);
  const change = (f: Filters) => {
    setFilters(f);
    setPage(1);
  };
  return (
    <div className={s.page}>
      <div className={s.heading}>
        <div>
          <p className={s.eyebrow}>COMPETITIONS</p>
          <h1>
            {view === "fixtures" ? "Fixtures & results" : "Competition logs"}
          </h1>
          <p className={s.muted}>
            {view === "fixtures"
              ? "Follow the games that matter to you."
              : "See where your teams stand in their competition."}
          </p>
        </div>
        {catalog?.can_manage && (
          <Link className={s.primary} href="/dashboard/competitions-admin">
            Manage competitions
          </Link>
        )}
      </div>
      {catalog && (
        <CompetitionFilters
          catalog={catalog}
          value={filters}
          onChange={change}
        />
      )}
      {view === "fixtures" && (
        <div className={s.tabs} aria-label="Fixture display">
          {[
            ["upcoming", "Upcoming"],
            ["results", "Results"],
            ["unrecorded", "Awaiting result"],
            ["all", "All fixtures"],
          ].map(([v, l]) => (
            <button
              key={v}
              aria-pressed={status === v}
              onClick={() => {
                setStatus(v);
                setPage(1);
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      {error && (
        <div role="alert" className={s.notice}>
          {error}{" "}
          <button onClick={() => setRetry((x) => x + 1)}>Try again</button>
        </div>
      )}
      {loading && (
        <p role="status">
          Loading {view === "fixtures" ? "fixtures" : "standings"}…
        </p>
      )}
      {!loading && data && view === "fixtures" && (
        <>
          <div className={s.hero}>
            <div>
              <p>YOUR SELECTED FIXTURES</p>
              <h2>
                {data.summary.total}{" "}
                {data.summary.total === 1 ? "game" : "games"}
              </h2>
              <span>
                {filters.season || "All seasons"} · South African time
              </span>
            </div>
            <div className={s.stats}>
              <div>
                <strong>{data.summary.upcoming}</strong>
                <span>Upcoming</span>
              </div>
              <div>
                <strong>{data.summary.results}</strong>
                <span>Results</span>
              </div>
              <div>
                <strong>{data.summary.schools}</strong>
                <span>Schools & clubs</span>
              </div>
            </div>
          </div>
          {!data.fixtures.length ? (
            <div className={s.empty}>
              <h2>
                No {status === "upcoming" ? "upcoming games" : "fixtures"} match
                these filters.
              </h2>
              <p>
                {status === "upcoming"
                  ? "Try Results to explore the 2026 Noordvaal season, or choose another season. New fixtures appear when an admin publishes them."
                  : "Try another school, team or season."}
              </p>
            </div>
          ) : (
            <div className={s.fixtures}>
              {data.fixtures.map((f: Fixture) => (
                <button
                  className={s.fixture}
                  key={f.id}
                  onClick={() => setSelected(f)}
                >
                  <span className={s.date}>
                    <small>
                      {new Date(f.match_date + "T12:00:00").toLocaleDateString(
                        "en-ZA",
                        { month: "short" },
                      )}
                    </small>
                    <strong>{Number(f.match_date.slice(8))}</strong>
                  </span>
                  <span className={s.fixtureBody}>
                    <small>
                      {f.group.name} · {f.group.category} ·{" "}
                      {divisionName[f.group.division] || f.group.division} ·{" "}
                      {f.group.season}
                    </small>
                    <span className={s.fixtureNames}>
                      {f.home.organisation} <span>vs</span>{" "}
                      {f.away.organisation}
                    </span>
                    <small>
                      {f.kickoff?.slice(0, 5) || "Time TBC"} ·{" "}
                      {f.venue || "Venue TBC"}
                    </small>
                  </span>
                  <span className={s.score}>
                    {f.match_status === "completed"
                      ? `${f.home_score} – ${f.away_score}`
                      : f.match_status === "scheduled"
                        ? "Scheduled"
                        : f.match_status}
                  </span>
                </button>
              ))}
            </div>
          )}
          {data.pages > 1 && (
            <div className={s.pagination}>
              <button
                disabled={page <= 1}
                onClick={() => setPage((x) => x - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {data.pages}
              </span>
              <button
                disabled={page >= data.pages}
                onClick={() => setPage((x) => x + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
      {!loading && data && view === "logs" && (
        <>
          <div className={s.hero}>
            <div>
              <p>YOUR SELECTED COMPETITIONS</p>
              <h2>
                {data.logs.filter((g: any) => g.data).length} published{" "}
                {data.logs.filter((g: any) => g.data).length === 1
                  ? "log"
                  : "logs"}
              </h2>
              <span>
                {filters.organisation_id
                  ? "Your school is highlighted. Full opposition standings remain visible."
                  : "Choose a school to highlight its teams in the full standings."}
              </span>
            </div>
          </div>
          {!data.logs.length && (
            <div className={s.empty}>No competitions match these filters.</div>
          )}
          {data.logs.map(
            (g: Group & { data: Standing | null; needs_review: boolean }) => (
              <section className={s.logCard} key={g.id}>
                <div className={s.logHeading}>
                  <h2>{groupLabel(g)}</h2>
                  {g.data && (
                    <span className={s.badge}>
                      {g.data.basis === "official"
                        ? "Official table"
                        : "Provisional"}
                    </span>
                  )}
                </div>
                {g.data ? (
                  <>
                    <p className={s.muted}>
                      Published{" "}
                      {new Date(g.standings_published_at!).toLocaleString(
                        "en-ZA",
                        { timeZone: "Africa/Johannesburg" },
                      )}{" "}
                      SAST ·{" "}
                      {g.data.source_url ? (
                        <a
                          href={g.data.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {g.data.source_label}
                        </a>
                      ) : (
                        g.data.source_label
                      )}
                    </p>
                    {g.needs_review && (
                      <p className={s.notice}>
                        Match records have changed since this table was
                        published. The updated log is awaiting admin review.
                      </p>
                    )}
                    {g.data.note && <p className={s.muted}>{g.data.note}</p>}
                    <div
                      className={s.tableScroll}
                      role="region"
                      aria-label={groupLabel(g) + " standings"}
                      tabIndex={0}
                    >
                      <table>
                        <thead>
                          <tr>
                            {[
                              "Pos",
                              "Team",
                              "P",
                              "W",
                              "D",
                              "L",
                              "For",
                              "Against",
                              "Diff",
                              "Bonus",
                              "Adj",
                              "Pts",
                            ].map((h) => (
                              <th key={h}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {g.data.rows.map((r) => (
                            <tr
                              key={r.team_id}
                              className={
                                r.team?.organisation_id ===
                                filters.organisation_id
                                  ? s.highlight
                                  : undefined
                              }
                            >
                              <td>{r.position}</td>
                              <th scope="row">
                                <TeamName team={r.team} />
                                {r.note && (
                                  <small className={s.rowNote}>{r.note}</small>
                                )}
                              </th>
                              {[
                                r.played,
                                r.won,
                                r.drawn,
                                r.lost,
                                r.points_for,
                                r.points_against,
                                r.difference,
                                r.bonus,
                                r.adjustment,
                                r.points,
                              ].map((n, i) => (
                                <td key={i}>{n}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className={s.legend}>
                      P: played · W: wins · D: draws · L: losses · Diff: points
                      difference · Adj: points adjustment · Pts: competition
                      points
                    </p>
                  </>
                ) : (
                  <p className={s.muted}>
                    Standings have not been published for this division. Results
                    are available under Fixtures; they are not an official
                    league table.
                  </p>
                )}
              </section>
            ),
          )}
        </>
      )}
      {selected && (
        <Dialog title="Match details" onClose={() => setSelected(null)}>
          <FixtureDetails fixture={selected} />
        </Dialog>
      )}
    </div>
  );
}
