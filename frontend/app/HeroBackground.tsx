"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./home.module.css";

const slides = Array.from({ length: 8 }, (_, i) => [
  `/home-hero/rugby-${i + 1}.webp`,
  `/home-hero/hockey-${i + 1}.webp`,
  // Spread the two netball scenes evenly through the full rotation.
  ...(i === 1 ? ["/home-hero/netball-1.webp"] : []),
  ...(i === 5 ? ["/home-hero/netball-2.webp"] : []),
]).flat();

export default function HeroBackground() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const loaded = useRef(new Set<number>());
  const next = (active + 1) % slides.length;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setInterval(() => {
      // Keep the current image until the next has decoded; never fade to a blank frame.
      if (!document.hidden && loaded.current.has(next)) setActive(next);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [next, paused, reducedMotion]);

  return (
    <>
      <div className={styles.heroSlides} aria-hidden="true">
        {slides.map((src, index) => (
          (index <= active || loaded.current.has(index) || (!reducedMotion && index === next)) && (
            <Image
              key={src}
              src={src}
              alt=""
              fill
              sizes="100vw"
              preload={index === 0}
              loading={index === 0 ? undefined : "eager"}
              className={`${styles.heroImage} ${styles.heroSlide} ${index === active ? styles.heroSlideActive : ""}`}
              onLoad={() => loaded.current.add(index)}
            />
          )
        ))}
      </div>
      {!reducedMotion && (
        <button
          type="button"
          className={styles.heroPause}
          onClick={() => setPaused(value => !value)}
          aria-label={paused ? "Play background slideshow" : "Pause background slideshow"}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
            {paused ? <path d="M5 3 13 8 5 13Z" /> : <path d="M4 3h3v10H4zM9 3h3v10H9z" />}
          </svg>
        </button>
      )}
    </>
  );
}
