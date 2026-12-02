"use client";
import { useState } from "react";
import Link from "next/link";
import InlineVideo from "./InlineVideo";
import { Resource, topics, formats, actionLabel, durationLabel } from "./api";
import s from "./resources.module.css";
import ActionIcon from "@/app/ActionIcon";
export function Artwork({
  resource,
  className,
}: {
  resource: Resource;
  className?: string;
}) {
  const [portrait, setPortrait] = useState(false);
  return resource.thumbnail_url ? (
    <img
      className={className || `${s.art} ${portrait ? s.portraitArt : ""}`}
      onLoad={(event) =>
        setPortrait(
          event.currentTarget.naturalHeight > event.currentTarget.naturalWidth,
        )
      }
      src={resource.thumbnail_url}
      alt=""
      loading="lazy"
    />
  ) : (
    <div className={`${s.placeholder} ${className || ""}`} aria-hidden="true">
      {resource.format === "video"
        ? "▶"
        : resource.format === "audio"
          ? "♫"
          : "▤"}
    </div>
  );
}
export default function ResourceCard({
  resource: r,
  admin = false,
  basePath = "/dashboard/athlete/resources",
}: {
  resource: Resource;
  admin?: boolean;
  basePath?: string;
}) {
  const href = admin
    ? `/dashboard/resources-admin/${r.id}`
    : `${basePath}/${r.id}`;
  return (
    <article className={s.card}>
      <div className={s.postAuthor}>
        <span className={s.authorAvatar} aria-hidden="true">
          {r.author
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0])
            .join("") || "PV"}
        </span>
        <div>
          <strong>{r.author || "PlayVerified"}</strong>
          <span>{topics[r.topic]}</span>
        </div>
      </div>
      {!admin && r.format === "video" ? (
        <InlineVideo resource={r} />
      ) : (
        <Link
          href={href}
          className={s.posterLink}
          aria-label={`${admin ? "Manage" : actionLabel(r)}: ${r.title}`}
        >
          <Artwork resource={r} />
          {r.format === "video" && (
            <span className={s.playBadge} aria-hidden="true">
              ▶
            </span>
          )}
        </Link>
      )}
      <div className={s.cardBody}>
        <div className={s.meta}>
          <span className={s.tag}>{formats[r.format]}</span>
          <span>· {durationLabel(r)}</span>
          {admin && (
            <span className={s.status}>
              {r.status}
              {r.featured ? " · Featured" : ""}
            </span>
          )}
        </div>
        <h3>
          {!admin && r.format === "video" ? (
            r.title
          ) : (
            <Link href={href}>{r.title}</Link>
          )}
        </h3>
        <p>{r.summary || "Add a description before publishing."}</p>
        {(admin || r.format !== "video") && (
          <Link className={s.cta} href={href}>
            {admin ? "Manage resource" : actionLabel(r)} <ActionIcon />
          </Link>
        )}
      </div>
    </article>
  );
}
