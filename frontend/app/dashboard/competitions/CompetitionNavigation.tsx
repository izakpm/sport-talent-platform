"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import s from "./competitions.module.css";
export default function CompetitionNavigation() {
  const path = usePathname();
  const [manage, setManage] = useState(false);
  useEffect(() => {
    let active = true;
    api("capabilities")
      .then((d) => {
        if (active) setManage(d.can_manage);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <span className={s.navDivider}>COMPETITIONS</span>
      {[
        ["Fixtures", "/dashboard/fixtures", "▤"],
        ["Logs", "/dashboard/logs", "▥"],
        ...(manage
          ? [["Manage competitions", "/dashboard/competitions-admin", "⚙"]]
          : []),
      ].map(([name, href, icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
        >
          <span aria-hidden="true">{icon}</span>
          <span>{name}</span>
        </Link>
      ))}
    </>
  );
}
