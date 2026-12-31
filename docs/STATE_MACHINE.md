# STATE_MACHINE — 在庫移管の状態遷移と再実行安全性

本ドキュメントは **1 件の出庫確定（在庫移管作成）** と関連する入庫・apply-change の状態遷移を正本として整理する。\
実装: `extensions/stock-transfer-tile/src/ModalOutbound.jsx` ほか。

---

## 1. 状態の単位（現行設計）

```mermaid
stateDiagram-v2
  [*] --> UI_Idle
  UI_Idle --> UI_Locked: 確定タップ / submitLockRef
  UI_Locked --> Activating: inventoryActivate origin+dest
  Activating --> WaitingLevels: waitForMissingInventoryLevels
  WaitingLevels --> CreatingTransfer: levels OK
  CreatingTransfer --> CreatingShipment: Transfer READY
  CreatingShipment --> Logging: Shipment IN_TRANSIT
  Logging --> UI_Complete: log + clear draft
  Activating --> UI_Failed: activate/timeout/userErrors
  WaitingLevels --> UI_Failed: timeout/remaining
  CreatingTransfer --> UI_Failed: GraphQL timeout/userErrors
  CreatingShipment --> UI_Failed: mid-flight failure
  Logging --> UI_Complete_ShopifyOnly: log失敗でもTransfer残存
  UI_Failed --> UI_Idle: unlock (finally)
  UI_Complete --> [*]
  UI_Complete_ShopifyOnly --> [*]
```

| レイヤ | 状態の持ち方 | 永続性 |
|--------|--------------|--------|
| UI | `submitLockRef`, `submitting` | セッションのみ |
| Shopify Transfer | DRAFT / READY_TO_SHIP / IN_PROGRESS / TRANSFERRED / CANCELED | 永続（正） |
| Shopify Shipment | DRAFT / IN_TRANSIT / PARTIALLY_RECEIVED / RECEIVED | 永続（正） |
| Draft 明細 | `SHOPIFY.storage` | 成功後削除。失敗時は残る場合あり |
| 作成チェックポイント | `SHOPIFY.storage` (`outboundCreateCheckpoint.js`) | チャンク進捗・attemptId。成功後削除 |
| 履歴 | `InventoryChangeLog` | 永続・idempotent |
| apply-change | `InventoryChangeEvent` | 永続・idempotent（**Transfer 作成では未使用**） |

**結論**: 「未処理→処理中→完了」の **Prisma job は無い**。正は Shopify Transfer/Shipment。再実行安全は **UI ロック + クライアントチェックポイント + note の attempt マーカー**で補う（D1/D3）。

---

## 2. Happy path（新規「確定する」、明細 ≤250）

```mermaid
sequenceDiagram
  participant U as POS User
  participant M as ModalOutbound
  participant S as Shopify GraphQL
  participant A as App API (log)

  U->>M: 確定する
  M->>M: submitLockRef=true
  M->>S: inventoryActivate (origin, dest)
  M->>S: poll InventoryLevel (≤30s)
  M->>S: inventoryTransferCreateAsReadyToShip<br/>(fallback: Create Draft → MarkReady)
  Note over S: Transfer = READY_TO_SHIP
  M->>S: inventoryShipmentCreate (DRAFT)
  M->>S: optional SetTracking
  M->>S: inventoryShipmentMarkInTransit
  Note over S: Shipment=IN_TRANSIT / Transfer≈IN_PROGRESS
  M->>A: logInventoryChangeToApi (outbound_transfer)
  M->>M: clear drafts, unlock
```

完了判定（クライアント）:

1. 各 mutation が `userErrors` なし
2. toast 成功
3. 下書きクリア
4. （ベストエフォート）履歴ログ成功

---

## 3. 250 超パス（複数 Transfer）

```text
activate / wait
→ for i in 1..n:
     create Transfer READY (chunk i)
     create Shipment IN_TRANSIT on that Transfer
→ 代表 transfer = 先頭
→ log（sourceId/appEventId は先頭 Transfer 基準）
→ clear / unlock
```

**チェックポイントあり（E3）:** 各チャンク成功後に `nextChunkIndex` / `created[]` を永続化。i=2 で失敗しても i=1 は Shopify に残るが、**同一指紋で再確定すると i=2 から再開**する（先頭チャンクの二重作成を避ける）。

**@idempotent（D3g・4 段目）:** 各チャンクの Transfer・Shipment の作成に `attemptId` + 段 + `i/n` + 回のキーを付ける。分ける前に `inventoryItemId` の順に並べる（チャンクの中身とキーが読んだ順によらない）。i=2 がはっきり断られたら `rounds[1]` だけ増やして残す（再確定では i=1 は作らず、i=2 だけ新しいキー）。時間切れ・通信の失敗のあとの再確定は同じキーなので、note の照会で見つからなくても 24 時間の中なら Shopify が前の Transfer・Shipment をそのまま返す。

---

## 4. Timeout → retry → resume → 完了（E3 以降）

サーバー側ワーカーは無い。クライアントが attempt マーカー付き note と storage チェックポイントで再開する。

```mermaid
flowchart TD
  A[処理中] -->|adminGraphql 20s abort| B[例外 / unlock / CP 保持]
  A -->|level wait 30s| B
  B --> C{同一指紋の CP があるか}
  C -->|ある| D[再確定 → pending チャンクを note 照会]
  C -->|なし / 指紋不一致| E[新規 attempt でフル作成]
  D --> F{Transfer が Shopify に存在}
  F -->|あり| G[Shipment 補完後 nextChunk から再開]
  F -->|なし| H[当該チャンクを作成して続行]
  G --> I[残りチャンク完了 → CP クリア]
  H --> I
  E --> I
```

| 事象 | コード上の挙動 | Resume の意味 |
|------|----------------|---------------|
| 二重タップ | lock 中は toast「処理中です…」で no-op | — |
| activate / level timeout | throw → alert → unlock | 最初から再実行（CP 未書込なら新規） |
| GraphQL 20s timeout（Transfer create） | CP の `pendingChunkIndex` を保持。再確定時に note `[pos-cp:…]` で成功確認 | **成功確認 → 再開** |
| 複数 Transfer 途中失敗 | 先行分は残存 + CP に created 記録 | **同一内容の再確定で続きから** |
| ログのみ失敗 | Transfer 残存、UI はクリア方向 | ログ再送は appEventId で比較的安全 |

---

## 5. Shopify Transfer / Shipment 状態（正）

```mermaid
stateDiagram-v2
  [*] --> DRAFT: Create Draft / 下書き保存
  [*] --> READY_TO_SHIP: CreateAsReadyToShip
  DRAFT --> READY_TO_SHIP: MarkAsReadyToShip
  READY_TO_SHIP --> IN_PROGRESS: Shipment MarkInTransit
  IN_PROGRESS --> TRANSFERRED: 全Shipment受領完了(Shopify)
  DRAFT --> CANCELED: Cancel
  READY_TO_SHIP --> CANCELED: Cancel

  state Shipment {
    [*] --> S_DRAFT: shipmentCreate
    S_DRAFT --> S_IN_TRANSIT: MarkInTransit
    S_IN_TRANSIT --> S_PARTIAL: Receive partial
    S_IN_TRANSIT --> S_RECEIVED: Receive full
    S_PARTIAL --> S_RECEIVED: Receive remaining
  }
```

入庫側の完了: Shipment 受領進捗 → Transfer `TRANSFERRED`。UI は fully received で readOnly。

---

## 6. apply-change 状態機械（調整系・入庫補正）

Transfer 作成とは **別系統**。

```text
pending → applying → completed
                   ↘ partial_failed / failed
```

- 同一 `appEventId` が `completed` → 即 OK 返却（冪等）
  - 店舗タイムゾーンが読めない・履歴日付の修復に失敗した、という履歴の日付だけの問題でも **5xx を返さない**（POS は 5xx を「在庫未適用」と受け取り ID を捨て、押し直しで二重適用になる）。履歴が書きかけなら `historyIncomplete`（200）で返して同じ ID を残させ、日付の修復だけのときはあとに回す（`extensions/common/completedEventResend.js`）
- `pending` / `applying` → 202（処理中）
- `partial_failed` → 400 + `partiallyApplied`（在庫は動かさない。自動で残りを反映しない。管理者が Shopify で直す）
- delta の明細で今の在庫数を読めない → イベントを作らずに 503 `current_quantity_unreadable`（在庫は動かさない。同じ ID で送り直してよい）
- 250 件を超える補正で、元に戻す用の今の数（控え）を読めない → 1 件も動かさずに 503 `rollback_snapshot_unreadable`（イベントは `failed`。同じ ID の次の送信は最初から処理される）。控えは 0 にしない（0 で控えると、あとのチャンクが断られて戻すときにその商品が 0 に書き換わる）
- 250 件を超える補正で、元に戻す処理そのものが失敗 → `partial_failed`（在庫は自動で動かさない。管理者が Shopify で直す）。まだ戻していないチャンクだけを「入った」とし、戻す処理がはっきり断られた（userErrors）のでなければ `application_uncertain`
- 250 件を超える補正で元に戻すときの危険: 控えの数を「その数にする」で条件なしに書くと、書いてから戻すまでに店で売れた・入庫した分が消える。なので戻す書き込みは `changeFromQuantity` に「さっきこのアプリが書いた数」を入れた条件付きにする。合わなければ Shopify が `CHANGE_FROM_QUANTITY_STALE`（userErrors）で 1 件も書かずに断るので、そのチャンクは戻さず（入ったまま）`partial_failed` にして管理者に回す（errorSummary に `CHANGE_FROM_QUANTITY_STALE` が入る）。戻す書き込みは 429 のときだけ送り直す（5xx のあとに送り直すと、1 回目が入っていたときに 2 回目が STALE で断られ「戻せなかった」と取り違えるため。5xx・応答なしは `application_uncertain`）
- 残る危険: 控えを読んでから前に進む書き込み（`changeFromQuantity: null`、D9）までに売れた・入庫した分は、前に進む書き込みでもう上書きされているので、戻しても戻らない
- サーバー GraphQL は 429/503 を `withGraphQLRetry`（最大 3 回、指数バックオフ）
- Shopify への書き込み（`inventorySetQuantities`・`inventoryActivate`）には `@idempotent(key:)` を付ける（DECISIONS D3d）。キーの操作の ID は行の `id`。同じ呼び出しの中の 429・5xx・`IDEMPOTENCY_CONCURRENT_REQUEST` の送り直しは同じキー（Shopify は 1 回目が通っていれば 2 回目を動かさない）。在庫が無いと断られたあと（`ns1`）・一時の失敗の丸ごとの呼び直し（`tr1`）・STALE のあとの書き直し（`.stale1`）は新しいキー。`IDEMPOTENCY_KEY_PARAMETER_MISMATCH`・待ち切った処理中は `partial_failed` + `application_uncertain`（新しいキーで送り直さない）

---

## 7. 再実行安全性マトリクス（最重要）

| シナリオ | リスク | 現行の防御 | 残ギャップ |
|----------|--------|------------|------------|
| 二重タップ | 二重 Transfer | `submitLockRef` | ロックはメモリのみ |
| API 成功後・状態保存（ログ）失敗 | 履歴欠落。在庫は Transfer 済み | log の idempotency | Transfer ロールバックなし |
| timeout 直前に Shopify のみ成功 | ユーザー再実行で二重 | note attempt マーカー照会 + CP + **`@idempotent`（`attemptId` のキー。照会で見えなくても 24 時間の中なら Shopify が前の Transfer・Shipment を返す。D3g）** | 低〜中（端末ローカル CP。他端末・24 時間を過ぎた再実行は未カバー。23 時間より古い続きで照会できないときは作らない） |
| retry 重複（出庫作成） | 二重 Transfer | 同一指紋 CP 再開 / 作成前照会 / `@idempotent`（断られたときだけ回を増やす。D3g） | **中**（指紋不一致の編集後再確定は新規 attempt） |
| 出庫の Shipment の補完（Transfer はあるのに Shipment が記録できなかった） | 二重の Shipment | 補完の Shipment も作成のときと同じキー（D3g）。同じキーで返った Shipment がもう下書きでなければ発送済みにし直さない | 24 時間を過ぎた補完 |
| 出庫の編集・配送の追加の押し直し | 二重の配送（Shipment）・A → B → A の 3 回目が書かれない | 編集のチェックポイント（動き + Transfer + 明細の指紋 → `opId`。**入れ物は動き + Transfer ごと**・送る前に残す・成功で消す・断られたら回を増やす・23 時間で使わない）から作る `@idempotent`。配送を作る動きで結果の分からない前の続きを捨てるとき（23 時間より古い・明細を変えた・同じ Transfer の配送を作る別の動きの続きが残っている・`edit_in_transit` の新しい配送の続きを今ある Shipment を選んだ押し直しで上書きする）は一度だけ「管理画面で確かめて」と出して止める（配送は送らない）。今ある Shipment は状態を読んでから発送済みにする（D3g） | 2 端末。押し直しの間に別の端末が明細を変えたとき、同じキーの押し直しは書かれない。注意のあとの押し直しは人の確かめ頼み |
| 完了済ロケーションの再実行 | 出庫は「ロケ完了フラグ」モデルではない | — | 該当 job なし。再確定は新規作成扱い |
| 部分成功（250 分割） | 先頭チャンクのみ成功 | CP `nextChunkIndex` + created[] + 並べてから分ける + チャンクごとのキーと回（D3g） | **中**（成功分はスキップして再開。明細を変えると新しい attempt で先頭チャンクから作る＝前の先頭の Transfer は残る） |
| 配送の追加の 250 分割の途中失敗 | 1 つ目の配送はできたのに 2 つ目で失敗 → 押し直しで 1 つ目が二重 | 編集のチェックポイントのチャンクごとのキー（1 つ目は同じキー → Shopify が前の配送を返す。2 つ目だけ回を増やす。D3g） | 24 時間を過ぎた押し直し・明細を変えた押し直し |
| 途中停止（アプリクラッシュ） | 上に同じ | CP + 下書きが残れば再開容易 | Shopify 側の掃除は手動（孤児 Transfer） |
| 同時実行（2 端末） | 二重 | 端末ローカル lock / CP のみ | **高**（分散ロックなし） |
| trigger 重複 | Cron は snapshot のみ | 移管トリガーはユーザー操作 | Cron による移管二重はなし |
| 入庫受領の再実行 | 二重受領・二重調整 | delta vs alreadyAccepted + 安定 appEventId + note マーカー + **確定のあとの伝票の読み直しが終わるまでロックを外さない**（読み直し失敗時は読み直せるまで確定不可。`receiveReloadGate.js`）+ `inventoryShipmentReceive` の `@idempotent`（配送 + 読んだときの受け取り済みの数。読み直す前の押し直しを Shopify が 1 回にする。D3f） | 比較的低い（2 端末同時は残る） |
| 入庫の受け取りの 250 分割の途中失敗（POS 入庫・出庫の全部拒否） | 1 つ目のチャンクは入ったのに、2 つ目以降が「在庫が無い」「数が多すぎる」で断られ、画面の代わりの道（有効化して `ns1`・予定まで削って `receive_capped`）が**新しいキー**で 1 つ目のチャンクをもう一度送る → 一部入庫だと二重に受け取る | 分ける前に明細を `shipmentLineItemId` の順に並べる（チャンクの中身とキーが読んだ順によらない）。2 つ目以降のチャンクの失敗は `ShipmentReceivePartialError`（`shipmentReceive.js`。文は代わりの道の見分けの文に当たらない日本語だけ・元の失敗は `cause`）にして投げる。画面は代わりの道へ進まず、入った分（`receivedItems`）だけ履歴に残し、拒否・メモの続きにも進まずに投げ直す → 必ず伝票を読み直す（`receiveReloadGate.js`。読み直せなければ確定不可）。次の確定は読み直した受け取り済みの数からの差分だけ | 不足の拒否（`reject`）が 250 件を超えて途中で止まったときは、入った拒否の分の出庫元への戻しは自動ではしない（読み直しのあとの拒否は残りの分だけ。手で確かめる）。2 端末同時は残る |
| 入庫の受け取りがはっきり断られたあとの押し直し（POS 入庫・出庫の全部拒否） | 伝票の数が変わらないまま押し直すと、指紋も明細も同じ＝同じキー → Shopify が前の断りを返し続け、ほかの道（有効化など）が通ったあとも 24 時間進めない | `shipmentReceive.js` が操作・段・チャンク・回・明細ごとに断られた回数を覚え、回に `.rejN` を足す（有効化の `activateIdempotency.js` と同じ。はっきりした断りは何も書かれていないので新しいキーでも二重にならない）。通信の失敗・処理中・中身の違いでは増やさない | 回数は拡張が開いている間だけ覚える（閉じると 0 に戻る。前と同じ動き） |
| 出庫の強制キャンセル（全部拒否で戻す・`executePseudoCancel_`）の押し直し | 全部拒否が Shopify で通ったのに応答が無かった（POS の 20 秒）、または拒否は通ったが出庫元への戻しが失敗・時間切れ → 押し直すと先頭で配送を読み直し、`unreceivedQuantity` が 0 なので「拒否するアイテムがありません」で戻り、**戻しへ進めない** | なし（前からの穴。#187 の見直しの P2） | **中**。直す案: 拒否する物が無くても、配送に拒否済みがあり、メモに戻しの記録が無ければ戻しだけを続ける（戻しのキーは配送の ID から作る）。在庫の数に関わるので別の ★ PR にする。それまでは Shopify の管理画面で拒否済みの数を見て、出庫元の在庫を手で戻す |
| 管理画面の棚卸・発注・仕入れの押し直し | 二重の足し引き・二重の Transfer | 画面の `opKey` から作る `@idempotent`。結果が分からないときは同じキーのまま押し直す。取り消したあとは戻した回数で新しいキー（D3e） | タブ 2 つ・24 時間を過ぎた押し直しは未カバー |
| apply-change 再送 | 二重 set | `appEventId` unique。サーバーの書き込みは `@idempotent`（同じ呼び出しの中の 429・5xx・処理中の送り直しを Shopify が 1 回にする。D3d） | 設計意図どおり（キーは 24 時間だけ。`appEventId` の守りはそのまま） |
| ロス・仕入れ・調整の応答なし | 押し直しで新 ID → 二重 | 送る前に ID を端末へ保存し、完了かはっきりした断りまで同じ ID（D3c） | 2 端末は未カバー |
| ロス・仕入れ・調整の一部だけ反映 | 押し直しで新 ID → 反映済みの分が二重 | ID を手放さず同じ ID で送る（サーバーは在庫を動かさない）。リセットで取りやめたときだけ ID を捨てる（D3c） | 取りやめ後に同じ明細を入れ直すと二重 |
| 今の在庫数の読み取り失敗（delta） | 0 + delta で在庫を上書き | イベント前に 503 で止める（D3c） | — |
| 250 件超の補正で元に戻す用の数を読めない | 戻すときに 0 で上書き | 1 件も動かす前に全部控え、読めなければ 503 で止める（D3c） | — |
| 250 件超の補正で、書いてから戻すまでに在庫が動く | 戻すと売上・入庫が消える | 戻す書き込みを `changeFromQuantity`（さっき書いた数）で条件付きにし、合わなければ戻さず `partial_failed`（D3c） | 控えを読んでから前に進む書き込みまでの動きは消える（D9） |

### Idempotency の境界

```text
[防御あり]
  InventoryChangeLog.idempotencyKey
  InventoryChangeEvent.appEventId
  Webhook 系 idempotencyKey
  入庫 receive の差分計算
  POS 入庫・出庫の全部拒否の inventoryShipmentReceive と入庫の inventoryActivate の @idempotent（D3f。24 時間）
  サーバー apply-change の inventorySetQuantities / inventoryActivate の @idempotent（D3d。24 時間）
  管理画面の棚卸・発注から移管・仕入れの @idempotent（画面の opKey。D3e。24 時間）
  POS 出庫の inventoryTransferCreate* / inventoryShipmentCreate / inventoryTransferSetItems / inventoryActivate の @idempotent（attemptId・編集の opId。D3g。24 時間）

[弱い / 端末ローカル]
  POS 出庫の CP + note マーカー（キーは 24 時間だけなので、こちらの守りも残す）
  inventoryShipmentMarkInTransit / inventoryShipmentSetTracking（@idempotent の一覧に無い。同じキーで返った Shipment がもう下書きでなければ送らない）
  出庫 UI ロック（永続・分散なし）
```

---

## 8. 処理対象の抽出・完了判定

| フェーズ | 抽出 | 完了 |
|----------|------|------|
| 出庫新規 | UI `lines` → `lineItems` | mutation 成功 + UI クリア |
| 出庫 250 分割 | `chunkLineItemsWithMeta` | 全チャンクループ成功（途中失敗時は未定義完了） |
| 入庫一覧 | destination の `inventoryTransfers` | Transfer/Shipment ステータス |
| 入庫受領 | shipment lineItems − alreadyAccepted | receive mutation + 必要なら finalize |
| 日次 snapshot | Bulk Operation | bulk completed（移管とは無関係） |

---

## 9. Error handling の層

| 層 | 扱い |
|----|------|
| GraphQL `userErrors` | `assertNoUserErrors` で throw |
| POS network/timeout | Promise.race / Abort → catch → toast/alert |
| Server 429/503 | `withGraphQLRetry`（POS クライアントには無い） |
| apply-change 部分適用 | `partial_failed` + rollback 試行（set quantities サーバー）。控えは 1 件も動かす前に読み、読めなければ始めない。rollback 失敗も `partial_failed` |
| finally | **必ず** `submitLockRef=false`（入庫の確定は、エラー・一部入庫のあとの伝票の読み直しを待ってから外す） |

userErrors（ビジネス）はリトライしても同じ結果になりやすい。network / 429 はリトライ候補だが、**出庫作成を盲リトライすると二重発行**になる。

---

## 10. 「ロケーション単位処理」について

調査結果:

- 出庫は **origin 1 + destination 1** のペア処理。activate/wait はロケ単位
- **複数ロケーションをキュー処理する移管ジョブはコード上存在しない**
- 「完了済ロケーションをスキップして再開」型の状態フラグも **出庫作成には無い**
- 類似パターンは棚卸のグループ完了・apply-change の lineStatus 側に存在する

過去に「ロケーション単位・timeout・途中再実行」の修正が入っている可能性が高い領域は **棚卸 / snapshot / Webhook**。移管作成にそのジョブモデルを投影しないこと。

---

## 11. 棚卸確定の状態分離（COMPLETE_RETRY 正本）

実装: `InventoryCountList.jsx` + `api.pos-stocktake-complete` + `api.inventory.apply-change` + Admin `pos_metafield_retry`。  
詳細 UI: [`STOCKTAKE_COMPLETE_RETRY_DESIGN.md`](./STOCKTAKE_COMPLETE_RETRY_DESIGN.md)、画面方針: [`STOCKTAKE_UX_CANON.md`](./STOCKTAKE_UX_CANON.md)。

### 現行確定順（正本）

差異あり:

```text
確定タップ
→ submitLockRef
→ apply-change（履歴先行 upsert → setQuantities → 履歴 quantityAfter 確定）  // 冪等: appEventId
→ pos-stocktake-complete（metafield read/merge/write、サーバー自動リトライ）
→ 成功: toast / clear draft / unlock
→ metafield 失敗かつ setQuantities 済み: needMetafieldRetry（編集不可・メタのみ再試行）
```

差異なし: metafield 更新のみ（setQuantities なし）。

| 状態 | 意味 | 再試行でやってよいこと |
|------|------|------------------------|
| `quantitiesApplied` | apply-change 成功 | **再 setQuantities 禁止**（同一 appEventId） |
| `needMetafieldRetry` | メタ未反映 | POS `retryOnly` / Admin `pos_metafield_retry`（metafield のみ） |
| `completed` | メタ反映済み | なし |

二重 setQuantities 防止: `quantitiesAppliedRef` + `InventoryChangeEvent.appEventId` 冪等。  
Admin 再試行は `pending_complete_v1` からメタのみ適用（在庫 API を叩かない）。

### 差異あり apply-change: activate 伝播と setQuantities 失敗（2026-10-09）

- activate 成功後に短い settle + `inventoryLevel` 再確認。**確かな missing だけ再 ensure**。verify uncertain / lag では set 前にハード失敗しない（set + not-stocked 1 回再試行へ）。
- setQuantities が **厳格な** `not stocked at the location` 等で失敗し `partiallyApplied` でないときだけ、再 activate→settle→set を **1 回**。
- POS 向け `error` は `formatInventoryApiError` で空/Unknown 固定を避け、`errorCode`（`activate_failed` / `not_stocked` / `set_quantities_failed` / `partial_failed`）を付与。
- post-success / outer-catch は #22（旧 #20/#21）を維持する。
- **残存**: Shopify 伝播遅延・権限・追跡無効。

### 差異あり apply-change: 書く直前の数で条件付きに書く（2026-11-22・#19 の引き継ぎ）

棚卸の確定（`activity: "inventory_count"`）だけ、activate のあと各チャンクを書く直前に今の数を読み、`changeFromQuantity` に入れて書く（`compareWithLive`。詳細は DECISIONS D9 の追記）。

```text
activate → settle → [チャンクごと] 今の数を読む（50 件ずつ）
  → 読めない: 1 チャンク目なら 503 current_quantity_unreadable（在庫は動かない・同じ ID で送り直し可）
  → もう目標の数: 書かない（入った扱い）
  → changeFromQuantity = 今の数 で書く
      → STALE（読んでから書くまでに動いた）: 1 回読み直し → 動いた商品は上書きしない・残りを書き直す
      → 2 回目も断られる: はっきりした失敗（先のチャンクは D3c のとおり戻す）
→ 動いた商品が 1 件でもあれば partial_failed（成否不明ではない。動いた行は failed・再 set しない）
```

- 残る危険: 一覧で在庫を読んでから確定で今の数を読むまでの売上は、数えた数で上書きされる（D9 追記の「選ばなかった案」）。

### 管理画面の棚卸の確定・取り消し：版を先に比べる（2026-12-26）

管理画面（`app.inventory-count.tsx` の `confirm_stocktake_group` / `reset_stocktake_group` / `confirm_stocktake_all` / `reset_stocktake_all`）は POS と違い、在庫と棚卸の記録（metafield）を 1 つの action で書く。前は **在庫を書いてから** 記録の版（`inventory_counts_version_v1`）を比べていたので、版が合わないと在庫だけ動いて状態は下書き（途中）のまま残った（開発ストア #C0009）。

```text
確定 → 版を比べる（画面の版 = 今の版?）
  → 合わない: 「他の操作でデータが更新されています」。在庫に触らない
  → 合う: 在庫を書く（inventorySetQuantities）→ 履歴 → 記録を画面の版で保存
      → 版がぶつかった（比べてから保存までに POS などが保存した）:
         最新の版と記録を読み直し、この棚卸だけ載せ直して保存（2 回まで）
      → 読み直せない・その棚卸が無い・ぶつかり続ける: 「在庫は反映しましたが…」で止める
```

- 実装: `app/utils/stocktake-save-after-inventory.ts`（試験 `tests/stocktake-save-after-inventory.test.mjs`）。
- 変えていないもの: `changeFromQuantity: null`。

### 棚卸の確定：実数が未入力の行（2026-12-27・T さんの決定 #79 12/26 18:13）

管理画面（グループの確定・一括確定）と POS の確定は、実数が未入力の行があると確定の前に窓を出す。

```text
確定 → 未入力の行がある?
  → ない: 「確定しますか？」→ 確定
  → ある: 「実数が入っていない行が N 件あります」＋数件
      ① 未入力の行は在庫を変えずに確定（おすすめ・既定）→ その行は在庫に書かない。記録は 実数 = 在庫・差分 0・unentered: true
      ② 未入力を 0 として確定 → 今までどおり 0 を書く
      ③ 戻って入力する → 送らない
```

- 管理画面: 未完了のグループの実数は読み込みの仮の 0 なので、入力した行だけ数を送り、ほかは `null`。サーバーは `unenteredMode`（無いときは keep）で決める（`app/utils/stocktake-unentered.ts`）。
- POS: 行は 0 から始まるので、スキャン・＋−・直接入力・全数量反映で触った行に `counted: true`。未入力 = 触っていない 0 の行（`stocktakeUnentered.js`）。下書きにも残す。
- 失敗（版のぶつかりなど）は `alert` でなく商品リストの窓の上のお知らせ枠（UI_RULES 5 章）。ぶつかりのときは「最新の内容を読み直す」。
- 管理画面の「保存」（在庫は書かない）は、まだ確定していないグループを **`savedGroupItems`（保存した記録）** に書き、確定の記録（`groupItems`）とは分ける（#203）。保存した記録は完了に数えない。未入力は `null` のまま。1 行も入れていないグループは送らない。ただし、**保存した数がある行の入力欄を空にした**ときだけは、全部が未入力でも送る。サーバーは**送られた行だけ**を前の保存に重ね（空にした行は未入力）、送られなかった行（今のリストに無い行など）は残す。数の入った行が 1 つも残らなければ、そのグループの保存した記録を消す（`mergeSavedRows`。打ってから消しただけ・保存した記録の商品が今のリストと合わないだけでは送らず、消さない・`clearedSavedRow`）。「保存」も版（`inventoryCountsVersion`）を送り、ほかの操作とぶつかったら上書きしない。確定済みのグループの「保存」は、前と同じく記録の数だけ直す。
- 保存した記録を消すのは、このグループを確定・このグループの取り消し・すべての取り消し・POS の確定（`mergePendingCompleteIntoCounts`）。棚卸のキャンセルは消さないが在庫にも書かない（窓で知らせる）。保存した記録も 32 KB のパートに分けて書く（`splitCountIntoParts` / `mergeCountParts`。管理画面と POS）。
- 一括確定は **確定済み・キャンセル済みのグループを書き直さない**（`planConfirmAll`・T さんの決定 #79 8122043729）。書くのは未確定のグループだけ。画面の数 → 無ければ保存した記録（`null` の行は窓で選んだ扱い・`resolveStoredUnentered`）。このグループを確定も、確定済み・キャンセル済み・終わった棚卸では在庫を書かない。
- 前の作りの「保存」で `groupItems` に入った記録は、確定と見分けられないので確定済みとして扱う。本番の残りは読むだけの道具で見る（`docs/STOCKTAKE_SAVED_RECORDS.md`）。取り消しは `null` の行を戻さない。
- 残る危険（#203）: ①（#219 で直した）取り消したグループが、`writeInventoryCountsChunked` の `mergeExistingNonBlank`（`groupItems` を前の記録と混ぜる）で記録に戻り、在庫は戻ったのに確定のまま残っていた。今は取り消しの保存だけ「消すグループの ID」（`removedGroupIdsByCount`）を渡し、書く直前に読み直した記録と混ぜたあとでその ID だけ消す。すべての取り消しは、操作の始めに確定済みだったグループだけ消す（その間に POS が確定したグループは残す）。記録を丸ごと置きかえないので、読み取りでチャンクが欠けても確定済みのグループは落ちない（`app/utils/stocktake-group-items-merge.ts`・D21）。② 一括確定と POS の確定が重なると、同じグループの在庫を 2 回書くことがある（まれ）。③ main と POS の拡張の配備の間に古い POS が棚卸を書くと、2 つ目以降のパートの保存した記録が落ちることがある（在庫には影響なし・同じころに配備する）。
- POS で同じ商品の行が重なったら、触った行（`counted`）の数を使う。触った行がある商品は未入力として数えない。
- 残る危険: 確定の答えが分からないまま（通信が切れた）窓を開き直し、①②を選び直すと、記録と在庫がずれうる（POS は同じ appEventId なので在庫は 1 回目の扱いのまま）。

## 12. Webhook の応答の時間（4 秒で先に 200）

- Shopify は Webhook の応答を 5 秒まで待ち、過ぎると「失敗」として送り直す。サーバーは最後まで処理して 200 を返すので、Render のログには 200 しか残らない。
- `orders/updated`・`refunds/create` は `findWithAdminWebhookRetry`（2.5 秒 × 12 回）で、1 商品ごとに最大 30 秒待つことがある。`inventory_levels/update` も Admin API を何度も呼ぶ。
- この 3 つは `respondWithinBudget`（`app/utils/webhook-response-budget.ts`）を通す。4 秒より早く終われば、これまでと同じ応答（400・401・500・503）を返す。4 秒を過ぎたら先に 200 を返し、処理は同じプロセスで最後まで続ける（結果はログ `[webhook-budget]`）。
- 4 秒を過ぎたあとに失敗しても、Shopify は送り直さない（前も、5 秒を過ぎたあとの 500 は Shopify に届いていなかった）。配備の再起動と重なると、続きの処理が止まることがある（前は Shopify の送り直しで拾えていた）。
- 前の動き（終わるまで待つ）に戻すのは、Render の環境変数を **ちょうど `WEBHOOK_RESPONSE_BUDGET_MS=0`** にすること（`off` も 0 と同じに扱う）。ほかの数でない値（`false`・`none` など）や負の数は 0 ではなく**既定の 4000** になるので、戻すときは必ず `0` と書く。環境変数を変えるとサーバーが入れ直され、そのときから効く。
- ログ `[webhook-budget]` には、店（`shop=` … `X-Shopify-Shop-Domain`）と Webhook の ID（`webhookId=` … `X-Shopify-Webhook-Id`）が入る。「先に 200 を返す」行があって、同じ `webhookId` の「続きの処理が終わった」「続きの処理が失敗した」行が無いものが、配備の再起動などで止まった分。配備の時刻と合わせて探し、要るなら手で直す。本文（注文の中身）はログに出さない。
- 外した店でトークンの更新に失敗したとき、ライブラリ 1.1 系は `authenticate.webhook` で 500 を投げる。受け口は `authenticateWebhook`（`webhook-auth-safe.ts`）を通し、HMAC を確かめてセッション無しで受ける。`orders/updated`・`refunds/create` はそのとき 200 で終わる（記録しない）。

## 12. 取置（Issue #59）

取置はTransfer/apply-changeと別の `StockReservation` を正とする。`reserving → held → checkout → completing → sold`、`held → cancelling → cancelled`。各在庫操作はDBに完全な入力・@idempotentキーを永続化してから送る。結果不明では同じ入力・キーで再送、23時間で自動再送を止める。販売・解除・フォローはDB version CASで排他。会計前にreservedを戻さず、同店舗の決済済み・全数履行済みPOS注文を照合してからreserved→availableを1回行う。詳細・未完了の受入項目は [RESERVATIONS.md](RESERVATIONS.md)。


## 出庫依頼（2026-11-25）

管理側の依頼は `draft → requested → working → processing → completed`。ShopifyのTransfer／Shipment状態とは別に管理する。受領操作は既存の入庫のみ。

検品確定は、最新の依頼版・制御設定・数量を検証→差異SKUモーダル確認→固定したoperationをDB保存→既存出庫と共有するTransfer／Shipment mutation→在庫履歴を保存する。端末をまたぐversion比較で同じ依頼の同時実行を拒否する。

作業中の商品追加は依頼版を進め、古い確認を無効にする。出庫処理中／出庫完了／結果不明では明細を変えない。応答不明を理由に作り直さず、マーカーとIDを照合する。全チャンクの発送と履歴保存を確認してから出庫完了にする。通常出庫の端末内CPの挙動は変更しない。

詳細・復旧・有効化・検証は [OUTBOUND_REQUESTS.md](OUTBOUND_REQUESTS.md)。
