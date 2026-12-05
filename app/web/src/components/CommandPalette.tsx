import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";

export interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  href?: string;
  onSelect?: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: PaletteAction[];
}

export function CommandPalette({ open, onClose, actions }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? actions.filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.group.toLowerCase().includes(q) ||
          (a.hint ?? "").toLowerCase().includes(q)
      )
    : actions;

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        const chosen = filtered[activeIndex];
        if (chosen.href) window.open(chosen.href, "_blank", "noopener,noreferrer");
        chosen.onSelect?.();
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "5rem var(--ui-s4) var(--ui-s4)",
        background: "oklch(0.08 0.02 262 / 0.72)",
        backdropFilter: "blur(4px)",
      }}
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="panel"
        style={{
          inlineSize: "100%",
          maxInlineSize: "36rem",
          overflow: "hidden",
          boxShadow: "var(--ui-shadow-pop)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--ui-s3)",
            padding: "var(--ui-s3) var(--ui-s4)",
            borderBlockEnd: "1px solid var(--ui-border)",
          }}
        >
          <Search aria-hidden="true" style={{ inlineSize: "1rem", blockSize: "1rem", color: "var(--ui-text-3)", flex: "none" }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to module, open Arbiscan, or run an action…"
            style={{
              inlineSize: "100%",
              background: "transparent",
              border: 0,
              color: "var(--ui-text-1)",
              fontSize: "var(--ui-fs-base)",
              outline: "none",
            }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="btn btn--ghost btn--icon"
            style={{ blockSize: "2rem", inlineSize: "2rem", flex: "none" }}
          >
            <X aria-hidden="true" />
          </button>
        </div>

        <ul
          role="listbox"
          style={{
            listStyle: "none",
            margin: 0,
            padding: "var(--ui-s2)",
            maxBlockSize: "20rem",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "2px",
          }}
        >
          {filtered.length === 0 ? (
            <li
              style={{
                padding: "var(--ui-s6) var(--ui-s3)",
                textAlign: "center",
                fontSize: "var(--ui-fs-xs)",
                color: "var(--ui-text-3)",
              }}
            >
              No matching commands.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <li key={item.id} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.href) window.open(item.href, "_blank", "noopener,noreferrer");
                      item.onSelect?.();
                      onClose();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "var(--ui-s3)",
                      inlineSize: "100%",
                      padding: "var(--ui-s2) var(--ui-s3)",
                      border: 0,
                      borderRadius: "var(--ui-r-md)",
                      cursor: "pointer",
                      textAlign: "start",
                      fontSize: "var(--ui-fs-sm)",
                      background: selected ? "var(--ui-surface-3)" : "transparent",
                      color: selected ? "var(--ui-text-1)" : "var(--ui-text-2)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--ui-s3)" }}>
                      <span
                        className="badge"
                        style={{ textTransform: "uppercase", letterSpacing: "var(--ui-ls-wide)" }}
                      >
                        {item.group}
                      </span>
                      <span style={{ fontWeight: 600 }}>{item.label}</span>
                    </div>
                    {item.hint ? (
                      <span className="mono muted" style={{ fontSize: "var(--ui-fs-2xs)" }}>
                        {item.hint}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
