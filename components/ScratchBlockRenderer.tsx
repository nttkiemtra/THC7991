import React, { useEffect, useRef, useState } from "react";
import { renderScratchToSvg } from "../utils/scratchblocksHelper";

interface ScratchBlockRendererProps {
  code: string;
  scale?: number;
  className?: string;
  inline?: boolean;
}

const ScratchBlockRenderer: React.FC<ScratchBlockRendererProps> = ({
  code,
  scale = 0.85,
  className = "",
  inline = false,
}) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    try {
      const { svg } = renderScratchToSvg(code, scale);
      el.innerHTML = "";
      el.appendChild(svg);
      setRenderError(null);
    } catch (err: any) {
      console.error("ScratchBlockRenderer error:", err);
      setRenderError(err?.message || "Lỗi hiển thị khối lệnh Scratch");
    }
  }, [code, scale]);

  if (renderError) {
    return (
      <pre className="my-1.5 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-mono text-slate-800 whitespace-pre-wrap overflow-x-auto">
        {code}
      </pre>
    );
  }

  return (
    <span
      className={`scratchblocks-wrapper ${
        inline
          ? "inline-block align-middle my-1 mx-0.5"
          : "block my-2"
      } max-w-full overflow-x-auto rounded-lg bg-slate-50/75 border border-slate-200/80 px-2.5 py-2 ${className}`}
      style={{
        lineHeight: 1.2,
        textAlign: "left",
      }}
    >
      <span
        ref={containerRef}
        className="scratchblocks inline-block"
        style={{
          minWidth: "fit-content",
          overflow: "visible",
        }}
      />
    </span>
  );
};

export default ScratchBlockRenderer;
