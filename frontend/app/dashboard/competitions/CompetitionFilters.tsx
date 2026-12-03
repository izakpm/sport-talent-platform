"use client";
import { Catalog, Filters, blankFilters, divisionName } from "./api";
import s from "./competitions.module.css";
export default function CompetitionFilters({
  catalog: c,
  value: v,
  onChange,
}: {
  catalog: Catalog;
  value: Filters;
  onChange: (f: Filters) => void;
}) {
  const gs = c.groups.filter(
    (g) =>
      (!v.season || String(g.season) === v.season) &&
      (!v.sport_id || g.sport_id === v.sport_id) &&
      (!v.competition || g.name === v.competition),
  );
  const values = (key: "name" | "division" | "category") =>
    [
      ...new Set(
        (key === "name"
          ? c.groups.filter(
              (g) =>
                (!v.season || String(g.season) === v.season) &&
                (!v.sport_id || g.sport_id === v.sport_id),
            )
          : gs
        ).map((g) => g[key]),
      ),
    ].sort();
  const update = (key: keyof Filters, val: string) =>
    onChange({
      ...v,
      [key]: val,
      ...(["season", "sport_id"].includes(key)
        ? { competition: "", division: "", category: "" }
        : key === "competition"
          ? { division: "", category: "" }
          : {}),
    });
  const fields: [keyof Filters, string, { value: string; label: string }[]][] =
    [
      [
        "season",
        "Season",
        [...new Set(c.groups.map((g) => g.season))]
          .sort((a, b) => b - a)
          .map((x) => ({ value: String(x), label: String(x) })),
      ],
      [
        "sport_id",
        "Sport",
        c.sports
          .filter((sp) => c.groups.some((g) => g.sport_id === sp.id))
          .map((x) => ({ value: x.id, label: x.name })),
      ],
      [
        "competition",
        "Competition",
        values("name").map((x) => ({ value: x, label: x })),
      ],
      [
        "division",
        "Division",
        values("division").map((x) => ({
          value: x,
          label: divisionName[x] || x,
        })),
      ],
      [
        "category",
        "Age group / team",
        values("category").map((x) => ({ value: x, label: x })),
      ],
      [
        "organisation_id",
        "School or club",
        c.organisations
          .filter(
            (o) =>
              o.id === v.organisation_id ||
              c.teams.some(
                (t) =>
                  t.organisation_id === o.id &&
                  t.group_ids.some((id) => gs.some((g) => g.id === id)),
              ),
          )
          .map((o) => ({ value: o.id, label: o.name })),
      ],
    ];
  return (
    <div className={s.filters}>
      {fields.map(([key, label, options]) => (
        <label key={key}>
          {label}
          <select value={v[key]} onChange={(e) => update(key, e.target.value)}>
            <option value="">
              All{" "}
              {key === "organisation_id"
                ? "schools & clubs"
                : key === "category"
                  ? "teams"
                  : label.toLowerCase() + "s"}
            </option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button className={s.textButton} onClick={() => onChange(blankFilters)}>
        Reset filters
      </button>
    </div>
  );
}
