"use client";
import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import {
  api,
  Catalog,
  Group,
  Fixture,
  Standing,
  groupLabel,
  divisionName,
} from "./api";
import { FixtureDetails } from "./CompetitionPage";
import Dialog from "./Dialog";
import s from "./competitions.module.css";
const formObject = (e: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(e.currentTarget));
export default function CompetitionAdmin() {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [groupId, setGroupId] = useState(""),
    [tab, setTab] = useState("fixtures"),
    [status, setStatus] = useState("all"),
    [data, setData] = useState<any>(null),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [modal, setModal] = useState<"group" | "fixture" | null>(null),
    [fixture, setFixture] = useState<Fixture | null>(null),
    [preview, setPreview] = useState<Fixture | null>(null),
    [draft, setDraft] = useState<Standing | null>(null),
    [matchStatus, setMatchStatus] = useState("scheduled");
  useEffect(() => {
    let active = true;
    setLoading(true);
    api("catalog?admin=true")
      .then((c) => {
        if (active) {
          setCatalog(c);
          setGroupId((id) =>
            c.groups.some((g: Group) => g.id === id)
              ? id
              : c.groups[0]?.id || "",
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
  }, [reload]);
  const group = catalog?.groups.find((g) => g.id === groupId),
    teams = catalog?.teams.filter((t) => t.group_ids.includes(groupId)) || [];
  useEffect(() => {
    setDraft(
      group?.standings_draft ? structuredClone(group.standings_draft) : null,
    );
  }, [group]);
  useEffect(() => {
    if (!groupId) return;
    let active = true;
    setData(null);
    api(
      "admin/fixtures?" +
        new URLSearchParams({ group_id: groupId, status, page: String(page) }),
    )
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [groupId, status, page, reload]);
  async function run(
    task: () => Promise<unknown>,
    message: string,
    close = false,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
      setNotice(message);
      setReload((x) => x + 1);
      if (close) setModal(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(f: Fixture | null) {
    setFixture(f);
    setMatchStatus(f?.match_status || "scheduled");
    setModal("fixture");
    setError("");
  }
  function saveFixture(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const b = formObject(e);
    run(
      () =>
        api(
          "admin/fixtures" + (fixture ? "/" + fixture.id : ""),
          fixture ? "PATCH" : "POST",
          {
            ...b,
            group_id: groupId,
            version: fixture?.version,
            counts_for_log: b.counts_for_log === "on",
            home_score:
              matchStatus === "completed" ? Number(b.home_score) : null,
            away_score:
              matchStatus === "completed" ? Number(b.away_score) : null,
            home_bonus: Number(b.home_bonus || 0),
            away_bonus: Number(b.away_bonus || 0),
          },
        ),
      "Draft saved. Review it, then publish when ready.",
      true,
    );
  }
  function createGroup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const b = formObject(e);
    run(
      async () => {
        const g = await api("admin/groups", "POST", {
          ...b,
          season: Number(b.season),
          rules: { win: 4, draw: 2, loss: 0, confirmed: false },
        });
        setGroupId(g.id);
        setTab("setup");
      },
      "Competition created. Add its participating schools or clubs.",
      true,
    );
  }
  function publish(f: Fixture, action: string) {
    if (
      action === "unpublish" &&
      !window.confirm(
        "Remove this fixture and its result from the shared pages? The draft and change history will be kept.",
      )
    )
      return;
    run(
      () =>
        api("admin/fixtures/" + f.id + "/publish", "POST", {
          version: f.version,
          action,
        }),
      action === "publish"
        ? "Fixture published. Review the log if the result affects standings."
        : "Fixture unpublished.",
    );
  }
  function logAction(action: string, standings?: Standing) {
    if (!group) return;
    if (
      action === "unpublish" &&
      !window.confirm("Remove the published log? The draft will be kept.")
    )
      return;
    run(
      () =>
        api(`admin/groups/${group.id}/standings`, "POST", {
          version: group.version,
          action,
          standings,
        }),
      action === "calculate"
        ? "Draft calculated from published results. Review every row before publishing."
        : action === "save"
          ? "Standings draft saved."
          : action === "publish"
            ? "Standings published."
            : "Standings unpublished.",
    );
  }
  if (loading && !catalog)
    return <p role="status">Opening competition management…</p>;
  return (
    <div className={s.page}>
      <div className={s.heading}>
        <div>
          <p className={s.eyebrow}>ADMINISTRATION</p>
          <h1>Manage competitions</h1>
          <p className={s.muted}>
            Prepare fixtures, capture results and publish reviewed standings.
          </p>
        </div>
        <Link className={s.secondary} href="/dashboard/fixtures">
          View fixtures
        </Link>
      </div>
      {error && !modal && (
        <div className={s.notice} role="alert">
          {error}{" "}
          <button onClick={() => setReload((x) => x + 1)}>Reload</button>
        </div>
      )}
      {notice && (
        <p role="status" className={s.success}>
          {notice}
        </p>
      )}
      {catalog && (
        <>
          <div className={s.adminSelector}>
            <label>
              Competition, season and team level
              <select
                value={groupId}
                onChange={(e) => {
                  setGroupId(e.target.value);
                  setPage(1);
                  setNotice("");
                  setError("");
                }}
              >
                {!catalog.groups.length && (
                  <option value="">Create your first competition</option>
                )}
                {catalog.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {groupLabel(g)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className={s.primary}
              onClick={() => {
                setError("");
                setModal("group");
              }}
            >
              New competition
            </button>
          </div>
          {group && (
            <>
              <div className={s.hero}>
                <div>
                  <p>
                    {group.sport.toUpperCase()} · {group.season}
                  </p>
                  <h2>
                    {divisionName[group.division] || group.division} ·{" "}
                    {group.category}
                  </h2>
                  <span>{group.name}</span>
                </div>
                <div className={s.stats}>
                  <div>
                    <strong>{teams.length}</strong>
                    <span>Teams</span>
                  </div>
                  <div>
                    <strong>
                      {group.has_standings ? "Published" : "Draft"}
                    </strong>
                    <span>Competition log</span>
                  </div>
                </div>
              </div>
              <div className={s.tabs}>
                {[
                  ["fixtures", "Fixtures & results"],
                  ["standings", "Standings"],
                  ["setup", "Teams & rules"],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    aria-pressed={tab === v}
                    onClick={() => setTab(v)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {tab === "fixtures" && (
                <>
                  <div className={s.toolbar}>
                    <label>
                      Show
                      <select
                        value={status}
                        onChange={(e) => {
                          setStatus(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="all">All fixtures</option>
                        <option value="drafts">Unpublished changes</option>
                        <option value="upcoming">Upcoming</option>
                        <option value="results">Results</option>
                        <option value="unrecorded">Awaiting result</option>
                      </select>
                    </label>
                    <button
                      className={s.primary}
                      disabled={teams.length < 2 || busy}
                      onClick={() => edit(null)}
                    >
                      Add fixture
                    </button>
                  </div>
                  {teams.length < 2 && (
                    <p>Add at least two teams under Teams & rules first.</p>
                  )}
                  {!data ? (
                    <p role="status">Loading fixtures…</p>
                  ) : (
                    <>
                      <div className={s.adminList}>
                        {data.fixtures.map((f: Fixture) => (
                          <article className={s.adminRow} key={f.id}>
                            <div>
                              <small>
                                {f.match_date} · {f.match_status} ·{" "}
                                {f.round || "Round not specified"}
                              </small>
                              <h3>
                                {f.home.organisation} vs {f.away.organisation}
                              </h3>
                              <p>
                                {f.match_status === "completed"
                                  ? `${f.home_score} – ${f.away_score}`
                                  : f.kickoff?.slice(0, 5) ||
                                    "Kick-off TBC"}{" "}
                                ·{" "}
                                {f.counts_for_log
                                  ? "League match"
                                  : "Excluded from log calculation"}
                              </p>
                              <span className={s.badge}>
                                {!f.is_published
                                  ? "Draft"
                                  : f.version !== f.published_version
                                    ? "Published · draft changes"
                                    : "Published"}
                              </span>
                            </div>
                            <div className={s.actions}>
                              <button
                                disabled={busy}
                                onClick={() => setPreview(f)}
                              >
                                Preview draft
                              </button>
                              <button disabled={busy} onClick={() => edit(f)}>
                                Edit
                              </button>
                              {(!f.is_published ||
                                f.version !== f.published_version) && (
                                <button
                                  className={s.primary}
                                  disabled={busy}
                                  onClick={() => publish(f, "publish")}
                                >
                                  {f.match_status === "completed"
                                    ? "Publish result"
                                    : "Publish fixture"}
                                </button>
                              )}
                              {f.is_published && (
                                <button
                                  disabled={busy}
                                  onClick={() => publish(f, "unpublish")}
                                >
                                  Unpublish
                                </button>
                              )}
                            </div>
                          </article>
                        ))}
                      </div>
                      {!data.fixtures.length && (
                        <p className={s.empty}>
                          No fixtures match this selection.
                        </p>
                      )}
                      {data.pages > 1 && (
                        <div className={s.pagination}>
                          <button
                            disabled={page === 1}
                            onClick={() => setPage((x) => x - 1)}
                          >
                            Previous
                          </button>
                          <span>
                            Page {page} of {data.pages}
                          </span>
                          <button
                            disabled={page === data.pages}
                            onClick={() => setPage((x) => x + 1)}
                          >
                            Next
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
              {tab === "setup" && (
                <div className={s.setupGrid}>
                  <section className={s.panel}>
                    <h2>Participating teams</h2>
                    <p className={s.muted}>
                      Each school or club is linked to a {group.category} team
                      for {group.season}.
                    </p>
                    <ul>
                      {teams.map((t) => (
                        <li key={t.id}>
                          {t.organisation} · {t.name}
                        </li>
                      ))}
                    </ul>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const b = formObject(e);
                        run(
                          () =>
                            api(`admin/groups/${group.id}/teams`, "POST", {
                              ...b,
                              version: group.version,
                            }),
                          "Team added to this competition.",
                        );
                      }}
                    >
                      <label>
                        School or club
                        <select required name="organisation_id" defaultValue="">
                          <option value="" disabled>
                            Select a school or club
                          </option>
                          {catalog.organisations
                            .filter(
                              (o) =>
                                !teams.some((t) => t.organisation_id === o.id),
                            )
                            .map((o) => (
                              <option value={o.id} key={o.id}>
                                {o.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button className={s.primary} disabled={busy}>
                        Add team
                      </button>
                    </form>
                  </section>
                  <section className={s.panel}>
                    <h2>Calculation rules</h2>
                    <p className={s.muted}>
                      Confirm the organiser’s points rules. Bonus points are
                      captured per result. Calculated tables are provisional and
                      use points, points difference, then points scored. For
                      other tie-breaks, enter the official positions in
                      Standings.
                    </p>
                    <form
                      key={group.id + ":" + group.version}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const b = formObject(e);
                        run(
                          () =>
                            api("admin/groups/" + group.id, "PATCH", {
                              ...group,
                              rules: {
                                win: Number(b.win),
                                draw: Number(b.draw),
                                loss: Number(b.loss),
                                confirmed: b.confirmed === "on",
                              },
                            }),
                          "Points rules saved. Recalculate and review the standings draft.",
                        );
                      }}
                    >
                      <div className={s.fields}>
                        {(["win", "draw", "loss"] as const).map((k) => (
                          <label key={k}>
                            {k[0].toUpperCase() + k.slice(1)} points
                            <input
                              name={k}
                              type="number"
                              min={0}
                              max={20}
                              required
                              defaultValue={group.rules[k]}
                            />
                          </label>
                        ))}
                      </div>
                      <label className={s.checkbox}>
                        <input
                          name="confirmed"
                          type="checkbox"
                          defaultChecked={group.rules.confirmed}
                        />
                        I have checked these points rules with the organiser.
                      </label>
                      <button className={s.primary} disabled={busy}>
                        Save rules
                      </button>
                    </form>
                  </section>
                </div>
              )}
              {tab === "standings" && (
                <section className={s.panel}>
                  <h2>Review and publish the log</h2>
                  <p className={s.muted}>
                    Only published, completed fixtures marked as league matches
                    contribute to a calculation. Imported historical games are
                    excluded until their stage is checked. You can also enter an
                    official table from the organiser. Saving a draft does not
                    change the published table.
                  </p>
                  <div className={s.actions}>
                    <button
                      disabled={busy || !group.rules.confirmed || !teams.length}
                      onClick={() => logAction("calculate")}
                    >
                      Calculate provisional draft
                    </button>
                    <button
                      disabled={busy || !teams.length}
                      onClick={() =>
                        setDraft({
                          basis: "official",
                          source_label: "",
                          source_url: "",
                          note: "",
                          rows: teams.map((t, i) => ({
                            team_id: t.id,
                            position: i + 1,
                            played: 0,
                            won: 0,
                            drawn: 0,
                            lost: 0,
                            points_for: 0,
                            points_against: 0,
                            difference: 0,
                            bonus: 0,
                            adjustment: 0,
                            points: 0,
                            note: "",
                          })),
                        })
                      }
                    >
                      Enter official table
                    </button>
                    {group.standings_draft && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          setDraft(structuredClone(group.standings_draft!))
                        }
                      >
                        Reload saved draft
                      </button>
                    )}
                  </div>
                  {!group.rules.confirmed && (
                    <p className={s.notice}>
                      Confirm points rules under Teams & rules before
                      calculating a table.
                    </p>
                  )}
                  {draft && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        logAction("save", draft);
                      }}
                    >
                      <div className={s.fields}>
                        <label>
                          Table status
                          <select
                            value={draft.basis}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                basis: e.target.value as Standing["basis"],
                              })
                            }
                          >
                            <option value="provisional">Provisional</option>
                            <option value="official">Official</option>
                          </select>
                        </label>
                        <label>
                          Source / organiser
                          <input
                            required
                            value={draft.source_label}
                            maxLength={200}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                source_label: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Source URL
                          <input
                            type="url"
                            required={draft.basis === "official"}
                            value={draft.source_url}
                            onChange={(e) =>
                              setDraft({ ...draft, source_url: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Publication notes
                        <textarea
                          value={draft.note}
                          maxLength={2000}
                          onChange={(e) =>
                            setDraft({ ...draft, note: e.target.value })
                          }
                        />
                      </label>
                      <div
                        className={s.tableScroll}
                        role="region"
                        aria-label="Edit standings"
                        tabIndex={0}
                      >
                        <table className={s.editTable}>
                          <thead>
                            <tr>
                              <th>Team</th>
                              {[
                                "Pos",
                                "P",
                                "W",
                                "D",
                                "L",
                                "For",
                                "Against",
                                "Bonus",
                                "Adjustment",
                                "Pts",
                                "Adjustment note",
                              ].map((h) => (
                                <th key={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {draft.rows.map((r, index) => (
                              <tr key={r.team_id}>
                                <th scope="row">
                                  {
                                    teams.find((t) => t.id === r.team_id)
                                      ?.organisation
                                  }
                                </th>
                                {(
                                  [
                                    "position",
                                    "played",
                                    "won",
                                    "drawn",
                                    "lost",
                                    "points_for",
                                    "points_against",
                                    "bonus",
                                    "adjustment",
                                    "points",
                                    "note",
                                  ] as const
                                ).map((k) => (
                                  <td key={k}>
                                    <input
                                      aria-label={`${teams.find((t) => t.id === r.team_id)?.organisation} ${k}`}
                                      type={k === "note" ? "text" : "number"}
                                      min={
                                        k === "adjustment" || k === "points"
                                          ? -1000
                                          : k === "position"
                                            ? 1
                                            : 0
                                      }
                                      required={k !== "note"}
                                      value={r[k]}
                                      onChange={(e) =>
                                        setDraft({
                                          ...draft,
                                          rows: draft.rows.map((row, i) =>
                                            i === index
                                              ? {
                                                  ...row,
                                                  [k]:
                                                    k === "note"
                                                      ? e.target.value
                                                      : Number(e.target.value),
                                                }
                                              : row,
                                          ),
                                        })
                                      }
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className={s.legend}>
                        P: played · W: wins · D: draws · L: losses · Pts: total
                        competition points, including bonuses and adjustments.
                        Enter an explanation for any adjustment.
                      </p>
                      <button className={s.primary} disabled={busy}>
                        Save standings draft
                      </button>
                    </form>
                  )}
                  <div className={s.publishBar}>
                    {group.standings_draft_stale && group.standings_draft && (
                      <p className={s.notice}>
                        Results, teams or rules have changed. Recalculate, or
                        review and save the draft before publishing.
                      </p>
                    )}
                    <p>
                      {group.standings_draft
                        ? "Publish the saved draft when your review is complete."
                        : "Save a standings draft before publishing."}
                    </p>
                    <button
                      className={s.primary}
                      disabled={
                        busy ||
                        !group.standings_draft ||
                        group.standings_draft_stale ||
                        JSON.stringify(draft) !==
                          JSON.stringify(group.standings_draft)
                      }
                      onClick={() => logAction("publish")}
                    >
                      Publish saved standings
                    </button>
                    {group.has_standings && (
                      <button
                        disabled={busy}
                        onClick={() => logAction("unpublish")}
                      >
                        Unpublish log
                      </button>
                    )}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
      {modal === "group" && catalog && (
        <Dialog
          title="New competition division"
          onClose={() => !busy && setModal(null)}
        >
          {error && (
            <p role="alert" className={s.notice}>
              {error}
            </p>
          )}
          <form onSubmit={createGroup}>
            <div className={s.fields}>
              <label>
                Competition name
                <input
                  name="name"
                  required
                  maxLength={160}
                  defaultValue="Virseker Noordvaal Cup"
                />
              </label>
              <label>
                Season
                <input
                  name="season"
                  type="number"
                  min={2000}
                  max={2200}
                  required
                  defaultValue={new Date().getFullYear()}
                />
              </label>
              <label>
                Sport
                <select
                  name="sport_id"
                  required
                  defaultValue={
                    catalog.sports.find((x) => x.name === "Rugby")?.id
                  }
                >
                  {catalog.sports.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Division
                <input
                  name="division"
                  list="competition-divisions"
                  required
                  maxLength={100}
                />
                <datalist id="competition-divisions">
                  {[...new Set(catalog.groups.map((g) => g.division))].map(
                    (v) => (
                      <option key={v} value={v} />
                    ),
                  )}
                </datalist>
              </label>
              <label>
                Age group / team level
                <input
                  name="category"
                  list="competition-categories"
                  required
                  maxLength={80}
                  placeholder="e.g. U15A"
                />
                <datalist id="competition-categories">
                  {[...new Set(catalog.groups.map((g) => g.category))].map(
                    (v) => (
                      <option key={v} value={v} />
                    ),
                  )}
                </datalist>
              </label>
            </div>
            <p className={s.muted}>
              Create a separate division for each season and team level.
              Identity fields stay fixed once created.
            </p>
            <button className={s.primary} disabled={busy}>
              Create competition
            </button>
          </form>
        </Dialog>
      )}
      {modal === "fixture" && group && (
        <Dialog
          title={fixture ? "Edit fixture / result" : "Add fixture"}
          onClose={() => !busy && setModal(null)}
        >
          {error && (
            <p role="alert" className={s.notice}>
              {error}
            </p>
          )}
          <p className={s.muted}>{groupLabel(group)}</p>
          <form onSubmit={saveFixture}>
            <div className={s.fields}>
              {[
                ["home_team_id", "Home team"],
                ["away_team_id", "Away team"],
              ].map(([name, label]) => (
                <label key={name}>
                  {label}
                  <select
                    required
                    name={name}
                    defaultValue={
                      fixture?.[name as "home_team_id" | "away_team_id"] || ""
                    }
                  >
                    <option disabled value="">
                      Choose a team
                    </option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.organisation} · {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Match date
                <input
                  type="date"
                  required
                  name="match_date"
                  min={`${group.season}-01-01`}
                  max={`${group.season}-12-31`}
                  defaultValue={fixture?.match_date || ""}
                />
              </label>
              <label>
                Kick-off (SAST, optional)
                <input
                  type="time"
                  name="kickoff"
                  defaultValue={fixture?.kickoff?.slice(0, 5) || ""}
                />
              </label>
              <label>
                Venue
                <input
                  name="venue"
                  maxLength={200}
                  defaultValue={fixture?.venue || ""}
                />
              </label>
              <label>
                Round / stage
                <input
                  name="round"
                  maxLength={200}
                  defaultValue={fixture?.round || ""}
                  placeholder="e.g. Round 1 or semi-final"
                />
              </label>
              <label>
                Match status
                <select
                  name="match_status"
                  value={matchStatus}
                  onChange={(e) => setMatchStatus(e.target.value)}
                >
                  <option value="scheduled">Scheduled</option>
                  <option value="completed">Completed</option>
                  <option value="postponed">Postponed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              {matchStatus === "completed" && (
                <>
                  {[
                    ["home_score", "Home score"],
                    ["away_score", "Away score"],
                    ["home_bonus", "Home bonus points"],
                    ["away_bonus", "Away bonus points"],
                  ].map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        required
                        name={key}
                        min={0}
                        max={key.includes("bonus") ? 10 : 1000}
                        defaultValue={
                          fixture?.[key as "home_score"] ??
                          (key.includes("bonus") ? 0 : "")
                        }
                      />
                    </label>
                  ))}
                </>
              )}
            </div>
            <label className={s.checkbox}>
              <input
                name="counts_for_log"
                type="checkbox"
                defaultChecked={fixture?.counts_for_log || false}
              />
              League match: include this result in calculated standings
            </label>
            <p className={s.muted}>
              Leave this unchecked for knockout games, friendlies or fixtures
              whose stage has not been confirmed.
            </p>
            <div className={s.fields}>
              <label>
                Source / organiser
                <input
                  required
                  name="source_label"
                  maxLength={200}
                  defaultValue={fixture?.source_label || ""}
                />
              </label>
              <label>
                Source URL (optional)
                <input
                  type="url"
                  name="source_url"
                  defaultValue={fixture?.source_url || ""}
                />
              </label>
            </div>
            <label>
              Notes
              <textarea
                name="decision_note"
                maxLength={2000}
                defaultValue={fixture?.decision_note || ""}
              />
            </label>
            <button className={s.primary} disabled={busy}>
              Save draft
            </button>
            <p className={s.muted}>
              The published version stays unchanged until you publish this
              draft.
            </p>
          </form>
        </Dialog>
      )}
      {preview && (
        <Dialog title="Preview fixture draft" onClose={() => setPreview(null)}>
          <FixtureDetails fixture={preview} />
          <p className={s.notice}>
            This is the admin draft. It may differ from the published fixture.
          </p>
        </Dialog>
      )}
    </div>
  );
}
