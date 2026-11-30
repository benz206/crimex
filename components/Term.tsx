"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GLOSSARY, type GlossaryTerm } from "@/lib/glossary";

const POPOVER_WIDTH_PX = 224;
const EDGE_GAP_PX = 8;

export function Term({ term, children }: { term: GlossaryTerm; children: ReactNode }) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );

  const close = useCallback(() => setPosition(null), []);

  const toggle = useCallback(() => {
    if (position) {
      setPosition(null);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(POPOVER_WIDTH_PX, window.innerWidth - EDGE_GAP_PX * 2);
    const centered = rect.left + rect.width / 2 - width / 2;
    const left = Math.max(EDGE_GAP_PX, Math.min(centered, window.innerWidth - width - EDGE_GAP_PX));
    setPosition({ top: rect.bottom + 4, left, width });
  }, [position]);

  useEffect(() => {
    if (!position) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setPosition(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPosition(null);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [position, close]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="cursor-pointer underline decoration-white/40 decoration-dotted underline-offset-2 hover:decoration-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
        aria-expanded={position !== null}
        aria-controls={id}
        onClick={toggle}
      >
        {children}
      </button>
      {position &&
        createPortal(
          <span
            ref={popoverRef}
            id={id}
            role="note"
            className="ui-panel-strong fixed z-50 block px-3 py-2 text-left text-[11px] font-normal leading-4 text-white/85"
            style={{ top: position.top, left: position.left, width: position.width }}
          >
            {GLOSSARY[term]}
          </span>,
          document.body,
        )}
    </>
  );
}
