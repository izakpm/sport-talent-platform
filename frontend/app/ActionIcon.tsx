/** Decorative brand mark for actions; the link or button supplies its label. */
export default function ActionIcon() {
  return (
    <img
      src="/apple-touch-icon_yellow.png"
      alt=""
      aria-hidden="true"
      width={20}
      height={20}
      draggable={false}
      style={{
        display: "inline-block",
        position: "static",
        width: 20,
        height: 20,
        minWidth: 20,
        maxWidth: "none",
        flexShrink: 0,
        objectFit: "contain",
        verticalAlign: "middle",
        margin: "0 0 0 4px",
        padding: 2,
        boxSizing: "border-box",
        border: 0,
        borderRadius: "50%",
        background: "#0b2130",
        opacity: 1,
        transform: "none",
      }}
    />
  );
}
