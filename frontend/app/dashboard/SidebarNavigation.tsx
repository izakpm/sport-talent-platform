"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import s from "./sidebar-navigation.module.css";
export default function SidebarNavigation({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className: string;
  label: string;
}) {
  const nav = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({
    before: false,
    after: false,
    horizontal: false,
  });
  const path = usePathname();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("Menu");
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const media = window.matchMedia("(max-width: 700px)");
    const measure = () => {
      const horizontal = media.matches;
      const active = el.querySelector('[aria-current="page"]');
      setCurrent(
        active?.querySelector("span:last-child")?.textContent || "Menu",
      );
      const start = horizontal ? el.scrollLeft : el.scrollTop;
      const size = horizontal ? el.clientWidth : el.clientHeight;
      const total = horizontal ? el.scrollWidth : el.scrollHeight;
      setEdges((old) => {
        const next = {
          before: start > 2,
          after: start + size < total - 2,
          horizontal,
        };
        return old.before === next.before &&
          old.after === next.after &&
          old.horizontal === horizontal
          ? old
          : next;
      });
    };
    const resize = new ResizeObserver(measure);
    const observe = () => {
      resize.disconnect();
      resize.observe(el);
      Array.from(el.children).forEach((child) => resize.observe(child));
      measure();
    };
    const mutation = new MutationObserver(observe);
    mutation.observe(el, { childList: true, subtree: true });
    observe();
    el.addEventListener("scroll", measure, { passive: true });
    media.addEventListener("change", measure);
    const frame = requestAnimationFrame(() => {
      el.querySelector('[aria-current="page"]')?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
      measure();
    });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      el.removeEventListener("scroll", measure);
      media.removeEventListener("change", measure);
    };
  }, [path]);
  function scroll(direction: number) {
    const el = nav.current;
    if (!el) return;
    const amount =
      Math.max(
        120,
        (edges.horizontal ? el.clientWidth : el.clientHeight) * 0.7,
      ) * direction;
    el.scrollBy({
      [edges.horizontal ? "left" : "top"]: amount,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <div className={s.wrapper} data-open={open}>
      <button
        type="button"
        className={s.mobileToggle}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{current}</span>
        <span>
          {open ? "Close menu" : "Menu"}{" "}
          <span aria-hidden="true">{open ? "×" : "☰"}</span>
        </span>
      </button>
      <nav
        id={menuId}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            (
              e.currentTarget.previousElementSibling as HTMLButtonElement
            )?.focus();
          }
        }}
        ref={nav}
        className={`${className} ${s.scroller}`}
        aria-label={label}
      >
        {children}
      </nav>
      {edges.before && (
        <button
          className={`${s.hint} ${s.before}`}
          aria-label={
            edges.horizontal
              ? "Show earlier menu items"
              : "Show menu items above"
          }
          onClick={() => scroll(-1)}
        >
          <svg
            viewBox="0 0 20 20"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="m5 12 5-5 5 5" />
          </svg>
        </button>
      )}
      {edges.after && (
        <button
          className={`${s.hint} ${s.after}`}
          aria-label={
            edges.horizontal ? "Show more menu items" : "Show menu items below"
          }
          onClick={() => scroll(1)}
        >
          <svg
            viewBox="0 0 20 20"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="m5 8 5 5 5-5" />
          </svg>
        </button>
      )}
    </div>
  );
}
