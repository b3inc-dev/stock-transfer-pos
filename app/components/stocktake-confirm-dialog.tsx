/**
 * 管理画面の棚卸の「このグループを確定」「一括確定」の前に出す確認の窓（T さんの決定 #79 2026-12-26 18:13）。
 *
 * - 実数が入っていない行が無いとき: 何が起きるかを 1 文で書き、「確定する」「キャンセル」。
 * - 未入力の行があるとき: 「実数が入っていない行が N 件あります」＋未入力の商品を数件。
 *   ① 未入力の行は在庫を変えずに確定（おすすめ・最初から選ばれている）
 *   ② 未入力を 0 として確定（本当に 0 個のとき）
 *   ③ 戻って入力する（送らない）
 * - 送っている間は「確定しています…」で押せなくする。window.confirm / alert は使わない。
 *
 * 形は ConfirmAction（見出し・1 文・右下にキャンセルと実行）にそろえる。棚卸の画面は商品リストを自前の重ねた窓で
 * 出しているので、その上に重ねる自前の窓にしている（s-modal を自前の窓の中で開かない）。
 */
import { useEffect, useId, useRef, useState } from "react";
import type { UnenteredMode } from "../utils/stocktake-unentered";

export type StocktakeConfirmPreviewItem = { key: string; label: string };

export function StocktakeConfirmDialog({
  open,
  heading,
  description,
  unenteredCount,
  preview,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  heading: string;
  /** 未入力が無いときに出す 1 文（何が起きるか） */
  description: string;
  unenteredCount: number;
  preview: StocktakeConfirmPreviewItem[];
  busy: boolean;
  onConfirm: (mode: UnenteredMode) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<UnenteredMode>("keep");
  const baseId = "stocktake-confirm-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  // 開いたら「確定する」に focus を移す（キーボードで続けて操作できるように）
  useEffect(() => {
    if (open) confirmButtonRef.current?.focus();
  }, [open]);
  // 開くたびにおすすめ（在庫を変えない）に戻す
  useEffect(() => {
    if (open) setMode("keep");
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);
  if (!open) return null;

  const hasUnentered = unenteredCount > 0;
  const rest = unenteredCount - preview.length;
  const title = hasUnentered ? `実数が入っていない行が ${unenteredCount} 件あります` : heading;

  return (
    <div
      data-stocktake-confirm-dialog="true"
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
      }}
    >
      {/* 窓の外を押したら閉じる（送っている間は閉じない） */}
      <button
        type="button"
        aria-label="閉じる"
        tabIndex={-1}
        onClick={() => {
          if (!busy) onCancel();
        }}
        style={{ position: "absolute", inset: 0, background: "transparent", border: "none", cursor: busy ? "default" : "pointer" }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-title`}
        style={{
          backgroundColor: "white",
          borderRadius: "12px",
          padding: "20px",
          width: "min(480px, 92vw)",
          maxHeight: "85vh",
          overflow: "auto",
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.2)",
          position: "relative",
        }}
      >
        <h3 id={`${baseId}-title`} style={{ margin: "0 0 12px", fontSize: "16px", fontWeight: 600 }}>
          {title}
        </h3>
        {hasUnentered ? (
          <>
            <p style={{ margin: "0 0 8px", fontSize: "14px" }}>{heading}。未入力の行をどう扱うか選んでください。</p>
            <ul style={{ margin: "0 0 12px", paddingLeft: "20px", fontSize: "13px", color: "#616161" }}>
              {preview.map((p) => (
                <li key={p.key} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.label}</li>
              ))}
              {rest > 0 ? <li style={{ listStyle: "none", marginLeft: "-20px" }}>ほか {rest} 件</li> : null}
            </ul>
            <fieldset style={{ border: "none", margin: "0 0 16px", padding: 0 }} disabled={busy}>
              <legend style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>未入力の行の扱い</legend>
              <div style={{ display: "flex", gap: "8px", alignItems: "flex-start", padding: "8px 0" }}>
                <input id={`${baseId}-keep`} type="radio" name={`${baseId}-mode`} value="keep" checked={mode === "keep"} onChange={() => setMode("keep")} />
                <label htmlFor={`${baseId}-keep`} style={{ cursor: "pointer" }}>
                  <span style={{ fontSize: "14px", fontWeight: 600 }}>未入力の行は在庫を変えずに確定（おすすめ）</span>
                  <br />
                  <span style={{ fontSize: "13px", color: "#616161" }}>入力した行だけ在庫を実数に直します。</span>
                </label>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "flex-start", padding: "8px 0" }}>
                <input id={`${baseId}-zero`} type="radio" name={`${baseId}-mode`} value="zero" checked={mode === "zero"} onChange={() => setMode("zero")} />
                <label htmlFor={`${baseId}-zero`} style={{ cursor: "pointer" }}>
                  <span style={{ fontSize: "14px", fontWeight: 600 }}>未入力を 0 として確定</span>
                  <br />
                  <span style={{ fontSize: "13px", color: "#616161" }}>本当に 0 個のときだけ選んでください。未入力の行の在庫が 0 になります。</span>
                </label>
              </div>
            </fieldset>
          </>
        ) : (
          <p style={{ margin: "0 0 16px", fontSize: "14px" }}>{description}</p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            style={{ padding: "8px 14px", fontSize: "14px", borderRadius: "8px", border: "1px solid #8a8a8a", background: "#fff", color: "#303030", cursor: busy ? "not-allowed" : "pointer" }}
          >
            {hasUnentered ? "戻って入力する" : "キャンセル"}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(mode)}
            disabled={busy}
            aria-busy={busy || undefined}
            // 主のボタンは黒（UI_RULES の主ボタン）
            ref={confirmButtonRef}
            style={{ padding: "8px 14px", fontSize: "14px", borderRadius: "8px", border: "1px solid #303030", background: "#303030", color: "#fff", cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.7 : 1 }}
          >
            {busy ? "確定しています…" : "確定する"}
          </button>
        </div>
      </div>
    </div>
  );
}
