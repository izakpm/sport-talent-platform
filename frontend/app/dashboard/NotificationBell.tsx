"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { fetchWithAuth } from "../lib/api";
import s from "./notifications.module.css";
type Notice = {
  id: string;
  title: string;
  detail: string;
  href: string;
  action: boolean;
  count: number;
  read: boolean;
};
export default function NotificationBell() {
  const [items, setItems] = useState<Notice[]>([]),
    [count, setCount] = useState(0),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null);
  const path = usePathname(),
    router = useRouter();
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      try {
        const r = await fetchWithAuth("/notifications", { cache: "no-store" });
        if (!r?.ok) throw Error("Notifications could not be loaded.");
        const data = await r.json();
        if (!Array.isArray(data.items) || typeof data.count !== "number") throw Error("Invalid notifications response.");
        if (active) {
          setItems(data.items);
          setCount(data.count);
          setError("");
        }
      } catch {
        if (active) setError("Notifications could not be loaded.");
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    }
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("workspace-updated", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("workspace-updated", refresh);
    };
  }, [path, retry]);
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  async function read(ids: string[]) {
    setBusy(true);
    try {
      const r = await fetchWithAuth("/notifications/read", {
        method: "POST",
        body: JSON.stringify({ ids }),
      });
      if (!r?.ok) throw Error();
      setRetry((v) => v + 1);
    } catch {
      setError("Unable to mark messages as read. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.toolbar}>
      <div ref={ref} className={s.anchor}>
        <button
          ref={button}
          className={s.bell}
          aria-label={`Notifications${error ? ", unable to refresh" : count ? `, ${count} need attention` : loading ? ", loading" : ", none need attention"}`}
          aria-expanded={open}
          aria-controls="notification-panel"
          onClick={() => {
            setOpen((v) => !v);
            setRetry((v) => v + 1);
          }}
        >
          <svg
            width="23"
            height="23"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </svg>
          {(count > 0 || error) && (
            <span className={s.badge}>
              {error ? "!" : count > 99 ? "99+" : count}
            </span>
          )}
        </button>
        {open && (
          <section
            id="notification-panel"
            className={s.panel}
            aria-label="Notifications"
          >
            <header>
              <h2>Notifications</h2>
              <button
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                }}
                aria-label="Close notifications"
              >
                ×
              </button>
            </header>
            {error && (
              <p role="alert">
                {error}{" "}
                <button onClick={() => setRetry((v) => v + 1)}>Retry</button>
              </p>
            )}
            {loading ? (
              <p role="status">Loading…</p>
            ) : (
              <>
                {items.some((i) => !i.action && !i.read) && (
                  <button
                    className={s.mark}
                    disabled={busy}
                    onClick={() =>
                      read(
                        items
                          .filter((i) => !i.action && !i.read)
                          .map((i) => i.id),
                      )
                    }
                  >
                    Mark team updates as read
                  </button>
                )}
                {!items.length && !error && (
                  <p>You’re up to date. No approvals or recent team updates.</p>
                )}
                {items.some((i) => i.action) && <h3>Needs your attention</h3>}
                {items
                  .filter((i) => i.action)
                  .map((i) => (
                    <button
                      key={i.id}
                      className={s.item}
                      onClick={() => {
                        setOpen(false);
                        router.push(i.href);
                      }}
                    >
                      <strong>{i.title}</strong>
                      <span>{i.detail}</span>
                      <small>Action required</small>
                    </button>
                  ))}
                {items.some((i) => !i.action) && (
                  <h3>Team updates · last 30 days</h3>
                )}
                {items
                  .filter((i) => !i.action)
                  .map((i) => (
                    <button
                      key={i.id}
                      className={`${s.item} ${i.read ? s.read : ""}`}
                      onClick={() => {
                        if (!i.read) void read([i.id]);
                        setOpen(false);
                        router.push(i.href);
                      }}
                    >
                      <strong>
                        {!i.read && (
                          <span className={s.dot} aria-label="Unread" />
                        )}
                        {i.title}
                      </strong>
                      <span>{i.detail}</span>
                    </button>
                  ))}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
