"use client";
import { useEffect, useState } from "react";
import { fetchWithAuth } from "../lib/api";

type Option = { id: string; name: string };
/** Uses the shared catalog while retaining an existing record's saved value. */
export default function CatalogSelect({
  name,
  value,
  defaultValue = "",
  onChange,
  sport,
  required = false,
}: {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  sport?: string;
  required?: boolean;
}) {
  const [selected, setSelected] = useState(defaultValue);
  const [options, setOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const current = value ?? selected;
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setOptions([]);
    async function load() {
      const get = async (path: string): Promise<Option[]> => {
        const res = await fetchWithAuth(path);
        if (!res?.ok) throw Error("The list could not be loaded.");
        const rows = await res.json();
        if (!Array.isArray(rows)) throw Error("The list could not be loaded.");
        return rows;
      };
      try {
        const sports = await get("/sports");
        const match =
          sport === undefined
            ? null
            : sports.find((s) => s.name.toLowerCase() === sport.toLowerCase());
        const rows =
          sport === undefined
            ? sports
            : match
              ? await get(`/positions/${match.id}`)
              : [];
        if (active)
          setOptions(rows.sort((a, b) => a.name.localeCompare(b.name)));
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [sport, retry]);
  return (
    <>
      <select
        name={name}
        value={current}
        required={required}
        aria-busy={loading}
        onChange={(e) => {
          setSelected(e.target.value);
          onChange?.(e.target.value);
        }}
      >
        <option value="">
          {loading
            ? "Loading…"
            : error
              ? "List unavailable"
              : required
                ? "Select a sport"
                : "Not set"}
        </option>
        {current && !options.some((o) => o.name === current) && (
          <option value={current}>{current} (current value)</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.name}>
            {o.name}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert">
          {error}{" "}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </span>
      )}
      {!loading && !error && sport !== undefined && !options.length && (
        <small>No positions are listed for this sport yet.</small>
      )}
    </>
  );
}
