import { canDiscardPendingOperation } from "./confirmOperationRetry.js";

// 前回の確定の結果が分からないまま残っているとき、画面の上に出し続ける案内（12/26 本番の店で、
// トーストだけでは「前の商品が消えない・足せない」理由が分からず固まって見えた）。
// リセットできない（canDiscardPendingOperation が false）ときだけ出す。UI_RULES 4 章: お知らせ枠は 1 つ。
// operation は confirmOperationRetry.js の残っている操作（lines・partial）。
// submitting 中は出さない（送る前に pending を入れるので、1 回目の確定中にも一瞬出てしまう）。
// showTotal=false: 調整は数量が実数（増減ではない）なので合計を出さない。
// eslint-disable-next-line react/prop-types
export function PendingConfirmBanner({ operation, submitting = false, showTotal = true }) {
  if (submitting || !operation || canDiscardPendingOperation(operation)) return null;
  // eslint-disable-next-line react/prop-types
  const lines = Array.isArray(operation.lines) ? operation.lines : [];
  const total = lines.reduce((s, l) => s + Math.abs(Number(l?.qty ?? l?.quantity) || 0), 0);
  return (
    <s-box padding="base" paddingBlockEnd="none">
      <s-banner tone="warning" heading="前回の確定がまだ終わっていません">
        <s-text>
          前回の確定の明細（{lines.length} 件{showTotal ? `・合計 ${total}` : ""}）のまま止めています。そのため商品を足したり、リセットしたりできません。
          下の「確定」をもう一度押すと終わります。同じ確定なので、在庫は二重には変わりません。
          押しても終わらないときは、この画面を閉じずに管理者に知らせてください。
        </s-text>
      </s-banner>
    </s-box>
  );
}
