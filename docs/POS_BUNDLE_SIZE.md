# POS のスクリプトの大きさ（64 KB の上限）

2026/12/22 · Claude（連絡帳 #79 12/22 21:11 の【T さんの作業の結果】）

## 上限
- Shopify は POS の拡張のスクリプトを **1 つの target の module ごとに、圧縮（brotli）して 64 KB（65,536 バイト）まで**にしている。こえると `shopify app dev` は `Your script size is NN KB which exceeds the 64 KB limit` → `Failed to start dev preview` で止まり、deploy も通らない。
- 測り方は `node scripts/pos-bundle-size.mjs`。Shopify CLI（5.x）と同じ指定（bundle・minify・target es6・jsx automatic）で module を 1 本ずつバンドルし、brotli の大きさを出す。PR の試験 `tests/pos-bundle-size.test.mjs` は 64 KB 以上で落ちる。
- 12/22 の出庫タイル（#188 の先頭 `c47a755`）で、この測り方は 64.6 KB（66,137 バイト）。Shopify の表示「64 KB」と合う（推測: Shopify も同じくらいの強さの brotli）。

## 出庫タイル（`stock-transfer-tile/src/ModalOutbound.jsx`）の大きさ
| 形 | 大きさ（brotli） |
|---|---|
| main `cc5c51d` | 58.3 KB |
| #184〜#186 を積んだ形 | 58.3 KB |
| #187（P5）を積んだ形 | 61.3 KB（`common/shipmentReceive.js` などで +3.0 KB） |
| #188（P6）を積んだ形 | 64.6 KB（`outboundIdempotency.js`・出庫の再開の記録で +3.4 KB）→ **こえる** |
| この直し（`preact/compat` を使わない） | 62.7 KB（残り 1.3 KB） |

ほかのタイルは、入庫 49.2 KB・棚卸 47.8 KB で、まだ余裕がある。

## 減らし方
- 済み: `preact/compat` を `memo` 1 つのために入れていた（約 2 KB）。同じ働きの `common/preactMemo.js` にした。
- この測り方は Node の brotli の最も強い圧縮で、Shopify の測り方より少し小さく出るかもしれない（推測）。残りが少ない今は、main に入れる前に T さんの `shopify app dev` で大きさのエラーが出ないことも確かめる。
- 残り 1.3 KB しかないので、出庫タイルに足す変更は、先に `node scripts/pos-bundle-size.mjs` で測る。
- 次に減らせる所（推測・まだしていない）: GraphQL の文の空白（約 0.2 KB）、出庫タイルの中にある共通の部品との重なり（`ensureInventoryActivatedAtLocation` と `common/inventoryActivateRetry.js`、`VariantCache` など）。大きく空けるには、履歴の詳細を別の拡張に分けるなどの作り替えが要る（T さんが決める）。
