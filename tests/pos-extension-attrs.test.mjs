// POS UI 拡張で効かない部品・属性を使わない（POS UI ルール 7章・9章）。
// POS に無い部品や属性はエラーも出ずに無視されるので、試験で止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// ほかの PR（#40・#82・#109・#112・#114）が同じファイルを直しているので、そちらが入ってから直す。直したらここから消す。
const NOT_YET = new Set([
  "extensions/stock-transfer-tile/src/ModalOutbound.jsx",
  "extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx",
  "extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx",
  "extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountProductGroupSelection.jsx",
  "extensions/common/PlanGate.jsx", // #82
]);

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "node_modules" || name === "dist") continue;
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (/\.(jsx|js)$/.test(name)) out.push(path);
  }
  return out;
}

const sources = files("extensions").map((path) => ({ path, source: readFileSync(path, "utf8") }));

test("POS に無い部品（s-select・s-option・s-checkbox）を使わない", () => {
  for (const { path, source } of sources) {
    assert.equal(/<s-(select|option|checkbox)\b/.test(source), false, `${path} に POS に無い部品がある`);
  }
});

test("s-button の種類は kind でなく variant で決める（kind は POS で効かない）", () => {
  for (const { path, source } of sources) {
    if (NOT_YET.has(path)) continue;
    assert.equal(/<s-button\b[^>]*\skind="/.test(source.replace(/\n/g, " ")), false, `${path} の s-button に kind がある`);
  }
});
