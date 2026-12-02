/** A quiet affordance for a clickable row or card that opens more detail. */
export default function DisclosureIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, opacity: 0.55, verticalAlign: "middle" }}
    >
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}
