import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 紙の左右の、印字できない余白（片側・px）。用紙の幅と印字できる幅の差の半分。
 * プレビューの見た目だけに使う（印字の HTML・CSS は変えない）。
 */
export function previewPaperSideMarginPx(paperWidthMm: 58 | 80): number {
  const printableMm = paperWidthMm === 58 ? 48 : 72;
  return Math.round(((paperWidthMm - printableMm) / 2) * 96 / 25.4);
}

export function ReceiptLayoutPreview({ html, widthPx, viewportPx, horizontalScale = 1, refreshKey, paperWidthMm }: {
  html: string; widthPx: number; viewportPx: number; horizontalScale?: number; refreshKey?: boolean;
  /** 渡すと、紙の左右の余白（印字できない幅）もプレビューに出す。印字は変わらない */
  paperWidthMm?: 58 | 80;
}) {
  const sidePx = paperWidthMm ? previewPaperSideMarginPx(paperWidthMm) : 0;
  // 紙の全体の幅（印字できる幅＋左右の余白）。狭い画面ではこの幅ごと縮める
  const sheetPx = widthPx + sidePx * 2;
  const frame = useRef<HTMLIFrameElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(600);
  // 幅の狭い画面（iPhone など）では、用紙の幅のまま縮めて全体を見せる（右が切れないように）
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const avail = el.clientWidth;
      setScale(avail > 0 && avail < sheetPx + 2 ? avail / (sheetPx + 2) : 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheetPx]);
  const fit = useCallback(() => {
    // スクリプトは動かさない（sandbox に allow-scripts を付けない）。高さを読むため同じ origin だけ許す
    const doc = frame.current?.contentDocument;
    // documentElementのscrollHeightは以前のiframe高さを含み、短く戻せないためbodyを測る。
    if (doc?.body) {
      // 先頭見出しのmarginがbodyの外へ相殺される場合も末尾を欠かさない。
      const bottom = (doc.body.getBoundingClientRect?.().bottom || 0) + (doc.documentElement?.scrollTop || 0);
      setHeight(Math.max(200, doc.body.scrollHeight, bottom) + 4);
    }
  }, []);
  useEffect(() => {
    const id = window.requestAnimationFrame(fit);
    return () => window.cancelAnimationFrame(id);
  }, [viewportPx, fit, refreshKey]);
  const uniformScale = widthPx / (viewportPx * horizontalScale) * scale;
  return (
    <div ref={box} className="RL-preview-box">
      <div
        className="RL-preview-sheet"
        data-side-margin-px={sidePx}
        style={sidePx > 0
          ? { width: (sheetPx + 2) * scale, margin: "0 auto", padding: `0 ${sidePx * scale}px`, boxSizing: "border-box", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.18)" }
          : { width: (widthPx + 2) * scale, margin: "0 auto" }}
      >
      <div style={{ width: (widthPx + 2) * scale, height: height * uniformScale, margin: "0 auto", overflow: "hidden" }}>
        <div
          className="RL-preview-paper"
          style={{ width: viewportPx, transform: horizontalScale === 1 ? `scale(${uniformScale})` : `scale(${uniformScale * horizontalScale}, ${uniformScale})`, transformOrigin: "top left", ...(sidePx > 0 ? { boxShadow: "none" } : {}) }}
        >
          <iframe
            ref={frame}
            title="レシートのプレビュー"
            sandbox="allow-same-origin"
            srcDoc={html}
            onLoad={fit}
            style={{ width: viewportPx, height, border: 0, display: "block", background: "#fff" }}
          />
        </div>
      </div>
      </div>
    </div>
  );
}
