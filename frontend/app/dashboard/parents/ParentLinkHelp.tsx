"use client";
import { useEffect, useState } from "react";
import s from "../coaches/workspace.module.css";
export default function ParentLinkHelp() {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      setEmail(JSON.parse(localStorage.getItem("user") || "{}").email || "");
    } catch {}
  }, []);
  async function copy() {
    const text = `Please link to my PlayVerified athlete account${email ? ` (${email})` : ""}. Create a Parent / Guardian account at ${window.location.origin}/register?role=GUARDIAN, or log in. Open My children, choose Link an existing athlete and enter my athlete email. I will approve your request in Connections. You can then open your notification bell to approve my team invitation. The coach confirms my place last.`;
    try {
      await navigator.clipboard.writeText(text);
      setNotice(
        "Parent instructions copied. Share them privately with your parent.",
      );
    } catch {
      setNotice(
        "Copy the steps and your email below to share with your parent.",
      );
    }
  }
  return (
    <details
      style={{
        margin: "18px 0",
        padding: 14,
        border: "1px solid #d6dfe4",
        borderRadius: 8,
      }}
    >
      <summary style={{ cursor: "pointer", fontWeight: 650, minHeight: 32 }}>
        Need to link your parent?
      </summary>
      <ol style={{ paddingLeft: 20, lineHeight: 1.7 }}>
        <li>
          Your parent registers as a Parent / Guardian, or logs in to their own
          account.
        </li>
        <li>
          They open <strong>My children → Link an existing athlete</strong> and
          enter your athlete email
          {email && (
            <>
              : <strong style={{ overflowWrap: "anywhere" }}>{email}</strong>
            </>
          )}
          .
        </li>
        <li>
          You open <strong>Connections → Parents & guardians</strong> and
          approve their request. Only approve your own parent or legal guardian.
        </li>
        <li>
          Your parent approves the team invitation from their notification bell.
          Your coach confirms your place last.
        </li>
      </ol>
      <p>
        You already have an athlete account. Your parent should link it, not
        create another child profile.
      </p>
      <button type="button" className={s.secondary} onClick={copy}>
        Copy instructions for my parent
      </button>
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}
