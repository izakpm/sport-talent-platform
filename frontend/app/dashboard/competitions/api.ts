import { fetchWithAuth } from "../../lib/api";
export type Group = {
  id: string;
  name: string;
  season: number;
  sport_id: string;
  sport: string;
  division: string;
  category: string;
  version: number;
  rules: { win: number; draw: number; loss: number; confirmed: boolean };
  standings_draft?: Standing | null;
  standings_draft_stale?: boolean;
  standings_published?: Standing | null;
  has_standings: boolean;
  standings_published_at: string | null;
};
export type Team = {
  id: string;
  name: string;
  organisation: string;
  organisation_id: string;
  logo_url: string | null;
  season: number;
  sport: string;
  group_ids: string[];
};
export type Row = {
  team_id: string;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points_for: number;
  points_against: number;
  difference: number;
  bonus: number;
  adjustment: number;
  points: number;
  note: string;
  team?: Team;
};
export type Standing = {
  basis: "official" | "provisional";
  source_label: string;
  source_url: string;
  note: string;
  rows: Row[];
};
export type Catalog = {
  can_manage: boolean;
  groups: Group[];
  teams: Team[];
  sports: { id: string; name: string }[];
  organisations: { id: string; name: string; type: string }[];
};
export type Fixture = {
  id: string;
  group_id: string;
  match_date: string;
  kickoff: string | null;
  match_status: string;
  home_team_id: string;
  away_team_id: string;
  home_score: number | null;
  away_score: number | null;
  home_bonus: number;
  away_bonus: number;
  counts_for_log: boolean;
  venue: string;
  round: string;
  decision_note: string;
  source_label: string;
  source_url: string;
  version: number;
  is_published: boolean;
  published_version: number | null;
  home: Team;
  away: Team;
  group: Group;
};
export type Filters = {
  season: string;
  sport_id: string;
  competition: string;
  division: string;
  category: string;
  organisation_id: string;
};
export const blankFilters: Filters = {
  season: "",
  sport_id: "",
  competition: "",
  division: "",
  category: "",
  organisation_id: "",
};
export const divisionName: Record<string, string> = {
  beker: "Cup",
  plaat: "Plate",
  skild: "Shield",
  "bowl-oos": "Bowl East",
  "bowl-wes": "Bowl West",
};
export const groupLabel = (g: Group) =>
  `${g.name} · ${g.season} · ${divisionName[g.division] || g.division} · ${g.category}`;
export async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetchWithAuth("/competitions/" + path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!r) throw Error("Please sign in again.");
  const d = await r.json();
  if (!r.ok)
    throw Error(
      Array.isArray(d.message)
        ? d.message.join(" ")
        : d.message || "Unable to load competitions.",
    );
  return d;
}
