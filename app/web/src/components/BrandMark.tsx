export function BrandMark() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--ui-s3)" }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 32 32"
        style={{ inlineSize: "2rem", blockSize: "2rem", flex: "none" }}
        role="img"
        aria-label="Guardrail brand mark"
      >
        <title>Guardrail</title>
        <rect
          x="2"
          y="2"
          width="28"
          height="28"
          rx="7"
          fill="var(--ui-surface-2)"
          stroke="var(--ui-border-strong)"
          strokeWidth="1.5"
        />
        <path
          d="M16 6.5L23.5 9.5V15.5C23.5 20.2 20.2 23.8 16 25.5C11.8 23.8 8.5 20.2 8.5 15.5V9.5L16 6.5Z"
          fill="none"
          stroke="var(--ui-text-3)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 16L14.9 18.4L19.8 13.4"
          fill="none"
          stroke="var(--ui-text-1)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div style={{ lineHeight: "var(--ui-lh-tight)" }}>
        <div style={{ fontSize: "var(--ui-fs-base)", fontWeight: 600, letterSpacing: "var(--ui-ls-tight)", color: "var(--ui-text-1)" }}>
          Guardrail
        </div>
        <div
          style={{
            fontSize: "var(--ui-fs-2xs)",
            fontWeight: 600,
            letterSpacing: "var(--ui-ls-wide)",
            textTransform: "uppercase",
            color: "var(--ui-text-3)",
          }}
        >
          Arbitrum Sepolia
        </div>
      </div>
    </div>
  );
}
