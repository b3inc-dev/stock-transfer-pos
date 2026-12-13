# 管理画面・ロス登録・棚卸 実装要件書

> **役割（2026-10-08 / DECISIONS D8）**: 本書は**進捗台帳・横断チェックリスト**。詳細要件の正本は機能別 docs（棚卸: `docs/STOCKTAKE_UX_CANON.md` / `STOCKTAKE_39GROUPS_UX_IMPROVEMENTS.md` / `STOCKTAKE_COMPLETE_RETRY_DESIGN.md`、履歴: `docs/HISTORY_WEBHOOK_METAFIELD_REQUIREMENTS.md`）。台帳と詳細が矛盾する場合は詳細正本＋現行コードを優先。

**最終更新日**: 2026年3月5日（**POS棚卸：単一商品グループで商品リストが読み込まない不具合を修正**：Conditions でタップ時に productGroupIds が無い場合は productGroupId から配列を生成（単一・まとめて表示の両方）。InventoryCountList の loadProducts で fullCount に locationId が無い場合は count をフォールバックし、loadProducts 内で locationId を統一使用。ProductGroupSelection で productGroupIds 解決を resolvedProductGroupIds に統一し productGroupId フォールバックを追加。複数グループ経由・まとめて表示・単一タップの3経路で商品リスト読み込みロジックを同一化。実装: InventoryCountConditions.jsx, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx。） 2026年3月4日（**2026-03 実装情報追記**：確定処理（差異あり/なし・商品グループごと・まとめて・単一の3表示モード）で問題なく処理されることを検証・docs/STOCKTAKE_CONFIRM_VERIFICATION.md に追記。確定ボタン押下後は成功するまで自動保存（下書き）が消えない（4経路とも clearAllInventoryCountDraftsForCount は API 成功時のみ実行）。管理画面で棚卸ID発行時の過去ID名称との重複は通常なし（getNextCountNumber＋appendNewCountToChunked、追加後に NEXT_KEY 更新）。同時発行時のみ同一 countName の重複リスク。repair_count_names 等では同一名称・別 id を検出して保存拒否。mergeExistingNonBlank で既存 completed/cancelled を in_progress で上書きしないステータスダウングレード防止。空でのメタ上書き防止（メインキー確認失敗時も throw でブロック）。履歴表示で list が空かつ main がチャンクのとき main チャンクから一覧取得するフォールバック。POS：単一グループ・まとめて表示の読み込みを商品グループごと表示と同様に最適化（並列取得）。管理画面：未完了グループの商品リストを3 fetcher 並列＋キューで取得。メタフィールド復元UIは SHOW_METAFIELD_RESTORE_UI=false で非表示（コードは残置）。docs: STOCKTAKE_CONFIRM_VERIFICATION.md, METAFIELD_UPDATE_ISSUES.md, STOCKTAKE_COUNTNAME_AUDIT.md, STOCKTAKE_POS_LOAD_SPEED.md。） 2026年2月28日（**棚卸確定まわり（追補）**：単一グループでステータスが「完了」にならない不具合を修正（buildUpdatedCountFromLocalState で resolvedAllIds・mergeCountWithStorage で groupIdsForCheck。在庫調整で Throttled 時もリトライ（adjustInventoryToActual に runWithThrottleRetry と throttle/429 を追加）。確定後のメタ read/write に runWithBackgroundWriteRetry（最大3回・2秒×試行）を4経路すべてに適用。writeInventoryCounts で既存より少ない件数で上書きしないガード。単一グループ下書きは count 単位キーで保存・復元・削除（LEGACY フォールバック）。確定時 fromStorage ?? count と read リトライで他グループの groupItems を落とさない。検証: docs/STOCKTAKE_CONFIRM_VERIFICATION.md。）**POS棚卸確定処理の待機時間最小化・下書き削除タイミング・直列化**：差異あり・差異なしの全4経路で「UIを先に完了（toast/onAfterConfirm/setSubmitting(false)）→ read/write/clear はバックグラウンド」に統一しアプリタイル上の待機時間を最小化。自動保存（下書き）は write 成功時のみ clearAllInventoryCountDraftsForCount で削除し、確定失敗まで消えないように統一。同一棚卸で連続確定した場合の競合防止のため pendingBackgroundWriteByCountId で count 単位にバックグラウンド write を直列化。実装: InventoryCountList.jsx。**管理画面ソート**：棚卸・入出庫・仕入・発注・ロス・調整の各一覧でフィルター下にソートカードを追加。棚卸は棚卸ID昇順/降順（デフォルト降順）、入出庫は日付昇順/降順、仕入・発注・ロス・調整は各ID昇順/降順（いずれもデフォルト降順）。「棚卸ID順に並び替え」ボタンは削除。実装: app.inventory-count.tsx, app.history.tsx, app.purchase.tsx, app.order.tsx, app.loss.tsx, app.adjustment.tsx。**棚卸ID番号重複防止**：管理画面の新規棚卸発行時、create_inventory_count で保存直前に readInventoryCountsChunked で最新一覧を取得し ensureCountNamesOnCounts で付与するよう変更（同時発行での重複を防止。docs/STOCKTAKE_COUNTNAME_AUDIT.md に「番号重複の防止」追記）。**POS棚卸**：保存失敗時の Throttled 対策として runWithThrottleRetry（最大2回・2秒遅延）・バッチ間 150ms 遅延を writeInventoryCounts に追加。ユーザー向けメッセージを「サーバー負荷により一時制限されています。しばらく待ってから再度「確定」を押してください。」に変更（stocktakeApi.js, InventoryCountList.jsx の formatSaveError）。**棚卸**：「商品グループをすべて完了にする」ボタンを非表示に変更。**POS棚卸アプリタイル一覧**：作成日（createdAt）降順で表示（InventoryCountConditions.jsx）。）**在庫情報：useMemo is not defined 対策（React を import し useMemo を React.useMemo に変更。本番バンドルでエラー解消）。** **棚卸：棚卸IDが空白で上書きされないよう write 前に ensureCountNamesBeforeWrite（stocktakeApi.js）・Conditions のバックグラウンドマージで full.countName を反映（InventoryCountConditions.jsx）。** **管理画面：棚卸IDを修復する機能を追加（発行タブに「棚卸IDを修復」ボタン。action repair_count_names で readInventoryCountsChunked→ensureCountNamesOnCounts→writeInventoryCountsChunked。draft が POS に表示されない場合でも空白の棚卸IDを一括修復可能。docs/STOCKTAKE_COUNTNAME_AUDIT.md 追加。** **棚卸：在庫差異なし時もUI先完了・確定後遷移でステータス即時反映（2026-02-28）。** 差異なし2経路も即時 toast・onAfterConfirm・setSubmitting(false) の後、read→write→clear を pendingBackgroundWriteByCountId で直列化したバックグラウンド実行。確定後遷移：StocktakeScreen の handleAfterConfirm で setCount のあと、status===completed ならコンディション画面、未完了ありなら商品グループリストへ遷移。遷移先で親 state の更新済み count を表示するため、モーダルを閉じるまでステータスが完了にならない事象を解消。実装: InventoryCountList.jsx, StocktakeScreen.jsx。** **棚卸：アプリタイルリスト・確定処理高速化・完了表示・merge安全化（2026-02-28）。** ①アプリタイルからリスト表示時に棚卸IDが消えない：StocktakeScreen で handleAfterConfirm(null) 時は何もしない。InventoryCountConditions で refresh 失敗時も setCounts([]) しない。②確定処理の高速化：InventoryCountList で buildUpdatedCountFromLocalState によりローカルで更新後 count を組み立て、readInventoryCountsRaw をブロックせず即「完了」表示。4経路すべてで read をバックグラウンドに移動。stocktakeApi の readInventoryCountsFirstPage で list/フルチャンクを Promise.all で並列取得。③完了が未処理に戻る不具合：fixCountsStatusOnly で status===completed は上書きしない。readInventoryCounts でも completed を in_progress に戻さない（stocktakeApi.js）。④確定後 merge・ID比較の安全化：read に当該 count が無い場合は配列に追加して write。ID は String 比較に統一。InventoryCountConditions のバックグラウンド詳細マージ・InventoryCountList/InventoryCountProductGroupSelection の draft 更新で ID を String 比較・allCounts を Array ガード（InventoryCountConditions.jsx, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx, stocktakeApi.js）。** **棚卸：在庫有効化エラー時メッセージを「在庫有効化に失敗しました」に統一、有効化の成功率向上（追跡ON失敗時も inventoryActivate を試行・リトライ4回・遅延1s/800ms・アイテム間150ms・リトライ時は数量なしで activate・「already has」等を既に有効として成功扱い・除外せず全件有効化するまでリトライ、失敗時は throw。stocktakeApi.js）。** **在庫変動履歴：棚卸のロケーションを名前で表示（locationName が GID のときも API・一覧・CSV で GraphQL または locations マップから解決）。** **棚卸：最後の1グループ確定時にステータスが「完了」になるよう修正（複数グループを1つずつ確定する場合、groupItems を親の count.groupItems とマージして allDone を判定。在庫調整あり・差分なしの両パスで対応。InventoryCountList.jsx）。** **棚卸番号名称（#C0001）をIDに固定・重複なく積み上げ（一度振った countName は再計算せず固定。欠けている場合のみ既存最大+1 から作成日時順で付与。管理画面の新規発行時は既存の最大番号+1 を付与。parseCountNameNumber で #C0001 形式から数値取得。stocktakeApi.js, app.inventory-count.tsx）。** 2026年2月27日分：**棚卸：在庫数＝実数で差分なし時の確定UX改善（確認モーダルで「確定する」で完了・先頭トースト削除・setSubmitting・モーダル文言2行「在庫数に差異はありません。」「確定する」で棚卸を完了できます。）。** **棚卸：ロケーションに在庫レベルがない時の確定失敗を解消（在庫有効化処理を先に実行してから確定可能に。stocktakeApi.js に ensureInventoryActivatedAtLocation を追加・adjustInventoryToActual の先頭で呼び出し）。** **棚卸：商品リスト250件以上で「さらに読み込み」が出ない可能性への対策（fetchProductsByGroups で初回 offset=0 かつ返却件数 >= effectiveFirst のとき hasMore を true に）。商品リスト読み込み中の「商品がありません」チラつき防止（loadCompletedRef で初回ロード完了後にのみ表示・1件以上読めたときだけ true）。棚卸ID採番を createdAt 昇順＋同順時 id で安定化（管理画面・POS とも同じ順で採番し #C0034 の後に作ったものが #C0028 になる事象を防止）。既に発行した誤った countName を次回読み込み時に作成順で再計算して修正（常に countName を再計算し変更時のみ保存）。** **棚卸：在庫数と実数が一致（差分なし）でも確定で完了できるようにする（まとめて表示で groupItems に保存して allDone で完了に。トーストは「在庫数に変更はありませんが、このまま確定して完了できます」・確定後は「棚卸を完了しました」のみに統一）。** **棚卸：まとめて表示の「null is not an object (evaluating 'Cn.map')」を解消（キャンセル済みで商品0件のとき completedItems が null で .map が落ちる不具合を (completedItems || []).map で防止。stocktakeApi の fetchProductsByGroups で groups を必ず配列に正規化）。** **棚卸：管理画面のCSVアップロード後の表示リストのカード枠・間隔を商品検索と統一（スクロール枠 padding 6px・カード間 marginTop 4px・listIndex で先頭のみ0・未選択時の borderBottom 削除）。カード下部の青線が切れないように表示枠内の余白を合わせた。** **棚卸：商品グループの表示を常に skus（CSV登録順）に統一（resolveSkusToInventoryItemIds の戻り順・管理画面/POSの表示ソート）。管理画面で並び順の説明を追加（商品検索：選択順、コレクション：コレクション選択順＋コレクション表示順、CSV：グループ名行順＋CSV行順）。商品検索のグループ名プレースホルダーを「例: 雑貨グループ」に変更。まとめて表示の「null is not an object (evaluating '_n.map')」を解消（fetchProductsByGroups 戻り値を loadProducts 内の全経路で配列正規化）。** **棚卸：一覧・商品グループ・管理画面履歴の「N件 N/N」をバックグラウンドで取得（先に描画し数値は後から流し込む）。POS棚卸一覧は readInventoryCountById を行ごと、POS商品グループ一覧は表示時に loadProductGroupQuantities を自動実行、管理画面履歴一覧は get_count_full をキューで1件ずつ。取得中は「…」表示。** **棚卸：まとめて表示で fetchProductsByGroups の戻り値を配列に正規化し D.map is not a function を解消（InventoryCountList.jsx の loadGroupProducts）。** **棚卸：管理画面の商品グループ編集でSKU件数が多いと商品リストが読み込めない不具合を修正（Shopify nodes(ids) は250件までなため getVariantsByInventoryItemIds/getVariantsBySkus で250件チャンクに分割。NODES_IDS_MAX=250）。** **POS：トーストをJAN（バーコード）優先で全タイル統一。連続スキャンをロス・発注・仕入・調整でも入庫・棚卸と同様にストレージ→メモリキュー→処理に統一。予定外棚卸不許可時トーストを「商品リストにない商品です」に変更。商品リスト行を memo 化（棚卸・入庫・出庫・ロス・発注・仕入・調整）し数量ボタン操作時の再描画を軽減。棚卸の在庫読み込みを getCurrentQuantitiesBulk（nodes クエリ・50件/リクエスト）で一括取得に変更し高速化。** **POS：ロス・発注・仕入・調整のスキャン処理を棚卸・入庫と同様に統一。追加時は即リスト反映＋トースト、在庫数はバックグラウンド取得。検索追加・数量ボタン・+-変更で既存行の数量だけ増える場合は在庫取得しない（新規行のみ在庫取得）。linesRef で新規行判定。** **棚卸：管理画面の棚卸ID発行を商品グループ「グループを追加」と同じUIに変更（白カード内見出し・青ボタン）。POS：商品グループ一覧で完了・未完了・キャンセルのステータスを count（groupItems/cancelledGroupIds）から即時表示、在庫数は読込ボタンで取得。** 2026-02-26：棚卸POS：fetchProductsByGroups で group.inventoryItemIds フォールバック（CSV由来でも商品リスト・在庫数読込が動作）。2026-02-25：棚卸：管理画面の商品リストモーダルで編集ボタン押下後も状態を維持（編集リセットはモーダル閉じ時のみ）。モーダルを閉じて再度開いたときに古い fetcher.data を無視（lastSubmittedForModalRef で今回の submit のレスポンスのみ処理）。同一ショップで複数ブラウザが重い棚卸モーダルを同時に開いた際の負荷軽減（get_incomplete_group_products のサーバー側キャッシュ・ショップ・棚卸・グループ・offset 単位・TTL2分・棚卸更新時無効化）。POS棚卸：まとめて表示・グループごとに表示で完了/キャンセル済みグループはAPIの groupItems を優先し未完了のみ下書きを使用（キャンセル・完了が正しく反映）。ドキュメント追加：ADMIN_INVENTORY_COUNT_MULTI_BROWSER_LOAD.md（複数ブラウザ負荷・同一ショップと複数ショップの違い・キャッシュ対策）・ADMIN_STOCKTAKE_MODAL_LOAD_AND_CONFIRM_CANCEL.md（商品リスト読み込み中に一括確定・一括キャンセルした場合の挙動）・STOCKTAKE_5SEC_SPEC_ESTIMATE.md（約5秒で処理完了する目安・グループ数が効くのはまとめて表示のみ）**。**棚卸：管理画面の完了/キャンセル時ボタン無効化・ステータス判定修正・モーダル読込の countId 無視・list 由来時 get_count_full 取得。全てキャンセル時の allCancelled を every() に変更。POS：キャンセルステータスとアプリタイル連動（readOnly に status=cancelled とキャンセル済みグループを追加・fixCountsStatusOnly で全グループキャンセル時は status=cancelled に補正・InventoryCountConditions の数量表示で cancelled 考慮）**。**棚卸：管理画面キャンセル対応でPOSアプリタイルに影響が出ないよう修正（cancelledGroupIds を完了判定に含める・status=cancelled は上書きしない・toMinimalCountForList に cancelledGroupIds/productGroupNames・POS の fixCountsStatusOnly/readInventoryCounts/InventoryCountList の allDone でキャンセル済みを完了とみなす）**。**棚卸：POS・管理画面の読み込み最適化（一覧用listメタフィールド・チャンク並列取得・リトライ・actionはcreate_inventory_count時のみ棚卸フル取得・モーダルlist-only時「商品リストを読込中...」表示・Renderタイムアウト注意）**。**棚卸：管理画面でCSVアップロードした商品グループの編集時に商品検索リストが表示されない不具合修正（getVariantsBySkus追加・SKUモード判定でskusありも対象）**。**棚卸・全タイル：追加読み込みタイムアウト延長（初回40秒・追加60秒）・読み込みボタン押下直後の「読込中...」即時表示（全タイル）**。**棚卸：商品リスト「さらに読み込む」250件超対応（コレクション経路 pageInfo/after）・下書き復元時の hasMoreProducts 再設定・まとめて表示の読込ボタン変数修正（c→count）・商品グループ一覧の在庫数読込のレート制限対策（グループ順次・15件バッチ）**。**ロス・注文・調整・発注：履歴詳細の商品リストで設定の初回表示件数と「さらに読み込む」を追加**。**アプリタイル一覧のロケーション・表示件数・タップ後詳細の統一（棚卸・仕入・発注・ロス・調整）**。2026年2月24日分：**アプリ表示件数統一・メタフィールド分割取得（発注・仕入・ロス・調整・棚卸）・設定画面の表示件数説明を最大・推奨のみに変更・棚卸POSのreadInventoryCountsFirstPage/PageとInventoryCountConditions分割取得対応**。**棚卸：商品リスト読み込み安定化・完了/処理中不整合解消・数量0/-対策・ステータス統一・グループ削除後完了扱い**。2026年2月22日分：**必須コンプライアンスWebhook・審査エラー検証通過**。上記に加え、**ホームスマホレイアウト・POS設定/販売チャネルリンク**・**設定画面の破棄・保存を下部固定フッター＋左にステータス表示**・**パートナー価格手順（PARTNER_PRICING_SETUP_STEPS.md）・4プラン（lite-3/lite-10/pro-3/pro-10）・ロケーション数とプラン不一致時の案内と機能制限・Pro料金$120(10loc)/$12(従量)** を反映。2026年2月21日分：公開アプリ課金実装・POS出庫確定後処理の他タイル統一・発注希望納品日UI 等）2026年2月20日分：管理画面・調整の改善（CSV差分・メモ表示・商品リストCSV設定連動）・在庫変動履歴の返品フィルター1つに統一、簡易棚卸（調整）機能・調整設定・変動履歴アクティビティ「調整」・商品リストフッター明細統一、入庫メモ1回追記・予定外表示フォールバック、POS出庫確定後コンディション遷移・下書きリセット修正、調整タイル・UID重複解消・order ??警告修正 等）
**コード確認日**: 2026年3月（**2026-03-05** POS棚卸：単一商品グループで商品リストが読み込まない不具合修正・3経路の商品リスト読み込み同一化を反映。） 2026年3月（**2026-03 実装情報追記**：確定・下書き・棚卸ID名称重複・ステータスダウングレード防止・空上書き防止・履歴フォールバック・POS/管理画面読み込み速度・メタ復元UI非表示を検証・REQUIREMENTS_FINAL.md と各 docs に反映。） 2026年2月（**2026-02-28 棚卸確定追補**：単一グループでステータス完了になるよう resolvedAllIds/groupIdsForCheck。adjustInventoryToActual に Throttled リトライ。確定後メタ read/write に runWithBackgroundWriteRetry（最大3回）。writeInventoryCounts で existing 不足分を merged に補完。単一グループ下書きは count 単位キー。fromStorage ?? count と read リトライ。docs/STOCKTAKE_CONFIRM_VERIFICATION.md。）**2026-02-28 POS棚卸確定**：全4経路でUI先完了→バックグラウンドwrite・下書きは確定成功時のみ削除・pendingBackgroundWriteByCountId で直列化。**2026-02-28 管理画面ソート**：棚卸・入出庫・仕入・発注・ロス・調整にフィルター下ソートカード（昇順/降順・デフォルト降順）。棚卸は「棚卸ID順に並び替え」ボタン削除。**棚卸ID番号重複防止**：create_inventory_count で保存直前に readInventoryCountsChunked→ensureCountNamesOnCounts。**POS棚卸 Throttled 対策**：runWithThrottleRetry・バッチ間遅延・formatSaveError でメッセージ改善。**棚卸**：「商品グループをすべて完了にする」非表示。**POS棚卸一覧**：createdAt 降順（InventoryCountConditions.jsx）。）**2026-02-28 在庫情報：useMemo を React.useMemo に変更（app.inventory-info.tsx）。棚卸：writeInventoryCounts 内で ensureCountNamesBeforeWrite、InventoryCountConditions で full.countName マージ、管理画面で repair_count_names・ensureCountNamesOnCounts・「棚卸IDを修復」ボタン（app.inventory-count.tsx）。docs/STOCKTAKE_COUNTNAME_AUDIT.md。** **2026-02-28 棚卸：在庫差異なし時もUI先完了・確定後遷移でステータス即時反映。** InventoryCountList：差異なしの2経路も即時 toast・onAfterConfirm・setSubmitting(false) の後、read→write→clear を pendingBackgroundWriteByCountId で直列化したバックグラウンド実行。StocktakeScreen：handleAfterConfirm で setCount のあと status===completed なら VIEW.CONDITIONS、未完了ありなら VIEW.PRODUCT_GROUP_SELECTION へ遷移。遷移先で更新済み count を表示するためモーダルを閉じるまでステータスが完了にならない事象を解消。** **2026-02-28 棚卸：アプリタイルリスト・確定処理高速化・完了表示・merge安全化。** StocktakeScreen：handleAfterConfirm(null) 時は count/view をクリアしない。InventoryCountConditions：refresh 失敗時も setCounts([]) しない。InventoryCountList：buildUpdatedCountFromLocalState でローカル組み立て・4経路で read をバックグラウンドに・確定後 merge で read に当該 count が無い場合は配列に追加・ID を String 比較・draft 更新で allCounts を Array ガード。stocktakeApi：fixCountsStatusOnly/readInventoryCounts で status===completed は上書きしない。readInventoryCountsFirstPage の list/フルチャンクを Promise.all で並列取得。InventoryCountConditions：バックグラウンド詳細マージで full.id/x.id を String 比較。InventoryCountProductGroupSelection：draft 更新で ID を String 比較・allCounts を Array ガード。** **2026-02-28 棚卸：在庫有効化エラー時「在庫有効化に失敗しました」に統一・有効化成功率向上（ensureInventoryActivatedAtLocation：追跡ON失敗時も activate 試行・リトライ4回・delayAfterTrackedMs 1000・アイテム間150ms・リトライ時は数量なしで activate・already has 等を既に有効として成功。adjustInventoryToActual：有効化失敗時は失敗アイテムのみ最大2回再試行・仍失敗時は除外せず throw「在庫有効化に失敗しました」。stocktakeApi.js）。** **2026-02-28 在庫変動履歴：棚卸のロケーションを名前表示（api.log-inventory-change で GID 時も resolveLocationName、app.inventory-info で locationNameByLocationId マップ・getChangeHistoryLocationDisplayName、export-change-history-csv.server で locations 取得・getLocationDisplayName。POS InventoryCountList で locationName を API に渡す）。** **2026-02-28 棚卸：最後の1グループ確定でステータス完了（InventoryCountList で groupItems を親の count.groupItems とマージ。在庫調整あり・差分なしの両パス）。** **2026-02-28 棚卸番号名称のID固定（stocktakeApi readInventoryCounts で既存 countName は変更せず欠けている場合のみ max+1 から付与。app.inventory-count で新規発行時に parseCountNameNumber で最大番号取得し max+1 付与）。** **2026-02-27 棚卸：在庫数＝実数で差分なし時の確定UX（先頭トースト削除・確定するで完了・モーダル文言2行化・setSubmitting。InventoryCountList.jsx）。** **2026-02-27 棚卸：ロケーションに在庫レベルがない時の確定失敗を解消（ensureInventoryActivatedAtLocation で在庫有効化・adjustInventoryToActual の先頭で実行。stocktakeApi.js）。** **2026-02-26 棚卸：さらに読み込み・商品がありませんチラつき・棚卸ID採番（stocktakeApi：hasMore 初回 effectiveFirst 以上で true、fixCountsStatusOnly で createdAt+id ソート・countName 常時再計算・anyCountNameChanged で保存。app.inventory-count：create 時も同順で採番。InventoryCountList：loadCompletedRef で「商品がありません」はロード完了後・1件以上読めたときのみ表示）。** **2026-02-26 棚卸：在庫＝実数で差分なしでも確定で完了（InventoryCountList：itemsToAdjust.length === 0 時のまとめて表示で groupItems に全グループ保存・トースト文言変更・確定後トーストは「棚卸を完了しました」のみ）。** **2026-02-26 棚卸：まとめて表示の null.map 追加対策（InventoryCountList：completedItems が null のとき (completedItems || []).map で防止。stocktakeApi：rawGroups を Array.isArray で正規化して groups で .filter が落ちないようにする）。** **2026-02-26 棚卸：CSVアップロード後の表示リストのカード枠・間隔を商品検索と統一（app.inventory-count.tsx）。** **2026-02-26 棚卸：商品グループ表示を skus 順に統一・並び順説明追加・プレースホルダー「雑貨グループ」・まとめて表示の null.map 修正（InventoryCountList loadProducts 全経路で fetchProductsByGroups 戻り値を配列正規化）。** **2026-02-26 棚卸：一覧・商品グループ・管理画面履歴のN件N/Nバックグラウンド取得（InventoryCountConditions, InventoryCountProductGroupSelection, app.inventory-count の listRowDetailFetcher/listCountDetails）。まとめて表示の fetchProductsByGroups 戻り値配列正規化（InventoryCountList loadGroupProducts）。商品グループ編集の getVariantsByInventoryItemIds/getVariantsBySkus を nodes(ids) 250件チャンクに分割（app.inventory-count.tsx）。** **2026-02-26 POS：トーストJAN優先・連続スキャン統一・予定外トースト文言・行メモ化・棚卸在庫一括取得。** **2026-02-26 POS：ロス・発注・仕入・調整のスキャン処理を棚卸・入庫と同様に統一。upsertLineByResolvedVariant で追加時は即 setLines＋トースト、fetchVariantAvailable はバックグラウンド。既存行の数量追加時は在庫取得しない（linesRef で isNewLine 判定、新規行のみ fetchVariantAvailable）。LossProductList.jsx, OrderProductList.jsx, PurchaseProductList.jsx, AdjustmentProductList.jsx。** 2026-02-26 棚卸：管理画面の棚卸ID発行を「グループを追加」と同じUIに変更。POS：商品グループ一覧でステータスを count から即時表示。fetchProductsByGroups の group.inventoryItemIds フォールバック。app.inventory-count.tsx, InventoryCountProductGroupSelection.jsx, stocktakeApi.js）

---

## 📌 要件の再まとめ（2026-02）

| 項目 | 状態 |
|------|------|
| 棚卸ID発行UI | ✅ 完了（2026-02-26。商品グループ設定の「グループを追加」と同じUIに変更：白カード内に「棚卸ID発行」見出し・s-divider、発行ボタンは青 #2563eb・角丸6px・無効時グレーで「グループを追加」と同一スタイル。実装: app.inventory-count.tsx） |
| 履歴モーダルのデバッグ情報削除 | ✅ 完了 |
| 履歴のページネーション | ✅ 完了（表示件数・前へ・次へで統一） |
| CSV1行目・コレクション/SKU検索 | ✅ 現時点で不具合なし |
| 一覧でのCSVまとめてダウンロード | ⏭️ 実装なしで進行 |
| 未完了グループの商品リスト読込 / POS棚卸読み込み速度 | ✅ 完了（入庫並みに最適化済み） |
| 棚卸まとめて表示の不具合修正 | ✅ 完了（0/0表示削除・2つ目以降の商品リスト読込・発行時全グループ分inventoryItemIds取得・502対策。2026-02-17にまとめて表示の安定化：readProductGroupsを1回取得してcachedProductGroupsで渡す・0件時1回リトライ・要因ドキュメント追記。要因・対策は docs/STOCKTAKE_MULTIPLE_GROUPS_PRODUCT_LIST_CAUSE.md） |
| 棚卸：CSVグループで履歴の数量母数・商品リスト表示 | ✅ 完了（2026-02-17。get_incomplete_group_products に skus フォールバック（パターン1b）を追加。要因・対策は docs/STOCKTAKE_CSV_GROUP_HISTORY_QUANTITY_CAUSE.md） |
| 棚卸：商品リスト読み込み安定化・完了/処理中不整合・数量0/-・ステータス統一・グループ削除後完了 | ✅ 完了（2026-02-24。管理画面：incompleteGroupProducts キー正規化・読み込み中表示・エラー時 loading 解除・locationId GID 正規化・一覧用 incompleteGroupProductsForList キー正規化・完了判定で削除済みグループは完了とみなす。POS：全て0・差分なし/在庫調整ありでも groupItems に保存・readInventoryCounts の後方互換廃止・削除済みグループは完了とみなす。要因・対策は docs/STOCKTAKE_ADMIN_VS_APP_STATUS_CAUSE.md） |
| アプリ表示件数の統一・メタフィールド分割取得・設定説明 | ✅ 完了（2026-02-24。アプリ表示件数を設定値で統一。発注・仕入・ロス・調整・棚卸のメタフィールドを first/after で分割取得。設定画面の表示件数項目説明を「最大・推奨」のみに変更。棚卸POS：stocktakeApi に readInventoryCountsFirstPage/Page とヘルパー追加、InventoryCountConditions を分割取得対応。実装: app.settings.tsx、各履歴loader、extensions/stock-transfer-stocktake） |
| アプリタイル一覧のロケーション・表示件数・タップ後詳細の統一（棚卸・仕入・発注・ロス・調整） | ✅ 完了（2026-02-25。①ロケーション：発注・仕入・ロス・調整でロケーションIDをGID/数値で正規化してフィルタ（他ロケーション非表示）。棚卸はフィルタ後0件でも全件フォールバックを削除。②並び順：全5タイルで履歴一覧を日付降順で表示。③タップ後詳細：発注・ロス・調整・仕入は一覧を軽く（itemsを落としたstate）、詳細はタップ時にrefから取得し入庫・出庫と同様の操作感に統一。実装: OrderHistoryList.jsx, LossHistoryList.jsx, AdjustmentHistoryList.jsx, PurchaseHistoryList.jsx, InventoryCountConditions.jsx。docs/APP_TILE_LIST_LOAD_AND_LOCATION_FIX.md） |
| 棚卸：商品リスト「さらに読み込む」250件超・下書き復元・まとめて表示読込・在庫数読込 | ✅ 完了（2026-02-25。①コレクション経路で pageInfo/after による次ページ取得を実装し、250件超も取得可能に（stocktakeApi.js の collectionPageInfo・InventoryCountList の collectionPageInfoRef）。②下書き復元時に hasMoreProducts を再設定し、未読込リストを復元後も読めるように。③まとめて表示の読込ボタンで c→count の参照ミスを修正。④商品グループ一覧の在庫数読込をグループ順次処理・getCurrentQuantity を15件バッチ化しレート制限で0件になる事象を防止。docs/STOCKTAKE_UX_TAP_AND_LOAD_BUTTONS.md） |
| 履歴詳細の商品リスト：初回表示件数・さらに読み込む（ロス・注文・調整・発注） | ✅ 完了（2026-02-25。各履歴一覧で詳細表示時の商品リストに設定の productList.initialLimit を反映し、超過分は「さらに読み込む」で表示。実装: LossHistoryList.jsx, OrderHistoryList.jsx, AdjustmentHistoryList.jsx, PurchaseHistoryList.jsx。docs/STOCKTAKE_UX_TAP_AND_LOAD_BUTTONS.md） |
| 棚卸・全タイル：追加読み込みタイムアウト延長・読み込みボタン即時フィードバック | ✅ 完了（2026-02-25。①棚卸 stocktakeApi：初回40秒・追加60秒に変更、fetchProductsByGroups内のgraphqlにtimeoutMsを渡す。②全タイルの読み込み系ボタン：setLoading(true)等の直後に await setTimeout(0) を挿入し、押した直後に「読込中...」を描画してからAPI取得開始。注文・ロス・調整・発注・入庫・出庫・棚卸の履歴再読込/読込/さらに読み込む/検索/在庫更新等。実装: stocktakeApi.js, 各 *HistoryList.jsx, *ProductList.jsx, ModalOutbound.jsx, InboundListScreen.jsx, Modal.jsx, InboundShipmentSelection.jsx, InventoryCountConditions.jsx, InventoryCountProductGroupSelection.jsx, OutboundReadyToShipEdit.jsx） |
| 棚卸：POS・管理画面の読み込み最適化（一覧list・並列・リトライ・action軽量化・list-onlyモーダル） | ✅ 完了（2026-02-25。POS: 一覧用メタフィールド inventory_counts_list_v1・棚卸ID→チャンクのインデックス・readInventoryCountsFirstPage/Page の並列化・軽量化・readInventoryCountById のインデックス参照。管理画面: loader で list 優先・フルチャンクは list が無い時のみ、チャンク並列取得・リトライ、action では create_inventory_count のときだけ readInventoryCountsChunked。モーダルで list 由来の棚卸時は「商品リストを読込中...」表示。Render タイムアウトは docs/STOCKTAKE_APP_TILE_LOAD_PERFORMANCE_ANALYSIS.md に記載） |
| 棚卸：管理画面でCSVアップロードした商品グループの編集で商品リストが表示されない不具合 | ✅ 完了（2026-02-25。編集時の SKU モード判定を「inventoryItemIds が空でも skus があれば SKU モード」に変更。getVariantsBySkus アクションを追加し、skus のみのグループ編集時に商品検索リストを表示。実装: app.inventory-count.tsx） |
| 棚卸POS：CSV・商品検索由来の商品グループで商品リスト・在庫数読込が空になる不具合 | ✅ 完了（2026-02-26。商品検索・CSVから作成をマストとするため、fetchProductsByGroups で棚卸の inventoryItemIdsByGroup が無い場合に product_groups_v1 の group.inventoryItemIds をフォールバック使用。CSV由来・コレクションなしのグループでも商品リスト表示・在庫数読込が動作。実装: extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js） |
| 棚卸：管理画面の棚卸ID発行UIをグループを追加と同じに | ✅ 完了（2026-02-26。白カード内見出し「棚卸ID発行」・発行ボタンを青ボタン（グループを追加と同じスタイル）に変更。実装: app.inventory-count.tsx） |
| 棚卸POS：商品グループ一覧でステータスを即時表示（在庫数は読込ボタン） | ✅ 完了（2026-02-26。完了・未完了・キャンセルを count の groupItems・cancelledGroupIds から即時表示。在庫数（件数・実数/在庫数）は従来どおり在庫数読込ボタンで取得。getCancelledGroupIdSet を stocktakeApi から export。実装: InventoryCountProductGroupSelection.jsx, stocktakeApi.js） |
| POS：ロス・発注・仕入・調整のスキャン処理統一・在庫取得は新規行のみ | ✅ 完了（2026-02-26。スキャン時は棚卸・入庫と同様に即リスト反映＋トースト、在庫数はバックグラウンド取得。検索追加・数量ボタン・+-変更で既存行の数量だけ増える場合は在庫取得しない（linesRef で isNewLine 判定、新規行のみ fetchVariantAvailable）。実装: LossProductList.jsx, OrderProductList.jsx, PurchaseProductList.jsx, AdjustmentProductList.jsx） |
| POS：トーストJAN優先・連続スキャン統一・予定外トースト・行メモ化・棚卸在庫一括取得 | ✅ 完了（2026-02-26。①トースト：追加時メッセージを全タイルで JAN（barcode）→ SKU → 商品名 の優先で統一。②連続スキャン：ロス・発注・仕入・調整でも入庫・棚卸と同様にストレージ→メモリキュー（scanQueueRef）→ 100ms tick で取り出し・processScanQueue で1件ずつ resolve/追加。③予定外棚卸不許可時：「商品リストにない商品です」に変更（設定に触れない文言）。④行メモ化：棚卸 InventoryCountLineRow・入庫 InboundAddedLineRowMemo・出庫 OutboundAddedLineRowMemo・ロス/発注/仕入/調整の各 AddedLineRowMemo を memo 化し、inc/setQty/remove 等を安定参照で渡して数量変更時は変更行のみ再描画。⑤棚卸在庫：getCurrentQuantitiesBulk（nodes クエリ・50件/リクエスト）を追加し、初回読込・追加読込・在庫更新・グループ一覧在庫・fetchProductsByGroups の在庫フィルタを一括取得に変更。実装: InventoryCountList.jsx, InboundUiParts.jsx, InboundListScreen.jsx, ModalOutbound.jsx, LossProductList.jsx, OrderProductList.jsx, PurchaseProductList.jsx, AdjustmentProductList.jsx, stocktakeApi.js, InventoryCountProductGroupSelection.jsx） |
| 棚卸：一覧・商品グループ・管理画面履歴の「N件 N/N」をバックグラウンドで取得 | ✅ 完了（2026-02-26。①POS棚卸一覧：表示後に readInventoryCountById を行ごとバックグラウンド実行し groupItems/items をマージ、取得中は「…」表示。②POS商品グループ一覧：表示時に loadProductGroupQuantities を自動実行し在庫数読込ボタンなしでN件 N/Nを後から表示。③管理画面履歴一覧：listRowDetailFetcher で get_count_full をキューで1件ずつ実行、listCountDetails にマージし取得中は「…」、行クリック時は取得済みデータをモーダルに渡して高速化。実装: InventoryCountConditions.jsx, InventoryCountProductGroupSelection.jsx, app.inventory-count.tsx） |
| 棚卸：まとめて表示の「D.map is not a function」修正 | ✅ 完了（2026-02-26。fetchProductsByGroups が { products, hasMore } を返す場合に .map で落ちる不具合。loadGroupProducts 内で戻り値を Array.isArray(x) ? x : (x?.products ?? []) で配列に正規化してから .map。実装: InventoryCountList.jsx） |
| 棚卸：まとめて表示の「null is not an object (evaluating '_n.map')」修正 | ✅ 完了（2026-02-26。fetchProductsByGroups が null 等を返した場合に .map/.forEach で落ちる不具合。loadProducts 内の単一グループ・まとめて表示の全経路で戻り値を Array.isArray(raw) ? raw : (raw?.products ?? []) で配列に正規化。実装: InventoryCountList.jsx） |
| 棚卸：まとめて表示の「null is not an object (evaluating 'Cn.map')」追加対策 | ✅ 完了（2026-02-26。要因：キャンセル済みで商品0件のグループで completedItems が null のまま「if (completedItems \|\| isGroupCancelled)」ブロックに入り、completedItems.map で落ちていた。対策：completedItems.map を (completedItems \|\| []).map に変更。あわせて stocktakeApi の fetchProductsByGroups で rawGroups を Array.isArray で正規化し groups の .filter が null で落ちないようにした。実装: InventoryCountList.jsx, stocktakeApi.js） |
| 棚卸：在庫数と実数が一致（差分なし）でも確定で完了できるようにする | ✅ 完了（2026-02-26。まとめて表示で itemsToAdjust.length === 0 のとき、hasCountedItems が false のグループも groupItems に保存するよう変更し allDone でステータスを完了に。トーストは「在庫数に変更はありませんが、このまま確定して完了できます」、確定後は「棚卸を完了しました」のみ（在庫調整なしの括弧を削除）。確定モーダル内の説明文も同趣旨に変更。実装: InventoryCountList.jsx） |
| 棚卸：商品リスト250件以上で「さらに読み込み」が出ない可能性への対策 | ✅ 完了（2026-02-26。fetchProductsByGroups で初回 offset=0 かつ uniqueVariants.length >= effectiveFirst のとき hasMore を true にし、設定上限以上あるのにボタンが表示されない事態を防止。実装: stocktakeApi.js） |
| 棚卸：商品リスト読み込み中の「商品がありません」チラつき防止 | ✅ 完了（2026-02-26。loadCompletedRef を追加し、初回ロード完了後にのみ「商品がありません」を表示。1件以上読めたとき・下書き復元・完了/キャンセル表示時のみ loadCompletedRef を true にし、コレクション→CSV の順で0件になる瞬間の表示を防止。実装: InventoryCountList.jsx） |
| 棚卸番号名称（#C0001）のID固定・重複なく積み上げ | ✅ 完了（2026-02-28。①一度振り分けた countName は同じ棚卸IDに固定（再計算・上書きしない）。②POS readInventoryCounts：既に countName がある場合はそのまま。欠けている場合のみ既存の最大番号+1 から作成日時順で付与し保存。③管理画面の新規発行時は既存の最大番号+1 を付与（sorted.length+1 を廃止）。parseCountNameNumber で #C0001 形式から数値を取得。実装: stocktakeApi.js, app.inventory-count.tsx） |
| 棚卸：ロケーションに在庫レベルがない時の確定失敗を解消・在庫有効化の成功率向上 | ✅ 完了（2026-02-27 初回、2026-02-28 強化。①在庫有効化：adjustInventoryToActual 実行前に ensureInventoryActivatedAtLocation で nodes(ids) により在庫レベル未作成のアイテムを検出し、inventoryItemUpdate(tracked:true)・inventoryActivate でロケーションに在庫レベルを作成してから inventorySetQuantities を実行。②2026-02-28：失敗時メッセージを「在庫有効化に失敗しました」に統一。有効化成功率向上のため、追跡ON失敗時も activate を試行、リトライ4回・delayAfterTrackedMs 1000・アイテム間150ms・リトライ時は数量なしで activate・「already has」等を既に有効として成功扱い。adjustInventoryToActual で有効化失敗時は失敗アイテムのみ最大2回再試行し、仍失敗時は除外せず throw。実装: extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js） |
| 棚卸：在庫数＝実数で差分なし時の確定UX改善 | ✅ 完了（2026-02-27。確認モーダルで「確定する」を押すと確定・完了できるように。先頭トースト「在庫数に変更はありませんが…」を削除し成功時は「棚卸を完了しました」のみ表示。itemsToAdjust.length===0 と allItemsToAdjust.length===0 の両パスで setSubmitting(true/false) を追加。モーダル文言を2行に変更「在庫数に差異はありません。」「確定する」で棚卸を完了できます。実装: InventoryCountList.jsx） |
| 棚卸：確定後のフッターステータス・差分あり/なしのバックグラウンド処理・待機時間最小化 | ✅ 完了（2026-02-27 初回、2026-02-28 拡張。①ステータス：全確定成功パスで onAfterConfirm(updatedCount) を渡し親で setCount してフッターを「完了」に即時更新。②**全4経路で待機時間最小化**：差異あり（まとめて・単一）は adjust 成功直後に toast・onAfterConfirm(locallyBuilt)・setSubmitting(false) でUIを先に完了し、read/write/clear はバックグラウンド。差異なし（まとめて・単一）も同様に即時 toast・onAfterConfirm(locallyBuilt)・setSubmitting(false) の後、read→write→clear をバックグラウンド実行。③**下書きは確定成功時のみ削除**：clearAllInventoryCountDraftsForCount は write 成功後の .then 内でのみ呼び出し。失敗時は呼ばず確定成功するまで自動保存は消えない。④**同一棚卸での連続確定時の競合防止**：pendingBackgroundWriteByCountId（Map）で count 単位にバックグラウンド write を直列化し、後者の read が前者の write 完了前に走って上書きする事象を防止。実装: InventoryCountList.jsx, StocktakeScreen.jsx） |
| 棚卸：確定まわり（単一グループステータス・在庫調整Throttled・メタread/writeリトライ・下書きキー・検証） | ✅ 完了（2026-02-28。①単一グループでステータスが「完了」にならない不具合：buildUpdatedCountFromLocalState で resolvedAllIds、mergeCountWithStorage で groupIdsForCheck。②在庫調整の Throttled 対応：adjustInventoryToActual 内で inventorySetQuantities を runWithThrottleRetry でラップ、リトライ条件に throttle/429 追加（stocktakeApi.js）。③確定後のメタ read/write リトライ：runWithBackgroundWriteRetry（最大3回・2秒×試行）を4経路すべてに適用。④writeInventoryCounts で既存より少ない件数で上書きしないガード（existing の不足分を merged に補完）。⑤単一グループの下書きは count 単位キー（inventoryCountDraftKeySingleGroup）で保存・復元・削除、復元時 LEGACY_KEY フォールバック。⑥確定時 fromStorage ?? count と read リトライで他グループの groupItems を落とさない。検証: docs/STOCKTAKE_CONFIRM_VERIFICATION.md、docs/STOCKTAKE_DRAFT_LOSS_CAUSES.md。実装: InventoryCountList.jsx, stocktakeApi.js） |
| 棚卸：最後の1グループ確定時にステータスが「完了」になるよう修正 | ✅ 完了（2026-02-28。複数グループを1つずつ確定する場合、確定時の groupItems を readInventoryCountsRaw の c.groupItems のみでなく親の count.groupItems とマージするよう変更。既に確定済みの他グループを含めて allDone を判定するため、最後の1つを確定した際にステータスが「完了」に更新される。在庫調整あり・差分なしの両パスで対応。実装: InventoryCountList.jsx） |
| 棚卸：在庫差異なし時もUI先完了・確定後遷移でステータス即時反映 | ✅ 完了（2026-02-28。①在庫差異なし：まとめて表示・単一グループの2経路とも、buildUpdatedCountFromLocalState で locallyBuilt を組み立てた直後に toast・onAfterConfirm(locallyBuilt)・setSubmitting(false) でUIを先に完了し、read→write→clear は pendingBackgroundWriteByCountId で直列化したバックグラウンド実行（setTimeout(0) 廃止・待機時間最小化）。②確定後遷移：StocktakeScreen の handleAfterConfirm で setCount のあと、status===completed ならコンディション画面、未完了ありなら商品グループリストへ遷移。実装: InventoryCountList.jsx, StocktakeScreen.jsx） |
| 棚卸：アプリタイルリスト・確定処理高速化・完了表示・merge安全化 | ✅ 完了（2026-02-28。①アプリタイルからリスト表示時に棚卸IDが消えない：handleAfterConfirm(null) 時は何もしない・refresh 失敗時も setCounts([]) しない。②確定処理の高速化：buildUpdatedCountFromLocalState でローカル組み立て・4経路すべて「UI先完了→read/write/clear はバックグラウンド」で待機時間最小化・下書きは write 成功時のみ clear・pendingBackgroundWriteByCountId で直列化。readInventoryCountsFirstPage のチャンクを Promise.all で並列取得。③完了が未処理に戻る不具合：fixCountsStatusOnly/readInventoryCounts で status===completed は上書きしない。④確定後 merge・ID 比較の安全化：read に当該 count が無い場合は配列に追加・ID を String 比較に統一・Conditions のバックグラウンド詳細マージ・draft 更新で allCounts を Array ガード。実装: StocktakeScreen.jsx, InventoryCountConditions.jsx, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx, stocktakeApi.js） |
| 棚卸：棚卸IDが空白で上書きされないよう write 前補完・表示時の countName 反映 | ✅ 完了（2026-02-28。①POS：writeInventoryCounts 内で ensureCountNamesBeforeWrite を実行し、確定後 readInventoryCountsRaw 由来の list を書くときも欠けている countName のみ付与。②POS：readInventoryCountById のバックグラウンドマージで full.countName を反映（InventoryCountConditions.jsx）。③監査メモ: docs/STOCKTAKE_COUNTNAME_AUDIT.md。実装: stocktakeApi.js, InventoryCountConditions.jsx） |
| 管理画面：棚卸IDを修復する機能 | ✅ 完了（2026-02-28。棚卸「発行」タブに「棚卸IDを修復」ボタン。action repair_count_names で readInventoryCountsChunked→ensureCountNamesOnCounts→writeInventoryCountsChunked。修復件数返却・成功時 revalidate で一覧即時反映。draft が POS に表示されない場合でも空白の棚卸IDを一括修復可能。実装: app.inventory-count.tsx） |
| 棚卸：空白のIDを絶対に作らない・空白で上書きしない・バックアップを残す | ✅ 完了（2026-02。①**空白のIDを生成しない**：書き込み直前に filterInvalidCountsBeforeWrite で id ありで countName または locationId が空白のレコードを配列から除外し保存しない。②**空白で上書きしない**：mergeExistingNonBlank で既存の locationId/productGroupIds/groupItems を補完（既存）。③**バックアップ**：書き込み前に現在の一覧（minimal）をメタフィールド inventory_counts_backup_v1 に 1 世代保存（60KB 以内）。POS: stocktakeApi.js。管理画面: app.inventory-count.tsx。監査: docs/STOCKTAKE_COUNTNAME_AUDIT.md） |
| 在庫情報：useMemo is not defined エラー対策 | ✅ 完了（2026-02-28。React を import し useMemo を React.useMemo に変更。loader エラー時はフォールバック返却・コンポーネントで loaderData.error 時は簡易エラーメッセージ表示。実装: app.inventory-info.tsx） |
| 棚卸：商品グループの表示を常に skus（CSV登録順）に統一 | ✅ 完了（2026-02-26。resolveSkusToInventoryItemIds の戻り値を入力 skus の並びで返すよう変更。getVariantsByInventoryItemIds/getVariantsBySkus/get_incomplete_group_products で返却を ids 順にソート。POS fetchProductsByGroups で inventoryItemIds 経由取得時は idsToFetch 順でソート。実装: app.inventory-count.tsx, stocktakeApi.js） |
| 棚卸：管理画面の商品グループ作成で並び順の説明を追加 | ✅ 完了（2026-02-26。商品検索・コレクション検索・CSVアップロードの各説明の下に「並び順：選択順」「並び順：コレクション選択順＋コレクション表示順」「並び順：グループ名行順＋CSV行順」を表示。商品検索のグループ名プレースホルダーを「例: 雑貨グループ」に変更。実装: app.inventory-count.tsx） |
| 棚卸：管理画面のCSVアップロード後の表示リストのカード枠・間隔を商品検索と統一 | ✅ 完了（2026-02-26。CSVプレビューリストのスクロール枠を商品検索と同じ padding: 6px に変更。flex/gap をやめ、カードは marginTop: 先頭0・2件目以降4px。listIndex を map の第2引数で取得するよう修正。未選択時の borderBottom を削除しカード枠を商品検索と同一に。カード下部の青線が切れないように表示枠内の余白を合わせた。実装: app.inventory-count.tsx） |
| 棚卸：管理画面の商品グループ編集でSKU件数が多いと商品リストが読み込めない不具合 | ✅ 完了（2026-02-26。要因：Shopify GraphQL nodes(ids) は250件まで。getVariantsByInventoryItemIds と getVariantsBySkus で全IDを1リクエスト送っていたため251件以上で失敗。対応：NODES_IDS_MAX=250 を定義し、ids を250件ずつチャンクに分割して nodes(ids) を複数回実行し結果をマージ。実装: app.inventory-count.tsx） |
| 棚卸：管理画面キャンセル対応でPOSアプリタイルに影響が出ないよう修正 | ✅ 完了（2026-02-25。管理画面でキャンセルしたグループをPOS側で正しく扱う。stocktakeApi: getCancelledGroupIdSet・fixCountsStatusOnly/readInventoryCounts で cancelledGroupIds を完了判定に含め status=cancelled は上書きしない・toMinimalCountForList に cancelledGroupIds/productGroupNames を追加。InventoryCountList: cancelledGroupIdSet・allDone でキャンセル済みグループを完了とみなす・newStatus で status=cancelled を保持。**2026-02-25 追加**：管理画面で完了/キャンセル時は編集・確定・キャンセル・リセットを全てグレーアウト、allCancelled を every() に変更、get_incomplete_group_products に countId で古いレスポンス無視、list 由来モーダルで get_count_full 取得。POS：readOnly に status=cancelled とキャンセル済みグループ（cancelledGroupIdSet）を追加、fixCountsStatusOnly で全グループキャンセル時は status=cancelled に補正、InventoryCountConditions の数量表示で cancelled 考慮。実装: app.inventory-count.tsx, stocktakeApi.js, InventoryCountList.jsx, InventoryCountConditions.jsx） |
| 棚卸：管理画面の商品リストモーダルで編集ボタン押下後すぐに状態が戻る不具合 | ✅ 完了（2026-02-25。要因：モーダル表示中の useEffect が modalCount?.id 等の変化で再実行され編集状態をリセットしていた。対応：編集モード・編集数量のリセットを「モーダルを閉じたとき」のみに限定。実装: app.inventory-count.tsx） |
| 棚卸：管理画面でモーダルを閉じて再度開くと読み込まれない商品グループが発生する不具合 | ✅ 完了（2026-02-25。要因：useFetcher の data はアンマウント後も残り、再オープン時に前回のレスポンスが処理されていた。対応：lastSubmittedForModalRef で「今回のモーダルで submit した countId/groupId」を保持し、fetcher.data はその組み合わせと一致するときのみ反映。実装: app.inventory-count.tsx） |
| 棚卸：同一ショップで複数ブラウザが重い棚卸モーダルを同時に開いた際の負荷軽減 | ✅ 完了（2026-02-25。get_incomplete_group_products のレスポンスをサーバー側で in-memory キャッシュ。キー: shop:countId:groupId:offset、TTL 2分。棚卸の数量更新・確定・キャンセル・リセット等の action で当該棚卸のキャッシュを無効化。docs/ADMIN_INVENTORY_COUNT_MULTI_BROWSER_LOAD.md） |
| 棚卸：POSアプリタイルでまとめて表示・グループごと表示時に完了/キャンセル済みグループが下書きで上書きされる不具合 | ✅ 完了（2026-02-25。完了・キャンセル済みグループは常に API の groupItems を表示し、未完了グループのみ下書きを参照。履歴から完了/キャンセル棚卸を開いた場合も下書き復元せず API データを表示。実装: InventoryCountList.jsx。docs/STOCKTAKE_DRAFT_AND_READONLY_QA.md） |
| 棚卸ページ上部メニュー下の余白 | ✅ 微調整済み（狭くした） |
| 設定の「破棄」「保存」ボタン | ✅ 完了（下部に固定フッターで常時表示。左にステータス「保存しました」「未保存の変更があります」等、右に破棄・保存ボタン。見逃し防止のためスクロール時も表示。実装: app.settings.tsx） |
| 入出庫履歴モーダルを棚卸UIに寄せた表示 | ✅ 完了（配送単位ブロック・進捗状況・予定外別ブロック） |
| 棚卸モーダル進捗状況の表示位置 | ✅ 情報欄最下部に変更（入出庫と同様） |
| 棚卸履歴IDモーダル：商品グループごとの進捗カウント | ✅ 完了（2026-02-18。「X/Yグループ完了」のXに itemsByGroup.size を使っていたため常にY/Y表示になっていた不具合を修正。completedGroupsMap から完了グループ数を算出するよう変更。実装: app.inventory-count.tsx） |
| 棚卸単一グループ時のブロック背景 | ✅ 完了（複数と同じ背景色・角丸で統一） |
| 棚卸の予定外を別ブロック表示 | ✅ 完了（入出庫の「予定外入庫」ブロックと同様） |
| 入出庫履歴の予定外リスト（入庫拡張メモ形式対応） | ✅ 完了（形式Bパース・末尾「, 数量: N」必須でタイトル混入防止。入庫拡張メモにオプション・JAN出力。管理画面でJAN・オプション表示） |
| 仕入履歴の予定外反映（未処理から入庫確定時） | ✅ 完了（POSで isExtra 保存、管理画面で予定外ブロック・一覧（予定外: N件）・CSV種別列。予定外で option1〜3 保存） |
| 棚卸：予定外棚卸許可設定 | ✅ 完了（棚卸設定タブに「予定外棚卸許可」をCSV設定の上に配置。不許可時はアプリで予定外追加をブロック） |
| 入庫メモを1回追記に変更（在庫調整履歴の追記漏れ防止） | ✅ 完了（確定処理の最後に「予定外＋予定超過＋メモ＋在庫調整履歴」を1回で追記。2回目追記の失敗で在庫調整履歴が残らない事象を防止。InboundListScreen.jsx） |
| 入出庫履歴：予定外形式B(旧)のオプション表示フォールバック | ✅ 完了（タイトルに「 / 」が含まれる場合、商品名とオプションを分離して表示。過去データもオプション列に表示。app.history.tsx） |
| 管理画面のステータスをバッジ表示 | ✅ 完了（入出庫・ロス・棚卸の一覧・モーダル） |
| 出庫ロケーション選択のインライン展開 | ✅ 完了（モーダル→ボタン押下で同一画面内展開、変更/閉じるトグル） |
| 出庫到着時刻ラベル「時間指定」化 | ✅ 完了 |
| 履歴モーダルに配送情報（配送業者・配送番号・予定日）追加 | ✅ 完了（入庫先とステータスの間に表示） |
| 本番前の `console.log` 整理 | ✅ 完了（app/ のルート・API・Webhook および 全POS拡張のデバッグ用を削除。api.log-inventory-change の Token payload / Called / Updated ログ削除を含む。loader/action の catch 内 console.error は本番追跡のため残置） |
| 公開アプリ向け・リスティング準備 | ✅ ガイド整備済み（RELEASE_REQUIREMENTS_PUBLIC_APP.md、docs/LISTING_ASSETS_GUIDE.md） |
| POS表記・UI微調整（画像ON/OFF統一・明細/SKU件数・フッター配置等） | ✅ 完了（本文「直近の主な更新」に記載） |
| 発注機能：発注先編集・原価・販売価格取得・CSV出力拡張 | ✅ 完了（商品リストモーダル内で発注先編集、原価・販売価格の自動取得・保存、CSV出力項目拡張） |
| 仕入・発注：処理確定文言・CSV名・名称引き継ぎ・JAN/オプション | ✅ 完了（#P0000表示・CSVファイル名統一・発注→仕入名称・loadItemsでJAN/オプション補完）。残りはPOS仕入タイル（#B0000） |
| 在庫変動履歴機能（Phase 5-2） | ✅ 完了（共通ユーティリティ・Webhook実装・一覧表示・CSV出力・UI調整） |
| 在庫履歴のアクティビティ種別振り分け | ✅ 完了（管理/ロス/仕入/入出庫/棚卸/売上/返品/**キャンセル戻り（order_cancel）**/**調整（adjustment）**。Webhook二重防止・api/log-inventory-change で種別記録・上書き。2026-02-10 に出庫確定・入庫通常受領でのAPI呼び出しを追加し全確定処理で網羅。2026-02-13 にアクティビティ反映の強固化・二重防止・変動数「-」対策を追加。**2026-02-20** 簡易棚卸（調整）確定時に activity=adjustment で記録し、変動履歴のフィルター・ラベルに「調整」を追加。**2026-02-13 履歴UI**：仕入キャンセル→「仕入」、キャンセル戻り→「返品」に表示統一。変動後数量→変動後在庫数。getActivityDisplayLabel でラベル変換堅牢化。**フィルター**：仕入に続き「返品」を1つに統一（refund・order_cancel を選択時は両方検索）。実装: app.inventory-info.tsx） |
| 公開アプリ用 appUrl 統一・切り替え | ✅ 完了（extensions/common/appUrl.js で public/inhouse 切り替え、全POS拡張で参照） |
| リリース時必須対策の要件整理 | ✅ 完了（RELEASE_REQUIREMENTS_PUBLIC_APP.md セクション5 に記載。デプロイで履歴が消えないよう本番DB永続化、管理画面を開かなくても動くよう初回オープン案内） |
| 在庫・変動履歴の改善（2026-02-10 以降） | ✅ 完了（スナップショット共通化・変動日付TZ統一・バッチAPI・ロスと同様の処理に統一・履歴オプション3列。本文「このチャットで決めた要件・実装と進捗」に詳細） |
| 在庫変動履歴のロケーション名表示 | ✅ 完了（api/log-inventory-change でロケーション名が未設定・「出庫元」・**GID形式（gid://...）** のときも GraphQL で実ロケーション名を取得して保存。管理画面一覧では locations から GID/数値ID→名前のマップを組み、表示時に getChangeHistoryLocationDisplayName で解決（既存で DB に GID が入っている場合も名前表示）。CSV エクスポートでも同様に locations 取得してロケーション名を解決。POS 棚卸確定時は画面で取得済みの locationName を API に渡す。実装: api.log-inventory-change.tsx, app.inventory-info.tsx, app/export-change-history-csv.server.ts, InventoryCountList.jsx） |
| 希望納品日・到着予定日ボタン設定UI | ✅ 完了（発注：希望納品日を発注先マスタと分離・CSV風リストでチェック・並び順・ボタン名・日数・上下。出庫：到着予定日も同様。ボタン名のカスタムラベル保存・POSで表示。初期は希望納品日=1週間後/1ヶ月後含む、到着=1日後/2日後） |
| 入出庫・仕入・ロス・棚卸のCSV出力項目設定 | ✅ 完了（設定画面の入庫・仕入・ロス・棚卸各タブに「〇〇履歴CSV出力項目設定」を追加。発注と同様のUIで項目のオン/オフ・並び順・デフォルトに戻す。各履歴画面のCSVダウンロードは設定の並び・含める列で出力） |
| 簡易棚卸（調整）機能 | ✅ 完了（2026-02-20。POS拡張 stock-transfer-adjustment：ロスUIベース、コンディションはロケーション・日付・スタッフ・メモのみ。商品リストは在庫数＋実数、確定時は絶対数で差分調整・activity=adjustment で変動履歴に記録。管理画面：設定に「調整設定」タブ・調整履歴CSV出力項目設定、メニューに「調整」を棚卸の直下に配置。変動履歴のアクティビティに「調整」を追加。**管理画面改善**：調整設定CSV項目に「差分」を追加、調整履歴一覧・商品リストモーダルを「理由」→「メモ」表示に統一、商品リストモーダルのテーブルをCSV出力項目設定の並び・ON/OFFに連動。詳細は docs/SIMPLE_STOCKTAKE_ADJUSTMENT_FEASIBILITY.md） |
| 商品リスト固定フッターの明細表示統一 | ✅ 完了（2026-02-20。棚卸商品リストに「明細 N」を追加。入庫・出庫・仕入・発注・ロス・棚卸・調整の全商品リストで固定フッター中央に明細を含む表示に統一。2行以上のときは中央揃え。調整はスキャン・検索追加時は実数=1で追加し数量ボタンでカウント可能に） |
| 在庫変動履歴のアクティビティフィルター「返品」統一 | ✅ 完了（refund と order_cancel の2種を、仕入と同様にフィルター上は1つの「返品」に統一。選択時は両方を検索対象に展開。URL正規化で旧URLも対応。実装: app.inventory-info.tsx） |
| POS出庫：確定後のコンディション遷移・下書き削除の確実化（他タイルと同様の処理に統一） | ✅ 完了（2026-02-21。logInventoryChangeToApi を try/catch で囲み API 失敗時も下書き削除・遷移を実行。確定ボタン側でモーダル閉じたあとに onConfirmSuccess を実行。実装: ModalOutbound.jsx） |
| 発注：希望納品日の入力欄と日付ボタンの間隔・右寄せ（出庫の到着予定日と統一） | ✅ 完了（2026-02-21。gap=small・justifyContent=end・wrap。実装: OrderConditions.jsx） |
| ホームのスマホレイアウト | ✅ 完了（767px以下で現在の料金プラン・ロケーション数を最上部に100%幅で表示。PCでは従来どおり右カラム。order/flex で制御。実装: app._index.tsx） |
| ホームのPOSアプリタイル追加リンク | ✅ 完了（「POSの設定を開く」で販売チャネルPOSの設定を、「販売チャネル一覧を開く」でチャネル一覧を新しいタブで開く。storeHandle を loader/context で渡し、admin.shopify.com/store/{handle}/apps/point-of-sale-channel と settings/channels へリンク。実装: app._index.tsx, app.tsx） |
| 公開アプリ課金（プラン取得・サブスク作成・10loc超Usage・4プラン・ロケーション一致制限・Pro料金） | ✅ 完了（getShopPlan で currentAppInstallation.activeSubscriptions から plan 判定。app/utils/billing.ts：getPlanFromActiveSubscriptions・getMaxLocationsFromSubscriptionName・reportUsageRecord・createAppSubscription。**Pro料金**：10ロケーションまで $120/月、11ロケーション目以降 $12/ロケーション（BASE_PRICE_UP_TO_10.pro=120、USAGE_PRICE_PER_LOCATION.pro=12）。**4プラン対応**：パートナーで lite-3/lite-10/pro-3/pro-10 の Managed pricing を設定する手順は docs/PARTNER_PRICING_SETUP_STEPS.md。**ロケーション数とプラン不一致時**：サブスク名から3/10を判定し、実際のロケーション数がプランを超える場合は locationPlanMismatch でホーム・料金プラン以外へアクセスをリダイレクト、画面上部に案内バナー、料金プラン画面で「Shopifyでプランを変更する」リンクを表示。10ロケーション超で idempotencyKey 付き Usage 報告。料金プランページ「このプランを選択する」は POST→confirmationUrl リダイレクト。設計: docs/PUBLIC_APP_PLAN_FEATURES_DESIGN.md セクション8） |
| **必須コンプライアンスWebhook（App Store審査）** | ✅ 完了（2026-02。Shopify App Store 審査で必須の **customers/data_request**・**customers/redact**・**shop/redact** を購読。shopify.app.toml / shopify.app.public.toml に `compliance_topics` と `uri = "/webhooks/compliance"` を追加。app/routes/webhooks.compliance.tsx を新規作成し、authenticate.webhook で HMAC 検証・不正時 401、各トピックで 200 返却・shop/redact 時は当該ショップの Session/InventoryChangeLog/OrderPendingLocation/RefundPendingLocation 削除・customers/redact 時は orders_to_redact に紐づく一時データ削除。**パートナー「一般的なエラーの自動チェック」通過済み**。参照: https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance） |
| 管理画面：棚卸・入出庫・仕入・発注・ロス・調整のソートカード | ✅ 完了（2026-02-28。各一覧のフィルター下にソート用カードを追加。棚卸：棚卸ID 昇順/降順（デフォルト降順）。入出庫：日付 昇順/降順（デフォルト降順）。仕入・発注・ロス・調整：各ID（#B0001/#P0001/#L0001/#A0001）昇順/降順（デフォルト降順）。「棚卸ID順に並び替え」ボタンは削除。実装: app.inventory-count.tsx, app.history.tsx, app.purchase.tsx, app.order.tsx, app.loss.tsx, app.adjustment.tsx） |
| 棚卸：棚卸ID番号重複防止（新規作成時） | ✅ 完了（2026-02-28。現行実装：create_inventory_count で getNextCountNumber（NEXT_KEY→バックアップ→list/main の max+1）で次の番号を取得し、appendNewCountToChunked で1件末尾に追加。追加後に NEXT_KEY を「付与した番号＋1」に更新。通常時は過去のID名称と重複しない。複数タブ・複数ユーザーが同時発行した場合のみ同一 countName の重複リスクあり。repair_count_names や countName 変更時は同一 countName で id が異なるものを検出して保存を拒否。docs/STOCKTAKE_COUNTNAME_AUDIT.md, METAFIELD_UPDATE_ISSUES.md。実装: app.inventory-count.tsx） |
| POS棚卸：Throttled エラー時のリトライ・メッセージ改善 | ✅ 完了（2026-02-28。writeInventoryCounts 内の graphql 呼び出しを runWithThrottleRetry でラップし、Throttled 時は最大2回・2秒遅延でリトライ。バッチ間は BATCH_WRITE_DELAY_MS（150ms）を挿入。保存失敗時に「Throttled」の場合は「サーバー負荷により一時制限されています。しばらく待ってから再度「確定」を押してください。」を表示（formatSaveError）。実装: stocktakeApi.js, InventoryCountList.jsx） |
| 棚卸：「商品グループをすべて完了にする」ボタン非表示 | ✅ 完了（2026-02-28。発行タブのモーダル内「商品グループをすべて完了にする」ボタンを条件付きで非表示に変更。実装: app.inventory-count.tsx） |
| POS棚卸アプリタイル一覧：作成日降順で表示 | ✅ 完了（2026-02-28。InventoryCountConditions.jsx で一覧を createdAt の降順でソート。管理画面は棚卸ID降順、アプリタイルは作成日降順で表示。実装: extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountConditions.jsx） |
| POS棚卸：単一商品グループで商品リストが読み込まない不具合 | ✅ 完了（2026-03-05。①Conditions：onTapCount・handleShowAllProductGroups で productGroupIds が無い場合は productGroupId から配列を生成。②InventoryCountList：loadProducts で locationId = c?.locationId ?? count?.locationId でフォールバックし、fetch・下書き・在庫取得で統一使用。③ProductGroupSelection：resolvedProductGroupIds（productGroupId フォールバック）を useMemo で算出しグループ名・一覧・数量読込で共通利用。単一タップ・複数→1グループ選択・まとめて表示の3経路で商品リスト読み込みを同一化。実装: InventoryCountConditions.jsx, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx） |

---

## 実装情報の追記（2026-03）

棚卸まわりの挙動検証とドキュメント整備に基づき、以下の実装・対策を要件書に反映した。

| 項目 | 内容 | 参照 |
|------|------|------|
| **POS棚卸：単一商品グループで商品リストが読み込まない不具合** | コンディション画面で棚卸IDタップ時、API/ストレージで productGroupIds が無く productGroupId のみの count の場合に商品リストに遷移できず「商品グループが見つかりません」となる事象を修正。①**Conditions**：onTapCount と handleShowAllProductGroups で productGroupIds が無い場合は productGroupId から `[c.productGroupId]` を生成。②**InventoryCountList**：loadProducts で `locationId = c?.locationId ?? count?.locationId` とし、fullCount に locationId が無い場合も親の count でフォールバック。fetch・下書きキー・在庫一括取得で locationId を統一使用。③**ProductGroupSelection**：resolvedProductGroupIds（productGroupId フォールバック付き）を useMemo で算出し、グループ名取得・グループ一覧・数量読込で共通利用。これにより単一タップ・複数グループから1グループ選択・まとめて表示の3経路で商品リスト読み込みが同一ロジックで動作。 | InventoryCountConditions.jsx, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx |
| **確定処理（差異あり/なし・3表示モード）** | 差異あり・差異なしのどちらも、商品グループごと表示・まとめて表示・単一商品グループのみのいずれでも問題なく処理される。buildUpdatedCountFromLocalState で groupItems を組み立て、buildCompletedGroupsPayload → reportStocktakeCompleteToApi。API は既存 groupItems に送信分をマージするため、1グループだけ送っても他グループは消えない。 | docs/STOCKTAKE_CONFIRM_VERIFICATION.md「確定処理：表示モード別・差異あり/なしの対応」 |
| **確定成功まで下書きが消えない** | clearAllInventoryCountDraftsForCount は4経路すべてで「API が ok を返した後」かつ「差異ありのときは在庫調整も成功した後」にのみ呼ばれる。失敗時は else/catch でエラートーストのみで clear は実行されない。 | 同上「確定ボタン押下後：成功するまで自動保存（下書き）が消えないか」 |
| **棚卸ID発行時の過去名称との重複** | getNextCountNumber で NEXT_KEY／バックアップ／list の max+1 を参照。appendNewCountToChunked で1件追加し、追加後に NEXT_KEY を更新。通常時は過去のID名称と重複しない。同時発行時のみ同一 countName の重複リスク。名前変更・修復時は同一 countName で id が異なるものを検出して保存拒否。 | docs/STOCKTAKE_COUNTNAME_AUDIT.md, docs/METAFIELD_UPDATE_ISSUES.md |
| **ステータスダウングレード防止** | mergeExistingNonBlank で、既存が completed または cancelled のときは payload の in_progress/draft で上書きせず既存の status・completedAt を維持。過去の「完了→未処理に戻る」事象の要因を残さない。 | app.inventory-count.tsx mergeExistingNonBlank, docs/METAFIELD_UPDATE_ISSUES.md |
| **空でのメタ上書き防止** | writeInventoryCountsChunked で payloads.length === 0 のとき、メインキー確認で例外（ネットワーク等）が発生しても「棚卸データの状態を確認できませんでした。空での上書きはブロックしました。」を throw し、空での上書きを行わない。 | app.inventory-count.tsx writeInventoryCountsChunked, docs/METAFIELD_UPDATE_ISSUES.md |
| **履歴表示のフォールバック** | loader で list が空かつ main がチャンク形式のとき、main チャンクから一覧を取得する fetchMainChunksViaLoader を実行し、ID発行直後や list 未更新時も履歴に表示される。 | app.inventory-count.tsx loader, docs/METAFIELD_UPDATE_ISSUES.md |
| **POS 読み込み速度** | 単一グループ・まとめて表示の商品リスト読み込みを、商品グループごと表示と同様の経路（readProductGroups のキャッシュ・fetchProductsByGroups のオプション統一）に揃えた。まとめて表示の完了/キャンセル済みグループは Promise.all で並列取得。 | InventoryCountList.jsx, docs/STOCKTAKE_POS_LOAD_SPEED.md |
| **管理画面 未完了グループ読み込み** | 履歴モーダルで未完了グループの商品リストを、3つの useFetcher とキューで並列取得（最大3グループ同時）。モーダルオープン時に未完了 groupId をキューに積み、各 fetcher のレスポンスで次をキューから取り出して submit。 | app.inventory-count.tsx（incompleteGroupProductsFetcher2/3, incompleteGroupQueueRef 等） |
| **メタフィールド復元UIの非表示** | 管理者用メタフィールド復元の入力枠・「表示」ボタン・修復セクションを SHOW_METAFIELD_RESTORE_UI = false で非表示。コードは残しており、将来の再有効化が可能。 | app.inventory-count.tsx |

---

## 実装まとめ（2026-02）

要件書で記載している機能・修正の実装を、役割別に整理した一覧です。詳細は上記「要件の再まとめ」表および「このチャットで決めた要件・実装と進捗」を参照してください。

### 実装の全体像

| 領域 | 内容 | 主な実装場所 |
|------|------|----------------|
| **管理画面（React Router）** | 入出庫・ロス・棚卸・仕入・発注・調整の履歴一覧・モーダル・CSV、在庫高・在庫変動履歴、設定・ホーム・料金プラン | `app/routes/app.*.tsx`（history, inventory-count, adjustment, purchase, order, inventory-info, settings, plan, _index 等） |
| **POS 拡張（Preact）** | 出庫・入庫・ロス・棚卸・調整・発注・仕入の各タイル。カメラスキャン・商品リスト・コンディション・確定処理・変動記録 | `extensions/stock-transfer-tile`, `stock-transfer-inbound`, `stock-transfer-loss`, `stock-transfer-stocktake`, `stock-transfer-adjustment`, `stock-transfer-order`, `stock-transfer-purchase` |
| **API・Webhook** | 変動記録API、在庫スナップショットCron、コンプライアンスWebhook、救済API | `app/routes/api.*.tsx`, `webhooks.*.tsx` |
| **設定・課金・公開** | アプリ表示件数（3項目）・CSV項目設定・予定外棚卸許可、プラン取得・サブスク・Usage、公開/自社デプロイ | `app.settings.tsx`, `app/utils/billing.ts`, `scripts/set-app-mode.js`, `deploy:public` / `deploy:inhouse` |

### 機能別サマリー

| 機能 | 状態 | 主なファイル・備考 |
|------|------|---------------------|
| **入出庫** | ✅ 完了 | 履歴・モーダル（配送単位・進捗・予定外ブロック）、出庫確定後コンディション遷移・下書き削除統一、到着予定日ボタン設定。ModalOutbound.jsx, app.history.tsx |
| **棚卸** | ✅ 完了 | ID発行・未完了グループ商品取得（キー正規化・GID正規化・読み込み中表示）、まとめて表示安定化・CSVグループ対応、完了/処理中不整合解消・削除済みグループ完了扱い。POS: readInventoryCountsFirstPage/Page・InventoryCountConditions 分割取得・一覧用listメタフィールド・インデックス参照で readInventoryCountById 軽量化。**2026-02-27** 在庫数＝実数で差分なし時の確定UX（確認モーダルで確定するで完了・トーストは「棚卸を完了しました」のみ・モーダル文言2行化。InventoryCountList.jsx）。**2026-02-27** ロケーションに在庫レベルがない時の確定失敗を解消（ensureInventoryActivatedAtLocation で在庫有効化してから inventorySetQuantities。stocktakeApi.js）。**2026-02-28** 在庫差異なし時もUI先完了・確定後遷移でステータス即時反映（差異なし2経路も即時 toast/onAfterConfirm/setSubmitting の後バックグラウンドwrite・直列化。確定後は全完了→コンディション/未完了あり→商品グループリストへ遷移。InventoryCountList.jsx, StocktakeScreen.jsx）。**2026-02-28** アプリタイルリスト・確定処理高速化・完了表示・merge安全化（handleAfterConfirm(null)時は何もしない・refresh失敗時setCounts([])しない・全4経路でUI先完了→バックグラウンドwrite・下書きは確定成功時のみ削除・pendingBackgroundWriteByCountIdで直列化・fixCountsStatusOnly/readでcompletedは上書きしない・mergeでIDをString比較・allCountsをArrayガード。StocktakeScreen.jsx, InventoryCountConditions.jsx, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx, stocktakeApi.js）。**2026-02-28** 在庫有効化エラー時「在庫有効化に失敗しました」に統一・有効化成功率向上（追跡ON失敗時も activate 試行・リトライ4回・遅延延長・アイテム間150ms・リトライ時は数量なし activate・already has を既に有効として成功・失敗時は除外せず throw。stocktakeApi.js）。**2026-02-26** 一覧・商品グループ・管理画面履歴の「N件 N/N」をバックグラウンド取得（POS棚卸一覧は readInventoryCountById 行ごと・取得中は「…」、POS商品グループ一覧は表示時に loadProductGroupQuantities 自動実行、管理画面履歴一覧は listRowDetailFetcher で get_count_full をキューで1件ずつ・listCountDetails にマージ・行クリック時は取得済みをモーダルに渡す）。**2026-02-26** まとめて表示の fetchProductsByGroups 戻り値を配列に正規化し D.map is not a function を解消（InventoryCountList loadGroupProducts）。**2026-02-26** まとめて表示の null is not an object (evaluating '_n.map') を解消（loadProducts 内の全経路で fetchProductsByGroups 戻り値を配列正規化）。**2026-02-26** まとめて表示の null.map 追加対策（キャンセル済みで商品0件のとき completedItems が null で .map が落ちる不具合を (completedItems || []).map で防止。stocktakeApi の fetchProductsByGroups で rawGroups を配列に正規化して groups で .filter が落ちないようにする。InventoryCountList.jsx, stocktakeApi.js）。**2026-02-26** 在庫＝実数で差分なしでも確定で完了（まとめて表示で groupItems に全グループ保存・トースト「在庫数に変更はありませんが、このまま確定して完了できます」・確定後「棚卸を完了しました」のみに統一）。**2026-02-26** 商品リスト250件以上で「さらに読み込み」が出ない対策（hasMore 初回 effectiveFirst 以上で true）。**2026-02-26** 商品リスト読み込み中の「商品がありません」チラつき防止（loadCompletedRef）。**2026-02-26** 棚卸ID採番の安定化・誤採番の自動修正（createdAt+id ソート・管理画面も同順で採番・countName 常時再計算で既存の誤りも修正）。**2026-02-26** 商品グループの表示を skus（CSV登録順）に統一（resolveSkusToInventoryItemIds の戻り順・管理画面/POSの表示ソート）・管理画面で並び順説明追加・プレースホルダー「例: 雑貨グループ」。**2026-02-26** CSVアップロード後の表示リストのカード枠・間隔を商品検索と統一（スクロール枠 padding 6px・カード間隔・listIndex・borderBottom 削除）。**2026-02-26** 商品グループ編集で getVariantsByInventoryItemIds/getVariantsBySkus を nodes(ids) 250件チャンクに分割（SKU件数が多いと商品リストが読み込めない不具合を修正。NODES_IDS_MAX=250）。**2026-02-26** 商品検索・CSVから作成をマストとするため fetchProductsByGroups で inventoryItemIdsByGroup が無い場合に group.inventoryItemIds をフォールバック使用（CSV由来・コレクションなしでも商品リスト・在庫数読込が動作）。**2026-02-26** 管理画面：棚卸ID発行を「グループを追加」と同じUI（白カード内見出し・青ボタン）。**2026-02-26** POS：商品グループ一覧でステータス（処理済み/キャンセル/未処理）を count から即時表示、在庫数は読込ボタンで取得（getCancelledGroupIdSet を export）。**2026-02-25** 商品リスト「さらに読み込む」をコレクション経路でも pageInfo/after で250件超取得可能に・下書き復元時 hasMoreProducts 再設定・まとめて表示読込の c→count 修正・商品グループ一覧の在庫数読込をグループ順次・15件バッチ化。**2026-02-25** 追加読み込みのタイムアウトを初回40秒・追加60秒に延長・読み込みボタン押下直後に「読込中...」即時表示。**2026-02-25** 管理画面: loader で list 優先・チャンク並列取得・リトライ、action は create_inventory_count 時のみ棚卸フル取得、モーダル list-only 時「商品リストを読込中...」、CSVアップロードしたグループ編集で getVariantsBySkus により商品リスト表示。**2026-02-25** 管理画面キャンセル対応でPOSアプリタイルに影響なし（cancelledGroupIds を完了判定に含める・status=cancelled は上書きしない・toMinimalCountForList に cancelledGroupIds/productGroupNames・InventoryCountList の cancelledGroupIdSet/allDone/newStatus）。**2026-02-25** 管理画面モーダル：編集ボタン押下後の状態維持（リセットはモーダル閉じ時のみ）・再オープン時に古い fetcher.data を無視（lastSubmittedForModalRef）・同一ショップ複数ブラウザ時の負荷軽減（get_incomplete_group_products のサーバー側キャッシュ・TTL2分・更新時無効化）。**2026-02-25** POS棚卸：まとめて表示・グループごと表示で完了/キャンセル済みグループは groupItems を優先し未完了のみ下書き。**2026-02-28** 棚卸IDが空白で上書きされないよう write 前に ensureCountNamesBeforeWrite（stocktakeApi.js）・Conditions のバックグラウンドマージで full.countName 反映（InventoryCountConditions.jsx）。**2026-02-28** 管理画面で「棚卸IDを修復」機能（発行タブにボタン・action repair_count_names・ensureCountNamesOnCounts。docs/STOCKTAKE_COUNTNAME_AUDIT.md）。**2026-02-28** 管理画面ソートカード（棚卸・入出庫・仕入・発注・ロス・調整のフィルター下・昇順/降順・デフォルト降順）・棚卸ID重複防止（create_inventory_count で保存直前 readInventoryCountsChunked→ensureCountNamesOnCounts）・POS Throttled リトライ・バッチ間遅延・保存失敗メッセージ改善・「商品グループをすべて完了にする」非表示・アプリタイル一覧は createdAt 降順。**2026-02-28 確定まわり追補**：単一グループでステータス「完了」になるよう resolvedAllIds/groupIdsForCheck・adjustInventoryToActual に Throttled リトライ・確定後メタ read/write に runWithBackgroundWriteRetry（最大3回）・writeInventoryCounts で既存不足分を merged に補完・単一グループ下書きは count 単位キー（LEGACY フォールバック）・fromStorage ?? count と read リトライ。検証: docs/STOCKTAKE_CONFIRM_VERIFICATION.md, STOCKTAKE_DRAFT_LOSS_CAUSES.md。app.inventory-count.tsx, extensions/stock-transfer-stocktake。docs: STOCKTAKE_APP_TILE_LOAD_PERFORMANCE_ANALYSIS.md, STOCKTAKE_UX_TAP_AND_LOAD_BUTTONS.md, STOCKTAKE_COUNTNAME_AUDIT.md, ADMIN_INVENTORY_COUNT_MULTI_BROWSER_LOAD.md, ADMIN_STOCKTAKE_MODAL_LOAD_AND_CONFIRM_CANCEL.md, STOCKTAKE_5SEC_SPEC_ESTIMATE.md, STOCKTAKE_DRAFT_AND_READONLY_QA.md |
| **棚卸デバッグ** | ✅ 対応済 | get_incomplete_group_products の GraphQL errors ログ出力、action catch で graphQLErrors 出力。手順: docs/STOCKTAKE_DEBUG_PRODUCT_LIST_LOADING.md |
| **ロス・発注・仕入・調整** | ✅ 完了 | 各履歴・商品リスト・CSV項目設定。調整は簡易棚卸（activity=adjustment）。商品リストの初回表示件数は productList.initialLimit に統一。**2026-02-26** スキャン処理を棚卸・入庫と同様に統一（即リスト反映＋トースト、在庫はバックグラウンド）。既存行の数量追加・検索追加・+-変更時は在庫取得しない（linesRef で新規行のみ fetchVariantAvailable）。**2026-02-25** 履歴詳細の商品リストで設定の初回表示件数と「さらに読み込む」を追加（*HistoryList.jsx）。各 extensions の *ProductList.jsx, *HistoryList.jsx, app.settings.tsx |
| **アプリ表示件数** | ✅ 完了 | 設定で「履歴一覧リスト・商品リスト・検索リスト」の3項目。全タイルで反映。デフォルト: 100 / 250 / 50。docs/APP_DISPLAY_COUNT_SETTINGS_BY_TILE.md |
| **アプリタイル一覧のロケーション・並び順・タップ後詳細の統一** | ✅ 完了（2026-02-25） | 棚卸・仕入・発注・ロス・調整の5タイルで、ロケーションはログイン中のみ表示（GID/数値正規化・棚卸は0件フォールバック削除）、並び順は日付降順、一覧は軽く・詳細はタップ後にrefから表示（入庫・出庫と同様の操作感）。実装: 各 extensions の *HistoryList.jsx, InventoryCountConditions.jsx。docs/APP_TILE_LIST_LOAD_AND_LOCATION_FIX.md |
| **メタフィールド分割取得** | ✅ 完了 | 発注・仕入・ロス・調整・棚卸の履歴で first/after によるページネーション取得。各履歴 loader・API |
| **在庫高・変動履歴** | ✅ 完了 | スナップショット共通化・Cron・トークンリフレッシュ、変動はDB・OrderPendingLocation/RefundPendingLocation・売上/返品/キャンセル戻り/調整反映・二重防止・救済API。**2026-02-28** 在庫情報画面：useMemo is not defined 対策（React.useMemo に変更）・loader エラー時フォールバック返却・loaderData.error 時は簡易エラーメッセージ表示。app.inventory-info.tsx, api.log-inventory-change, webhooks.*, app/utils/inventory-snapshot.ts |
| **設定画面** | ✅ 完了 | 破棄・保存を下部固定フッター、左にステータス表示。表示件数説明は「最大・推奨」のみ。app.settings.tsx |
| **ホーム・料金** | ✅ 完了 | スマホでプラン・ロケーション数を最上部表示、POS設定/チャネルリンク。4プラン・ロケーション不一致時リダイレクト・案内。Pro $120(10loc)/$12(従量)。app._index.tsx, app.plan.tsx, app/utils/billing.ts |
| **審査対応** | ✅ 完了 | customers/data_request, customers/redact, shop/redact 購読・webhooks.compliance。パートナー自動チェック通過済み。app/routes/webhooks.compliance.tsx |

### 主要ファイル一覧（参照用）

- **管理画面**: `app/routes/app.settings.tsx`, `app.inventory-count.tsx`, `app.history.tsx`, `app.adjustment.tsx`, `app.purchase.tsx`, `app.order.tsx`, `app.inventory-info.tsx`, `app.plan.tsx`, `app._index.tsx`
- **POS 拡張**: `extensions/stock-transfer-tile/src/ModalOutbound.jsx`, `extensions/stock-transfer-stocktake`（stocktakeApi.js, InventoryCountList.jsx）, 各タイルの *ProductList.jsx
- **API・Webhook**: `app/routes/api.log-inventory-change.tsx`, `api.inventory-snapshot-daily.tsx`, `api.reclassify-change-history.tsx`, `webhooks.inventory_levels.update.tsx`, `webhooks.orders.updated.tsx`, `webhooks.refunds.create.tsx`, `webhooks.compliance.tsx`
- **共通・ユーティリティ**: `app/utils/inventory-snapshot.ts`, `app/utils/inventory-change-log.ts`, `app/utils/billing.ts`, `app/utils/admin-webhook-retry.ts`, `extensions/common/logInventoryChange.js`, `extensions/common/appUrl.js`

---

### 本番リリース時の2つの課題と対策（在庫変動履歴・情報取得）

本番デプロイで次の2つを満たすための要件をまとめ直したものです。

| 課題 | 望ましい状態 | 対策 | 備考 |
|------|--------------|------|------|
| **① 在庫変動履歴がデプロイ当日に消える** | デプロイ後も履歴一覧が残り、当日の履歴が消えない | **永続DB（PostgreSQL）を1つ用意する** | 下記 A / B の**どちらか一方**でよい |
| **② 管理画面を開かないと情報が取得できない** | POS・Webhook から不備なく API が動く | **インストール後（または初回利用前）に、1回は「管理画面でアプリを開く」**ことを利用手順で案内する | DBの有無とは別。OAuth でオフライントークンが保存されるタイミングのため |

**永続DBについて（①の対策）**

- 本番では Render のディスクがエフェメラルなため、SQLite（`dev.sqlite`）はデプロイのたびに消えます。在庫変動履歴とセッションを残すには **PostgreSQL などの永続DBが必須**です。
- 次の **A と B のどちらか一方** を用意すれば十分です（両方用意する必要はありません）。接続URLを環境変数 **`DATABASE_URL`** に設定し、Prisma 本番用設定・マイグレーションを行います。

| 選択肢 | 内容 |
|--------|------|
| **A. Render PostgreSQL** | Render の「Add-ons」で PostgreSQL を追加し、発行される `DATABASE_URL` を環境変数に設定する。 |
| **B. Supabase（PostgreSQL）** | Supabase で DB を作成し、接続URLを `DATABASE_URL` で渡す。（.cursorrules の本番環境予定に沿う場合） |

**情報取得について（②の対策）**

- POS や Webhook から `api/log-inventory-change` 等を呼ぶときは **オフラインアクセストークン** を使います。このトークンは **「管理画面でアプリを開いたとき」に OAuth が完了し、初めて Session テーブルに保存**されます。
- そのため、**「インストール後（または初回利用前）に、必ず1回は Shopify 管理画面でアプリを開く」** ことを利用手順・オンボーディングに明記する運用が必須です。多くの Shopify アプリが同じ前提です。1回開いた後は、管理画面を開かなくとも不備なく情報を取得できます。
- **在庫高の日次スナップショット**（Cron で `/api/inventory-snapshot-daily` を呼ぶ運用）では、**オフラインアクセストークンが期限切れの場合に Cron 実行時にリフレッシュトークンで自動更新**する処理を入れているため、**Cron が毎日動いていれば管理画面の開き直しは不要**です。リフレッシュトークンが90日使われないと失効する場合のみ「管理画面でアプリを1回開く」案内が必要です。詳細は `docs/INVENTORY_INFO_SNAPSHOT_AND_HISTORY_DATES.md`。
- 詳細・Prisma 設定例・手順は **RELEASE_REQUIREMENTS_PUBLIC_APP.md の「5. 本番で必須の2つの対策」** を参照してください。

---

**任意で残っているもの**: 履歴タブのCSV案内文言の見直し。

### 在庫情報の改善（2026-02-10 対応）

在庫情報で発生していた問題と対応内容です。

| 区分 | 問題 | 対応内容 |
|------|------|----------|
| **①在庫高** | 日付が変わるタイミングで自動保存されていない。管理画面を開いていなくても確実に保存したい。 | **Cron 必須**：`/api/inventory-snapshot-daily` を Render の Cron Job で毎日（例: 23:59）呼ぶ設定が必須。手順は `docs/CRON_JOB_SETUP_GUIDE.md` 参照。**フォールバック**：管理画面「在庫高」タブを開いたときに、前日分のスナップショットが無ければその場で1回だけ保存する `ensureYesterdaySnapshot` を追加（Cron が動いていない日も補完）。 |
| **①在庫高** | 管理画面を閉じたあと Cron 実行で「Invalid API key or access token」になる。 | **原因**：有効期限付きオフライントークン（`expiringOfflineAccessTokens: true`）で、アクセストークンが約1時間で期限切れになる。管理画面を閉じていると更新されず、Cron が期限切れトークンで API を呼ぶためエラーになる。**対応**：`/api/inventory-snapshot-daily` 実行時に、期限切れ（またはまもなく期限切れ）ならリフレッシュトークンで自動更新してから在庫取得・保存する処理を追加。Cron が毎日動いていれば**開き直し不要**で日次スナップショットが継続する。リフレッシュトークンが90日使われないと失効するため、その場合のみ「管理画面でアプリを1回開く」案内。詳細は `docs/INVENTORY_INFO_SNAPSHOT_AND_HISTORY_DATES.md`。 |
| **①在庫高** | 日付選択の枠がスマホで領域をはみ出している。 | 日付入力の親要素に `width: 100%`, `minWidth: 0`, `overflow: hidden` を指定し、領域内に収まるよう修正（`app.inventory-info.tsx`）。**2026-02-12 追記**：実機のアプリブラウザで日付枠が切れる・本日集計ボタンが改行される事象に対し、フィルターカード・日付+ボタン行・左カラムに `minWidth: 0` / `overflow: hidden` / `flexWrap: nowrap` を付与し、同一行ではみ出さないように再修正。詳細は「直近の主な更新」の当該項目参照。 |
| **②変動履歴** | POS からの変動がロスしかアクティビティが振り分けられず、他が全て「管理」になる。参照IDも空。 | **原因**：①インストール後しばらく管理画面を開いていないとオフラインセッションが無く、POS から `api/log-inventory-change` が 401 で失敗する。②その場合、後から `inventory_levels/update` Webhook だけが記録され「管理」・参照IDなしになる。**対策**：利用手順で「初回は必ず1回管理画面でアプリを開く」を案内（上記「本番リリース時の2つの課題」と同一）。各 POS 確定処理では既に `api/log-inventory-change` と `sourceId` を渡す実装済み。詳細は `docs/INVENTORY_CHANGE_ACTIVITY_WHY_MANAGEMENT.md`・`docs/INVENTORY_HISTORY_ADMIN_AND_DELTA_CAUSE.md`。 |
| **②変動履歴** | 履歴の項目を、商品名・オプションを含め他商品リスト・CSV と同等にしたい。「変動量」→「変動数」に変更したい。 | **一覧・CSV**：表示項目を「発生日時・商品名・SKU・オプション・ロケーション・アクティビティ・**変動数**・**変動後在庫数**・参照ID・備考」に変更（2026-02-13 に変動後数量→変動後在庫数に文言変更）。商品名・オプションはバリアントを GraphQL で一括取得して付与。CSV はオプションを「オプション1」「オプション2」「オプション3」列で出力。 |
| **②変動履歴** | 一覧・CSVの「ロケーション」列に ID や「出庫元」等のラベルではなく、実ロケーション名を表示したい。 | **api/log-inventory-change**：POS から送信される `locationName` が未設定または「出庫元」等のラベルのとき、GraphQL（`location(id).name`）で実ロケーション名を取得し、保存時に `resolvedLocationName` として DB に記録。管理画面の在庫変動履歴一覧・CSV の「ロケーション」列で正しい名前が表示される。実装: `resolveLocationName`（api.log-inventory-change.tsx）。 |
| **②変動履歴（2026-02-19）** | 入庫なのに備考「変動数は直前ログが存在しなかったため記録されていません」が残る／特定店舗の入庫がすべて「管理」になる。 | **要因・恒久対策・救済**：①**備考**：Webhook が先に delta=null で保存した行を API が上書きする際、**note を null にクリア**するよう修正（api/log-inventory-change）。②**「管理」のまま**：admin_webhook 検索の **recentFrom を「現在から最大15分前」まで遡る**よう拡張（API が数分遅れても既存行を拾って入庫等に上書き）。③**既存データ救済**：`POST /api/reclassify-change-history` で「管理」→入庫等の一括振り直し・備考クリアが可能。要因・手順は `docs/INVENTORY_HISTORY_ISSUES_20260219.md`。 |

**メタフィールドから Render DB への方向性変更について**  
在庫変動履歴は当初メタフィールドで検討していたが、データ量・検索要件のため **Prisma（Render の PostgreSQL 等）の `InventoryChangeLog`** で実装済み。在庫高の日次スナップショットは引き続き **Metafield** に保存（Cron またはフォールバックで保存）。処理の分岐は「スナップショット＝Metafield 読み書き」「変動履歴＝DB 読み書き」で整理されている。

### このチャットで決めた要件・実装と進捗（2026-02-10 以降）

| 区分 | 内容 | 状態 |
|------|------|------|
| **棚卸・管理画面（2026-02-28）** | ①**管理画面ソートカード**：棚卸・入出庫・仕入・発注・ロス・調整の各一覧でフィルター下にソートカードを追加（棚卸は棚卸ID、入出庫は日付、他は各IDの昇順/降順、デフォルトは降順）。「棚卸ID順に並び替え」ボタンは削除。②**棚卸ID番号重複防止**：create_inventory_count で保存直前に readInventoryCountsChunked で最新一覧を取得し、ensureCountNamesOnCounts で付与（同時発行での重複を防止。docs/STOCKTAKE_COUNTNAME_AUDIT.md に「番号重複の防止」追記）。③**POS棚卸 Throttled 対策**：runWithThrottleRetry（最大2回・2秒遅延）・バッチ間150ms遅延・保存失敗時メッセージ改善（formatSaveError）。④「商品グループをすべて完了にする」ボタン非表示。⑤POS棚卸アプリタイル一覧は createdAt 降順で表示。実装: app.inventory-count.tsx, app.history.tsx, app.purchase.tsx, app.order.tsx, app.loss.tsx, app.adjustment.tsx, stocktakeApi.js, InventoryCountList.jsx, InventoryCountConditions.jsx。 | ✅ 完了 |
| **在庫高** | スナップショット取得・集計・保存のロジックを共通モジュール化（`app/utils/inventory-snapshot.ts`）。在庫高タブ・Cron API・前日フォールバックの3箇所で共有。 | ✅ 完了 |
| **在庫高** | Metafield 肥大化への注意を `docs/INVENTORY_INFO_SNAPSHOT_AND_HISTORY_DATES.md` に追記（長期運用時の保持日数・別ストレージ検討）。 | ✅ 完了 |
| **在庫高** | Cron 実行時にオフラインアクセストークンが期限切れの場合、リフレッシュトークンで自動更新してからスナップショット保存する処理を追加（`api.inventory-snapshot-daily.tsx`）。管理画面を閉じていても、Cron が毎日動いていれば開き直し不要で日次保存が継続する。 | ✅ 完了 |
| **変動履歴** | 変動の日付をショップタイムゾーンに統一。Webhook（orders/refunds）・仕入の `logInventoryChange` で `date` を渡すように変更。`inventory-change-log.ts` は `data.date` があればそれを使用。 | ✅ 完了 |
| **変動履歴** | `api/log-inventory-change` をバッチ対応（`body.entries` で複数件受付）。POS 共通 `logInventoryChange.js` は1回の POST で複数件送信。 | ✅ 完了 |
| **変動履歴** | 入庫・出庫・棚卸・仕入を**ロスと全く同じ処理**に統一。Webhook では adjustment_group の有無にかかわらず種別を判定せず常に `admin_webhook` で保存し、種別はすべて API で上書き（`webhooks.inventory_levels.update.tsx` の adjustment 判定を廃止）。 | ✅ 完了 |
| **変動履歴** | 履歴一覧のオプション表示を「オプション1」「オプション2」「オプション3」の3列に分割（`app.inventory-info.tsx`）。CSV はもともと3列のため変更なし。 | ✅ 完了 |
| **ドキュメント** | `docs/INVENTORY_CHANGE_ACTIVITY_WHY_MANAGEMENT.md` に実装の所在・「ロスしか記録されていないときの確認」チェックリストを追記。ロスと他を「同じ処理」に統一した旨を反映。 | ✅ 完了 |
| **変動履歴** | 二重記録防止の改善：`idempotencyKey`生成時にタイムスタンプを秒単位に丸めて使用するように修正（`webhooks.orders.updated.tsx`、`webhooks.refunds.create.tsx`、`api.log-inventory-change.tsx`、`inventory-change-log.ts`）。ミリ秒の違いで重複チェックが失敗するのを防止。 | ✅ 完了 |
| **変動履歴** | `inventory_levels/update` WebhookでGID形式と数値ID形式の両方を候補として検索するように修正（`webhooks.inventory_levels.update.tsx`）。`orders/updated`や`refunds/create`ではGID形式で保存、`inventory_levels/update`では数値IDで保存しているため、重複チェック時に両方の形式を検索することで、同じ在庫変動に対して`order_sales`と`admin_webhook`が別々に記録されることを防止。 | ✅ 完了 |
| **変動履歴** | `api.log-inventory-change.tsx`の`recentAdminLog`検索時にも、GID形式と数値ID形式の両方を候補として検索するように修正。入庫・出庫・仕入・ロス・棚卸などのアクティビティでも、`inventory_levels/update` Webhookが先に`admin_webhook`として記録された場合に正しく上書きできるように改善。 | ✅ 完了 |
| **在庫高** | スマホでの日付入力と「本日集計」ボタンの重なりを解消。日付入力とボタンの親要素の`flexDirection`を`column`に変更して縦並びに（`app.inventory-info.tsx`）。 | ✅ 完了 |
| **在庫高** | 「本日集計」ボタンの下に注釈を追加：「本日集計表示はSKU数ロケーション数により時間を要する可能性があります。」（`app.inventory-info.tsx`）。 | ✅ 完了 |
| **在庫高** | 「2026/02/10以降の履歴を確認できます」の末尾に「。」を追加（`app.inventory-info.tsx`）。 | ✅ 完了 |
| **変動履歴** | フィルターが明示的に適用されるまで一覧内容を表示しないように改善。初回表示時のパフォーマンス向上（`app.inventory-info.tsx`）。 | ✅ 完了 |
| **変動履歴** | エラーハンドリングを改善し、エラーメッセージとスタックトレースを詳細にログ出力するように修正（`app.inventory-info.tsx`）。 | ✅ 完了 |
| **変動履歴** | **オンラインストア売上**：受注直後は FulfillmentOrder.assignedLocation が null になる仕様のため、`orders/updated` でロケーションが取れず「管理」のままになる問題に対応。`OrderPendingLocation` テーブルを追加し、ロケーションが取れない場合は line_items を一時保存。`inventory_levels/update` で同一商品・時刻が近い保留注文と突き合わせて `order_sales` で保存。Prisma に `OrderPendingLocation` モデル、マイグレーション `20260211000000_add_order_pending_location` を追加。 | ✅ 完了 |
| **変動履歴** | **売上判定の救済**：`inventory_levels/update` が先に届いて admin_webhook で保存された場合、後から届いた `orders/updated` で直近の admin_webhook を検索し `order_sales` に上書きする救済処理を追加（ロケーションなし時）。連続取引・Webhook 到達順で判定漏れするケースを補完。 | ✅ 完了 |
| **変動履歴** | **FLOW 等の別イベント計測**：仕入の直後に FLOW で在庫を 0 に戻すなど、既存ログの `quantityAfter` と今回の `available` が異なる場合は「別イベント」とみなし、新規で「管理」行を作成するように変更（`inventory_levels/update`）。同一イベントの追報のときのみ既存行の quantityAfter を更新。 | ✅ 完了 |
| **変動履歴** | **POS 売上/返品の二重登録防止**：`api/log-inventory-change` の admin_webhook 検索で `recentTo` を「リクエスト ts+5分」と「現在+2分」の遅い方に拡大。既存の order_sales/refund が同一 item・location・時間にいる場合は新規作成せずその行の quantityAfter 等を更新するように変更。orders/updated が先に admin_webhook を order_sales に更新したあとに API が届いても二重にならない。 | ✅ 完了 |
| **変動履歴** | **返品の同様反映**：`refunds/create` の admin_webhook 検索の `searchTo` を「返品作成+5分」と「現在+2分」の遅い方に拡大。inventory_levels/update が先に届いた場合でも後から届く refunds/create で admin_webhook を refund に更新しやすくする。 | ✅ 完了 |
| **変動履歴** | **売上の変動数にオーダー数量を反映**：オーダー情報（`line_items[].quantity` / OrderPendingLocation の quantity）を変動数（delta）に使用。`inventory_levels/update` で OrderPendingLocation とマッチした場合は `delta = -pendingOrder.quantity` で保存。`orders/updated` で admin_webhook を order_sales に更新する際は `delta = -(lineItem.quantity)` で統一。オンライン・POS ともに履歴の「変動数」列に売上点数が表示される。 | ✅ 完了 |
| **変動履歴** | **売上・返品：受注時優先・到着順非依存・POS救済（2026-02-12）**：①受注時（fulfillments=0）で常に OrderPendingLocation を登録し、後から届く inventory_levels/update とマッチして order_sales＋変動数で記録。②配送完了時（fulfillments あり）は、既にこの注文の order_sales が1件でもあれば救済をスキップ（オンラインは受注時で反映済みのため）。③fulfillments ありで admin_webhook がまだ無い場合（POS で orders/updated が先に届く等）は OrderPendingLocation に登録し、後から inventory_levels/update でマッチ。④admin_webhook を order_sales に更新した際は該当 OrderPendingLocation を削除して二重記録防止。⑤販売可能数と手持ち在庫数は分けない方針で運用。詳細・届く情報の差・検証チェックリストは `docs/SALES_REFUND_ACTIVITY_AND_WEBHOOK_API_FLOW.md`・`docs/SALES_REFUND_VERIFICATION_CHECKLIST.md` 参照。 | ✅ 完了 |
| **変動履歴** | **アクティビティ「管理」残り対策（2026-02-12）**：履歴とRenderログから、18:29（複数明細の5本目だけ救済漏れ）・19:30（同一商品の連続売上2件目が「別イベント」で管理になる）の要因を分析。`inventory_levels/update` で admin_webhook を保存する**直前に** OrderPendingLocation を再検索し、その時点で登録されていれば order_sales で保存するように変更。レースや連続売上で「管理」が残るケースを軽減。要因分析は `docs/INVENTORY_ACTIVITY_MANAGEMENT_CAUSE_20260212.md`。実装: `webhooks.inventory_levels.update.tsx`。 | ✅ 完了 |
| **在庫高** | **日付枠・本日集計ボタンのスマホレイアウト（2026-02-12）**：実機のアプリブラウザで日付入力が切れる・本日集計が改行される事象に対応。フィルター白カード・「日付＋本日集計」行・左カラムに `minWidth: 0` / `overflow: hidden` / `flexWrap: nowrap` / `maxWidth: 100%` を付与し、日付とボタンを同一行で表示しはみ出さないように修正。実装: `app.inventory-info.tsx`。 | ✅ 完了 |
| **変動履歴** | **既存 admin_webhook を order_sales に更新して二重「管理」防止（2026-02-12）**：OrderPendingLocation にマッチした場合、新規行を作る前に「同一 item/location で quantityAfter = available + 売上数量 の admin_webhook が時間窓内にないか」を検索。見つかったらその既存行を order_sales に更新し新規行は作らず return（20:11/20:14 型の同一商品で「管理」が2行並ぶ事象を防ぐ）。実装: `webhooks.inventory_levels.update.tsx`。 | ✅ 完了 |
| **変動履歴** | **注文編集時の救済で時間窓を updated_at 基準に変更（2026-02-12）**：fulfillments なし（注文編集等）時の admin_webhook→order_sales 救済の時間窓が注文作成日時（created_at）基準だったため、昔に作成された注文を編集した場合に編集直後の admin_webhook が窓に入らず救済されない問題を修正。救済の searchFrom/searchTo を**注文更新日時（updated_at）**基準に変更。実装: `webhooks.orders.updated.tsx`。 | ✅ 完了 |
| **変動履歴/在庫高** | **変動一覧リスト下の注釈文言（2026-02-12）**：「管理画面からの在庫数量変更：対象SKUとロケーションの変動が初回の場合は変動数が「-」表記になります。」に変更（改行＋「変動数が」を追記）。実装: `app.inventory-info.tsx`。 | ✅ 完了 |
| **在庫高** | **本日集計で本日選択時に全ロケーション表示するよう修正（2026-02-12）**：本日を選択したときにロケーションが1つしか表示されない不具合を修正。原因は `todaySnapshot = savedSnapshots.snapshots.find(...)` で先頭1件だけを使い `currentInventory = [todaySnapshot]` としていたため。本日分も `savedSnapshots.snapshots.filter((s) => s.date === todayInShopTimezone)` で全件取得するように変更。要因・検証は `docs/INVENTORY_INFO_TODAY_SNAPSHOT_ONE_LOCATION.md`。実装: `app.inventory-info.tsx`。 | ✅ 完了 |
| **在庫高 Cron（2026-02-13）** | ①**認証**：Cron が 401 Unauthorized になる要因として、**Web サービス（stock-transfer-pos）の Environment に `INVENTORY_SNAPSHOT_API_KEY` が必須**。Cron Job 側と同一値を設定すること。②**最終確定**：既にその日付のスナップショットがあってもスキップせず**上書き**するよう変更（Cron を最終確定として扱う）。③**日付**：ショップ時間で 23 時台に実行されたときは「今日」の日付で保存、それ以外は「昨日」の日付。④**並列処理**：複数ショップを同時処理（デフォルト 3 店ずつ）。環境変数 `SNAPSHOT_CONCURRENCY`（1〜10）で変更可能。実装: `api.inventory-snapshot-daily.tsx`。ドキュメント: `docs/CRON_JOB_SETUP_GUIDE.md` に SNAPSHOT_CONCURRENCY の説明を追加。 | ✅ 完了 |
| **在庫変動履歴（2026-02-13）** | ①**ページネーション**：表示を 5000 件/ページにし、入出庫履歴と同様の UI（表示範囲・総件数・前へ/次へ）。URL パラメータ `changeHistoryPage`。フィルター適用時は 1 ページ目へリセット。②**CSV 出力**：検索結果**全件**をダウンロード（最大 50,000 件。超過時はエラーで「期間や条件を絞ってください」と案内）。アクション `exportChangeHistoryCsv`、ボタン表記は「CSV出力」のまま。③**注釈**：変動一覧下に「管理画面からの在庫数量変更：対象SKUとロケーションの変動が初回の場合は変動数が「-」表記になります。」＋「CSVダウンロード制限：一括処理最大50,000件となっています。超過する場合は検索条件にて件数のご調整をお願いします。」を表示。④**ACTIVITY_LABELS** を定数化（一覧・CSV・フィルターで共通利用）。⑤**変動後在庫数**：テーブル・CSV の「変動後数量」→「変動後在庫数」に文言変更。⑥**getActivityDisplayLabel**：大文字小文字・空白に強く order_sales→売上 等を確実に表示。実装: `app.inventory-info.tsx`。 | ✅ 完了 |
| **変動履歴** | **変動数「-」対策・アクティビティ反映の強固化（2026-02-13）**：①**delta 算出**：直前ログの quantityAfter が null の場合、同一 item/location で quantityAfter が null でない直近1件を遡って取得し delta を計算（Webhook で変動数「-」を減らす）。②**既知アクティビティ行の delta 補完**：既知アクティビティの既存ログの quantityAfter が null のとき同一イベントとして quantityAfter を更新する処理で、その行の delta が null なら「前の確定数量」から delta を算出して一緒に更新（POS 由来で API が後から来ない場合も変動数を補完）。③**直近が admin_webhook のみのとき**：同一 item/location で 2 分前〜1 分後に admin_webhook が 1 件あり quantityAfter が今回の available と一致または null なら、その行を更新して新規「管理」を作らない（同一変動の 2 本目で二重防止）。④**knownActivities に purchase_cancel 追加**。⑤**注文キャンセル時の在庫戻り**：orders/updated で cancelled_at のときスキップせず、在庫戻りを activity=order_cancel で記録。既存の admin_webhook を時間窓内で検索し、あればその行を order_cancel に更新して二重防止。⑥**api/log-inventory-change**：入庫・出庫・ロス・棚卸・仕入・仕入キャンセルで、同一 item/location/activity の既存行が時間窓内にあれば新規 create せずその行を更新（POS 重複送信で二重にならない）。⑦**order_cancel** のラベル・フィルター・型を一覧に追加（履歴UIでは order_cancel→「返品」、purchase_cancel→「仕入」に表示統一）。型は `InventoryChangeLogData` に order_cancel を追加。実装: `webhooks.inventory_levels.update.tsx`、`webhooks.orders.updated.tsx`、`api.log-inventory-change.tsx`、`app.inventory-info.tsx`、`inventory-change-log.ts`。ドキュメント: `docs/INVENTORY_ACTIVITY_REFLECTION_GUARANTEE.md`（公開アプリ向け保証設計）、`docs/INVENTORY_POS_DELTA_AND_ACTIVITY_WEBHOOK_ANALYSIS.md`（変動数「-」とアクティビティ Webhook の要因分析）、`docs/INVENTORY_ACTIVITY_MANAGEMENT_CAUSE_20260213.md`（POS 二重・管理になる要因）。 | ✅ 完了 |
| **変動履歴** | **反映漏れ洗い出し・強固化（2026-02-13）**：①**管理画面 Webhook に変動数が含まれないこと**を公式（REST InventoryLevel リソース仕様）で整理し、`docs/INVENTORY_WEBHOOK_DELTA_OFFICIAL_AND_REFLECTION_HARDENING.md` に記載。②**アクティビティ反映漏れ・二重になりうる箇所**を全経路で洗い出し、一覧化。③**orders/updated**：ロケーション不明（orderLocationId が null）時は、他ロケーションの admin_webhook を誤って order_sales に更新しないよう**救済をスキップ**。OrderPendingLocation のみ登録し、inventory_levels/update のマッチで order_sales に記録。実装: `webhooks.orders.updated.tsx`。ドキュメント: `docs/INVENTORY_WEBHOOK_DELTA_OFFICIAL_AND_REFLECTION_HARDENING.md`、`docs/INVENTORY_ACTIVITY_REFLECTION_GUARANTEE.md` に本ドキュメント参照を追加。 | ✅ 完了 |
| **変動履歴** | **大量在庫処理での漏れ防止（2026-02-13）**：200SKU 以上の一括確定で API がタイムアウトすると未処理分が「管理」で残る問題に対応。`extensions/common/logInventoryChange.js` で **50 件チャンク送信**（`LOG_INVENTORY_CHANGE_CHUNK_SIZE = 50`）に変更。deltas を 50 件ずつに分割して複数回 `api/log-inventory-change` を呼び、各リクエストがタイムアウト以内に完了するようにし、全件が正しいアクティビティで記録されるようにした。ドキュメント: `docs/INVENTORY_WEBHOOK_DELTA_OFFICIAL_AND_REFLECTION_HARDENING.md` に「5. 大量在庫処理（200SKU・1000個等）での漏れリスクと対策」を追加。 | ✅ 完了 |
| **変動履歴** | **チャンク送信のリトライ（2026-02-13）**：一時的なネットワーク障害でチャンク送信が失敗した際、未処理分が「管理」のまま残る問題に対応。`extensions/common/logInventoryChange.js` に **sendChunkWithRetry** を追加し、失敗時に最大 2 回リトライ（1秒待機）するよう実装。初回管理画面案内を README.md に追記、監視・確認チェックを `docs/INVENTORY_ACTIVITY_REFLECTION_GUARANTEE.md` に追記。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md` を更新。 | ✅ 完了 |
| **変動履歴** | **履歴一覧のアクティビティラベル・文言改善（2026-02-13）**：①**ラベル振り分け**：仕入キャンセル（purchase_cancel）→「仕入」、キャンセル戻り（order_cancel）→「返品」に表示を統一。②**変動後数量→変動後在庫数**：一覧テーブルヘッダーと CSV ヘッダーの文言を変更。③**getActivityDisplayLabel**：DB の activity 値を表示用日本語ラベルに変換するヘルパーを追加。大文字小文字・前後の空白に強く、order_sales→売上・admin_webhook→管理などが確実に表示されるよう堅牢化。未マッピング時は「その他」表示。実装: `app.inventory-info.tsx`。 | ✅ 完了 |
| **公開/自社デプロイ** | **公開アプリとカスタムアプリの2種デプロイ手順（2026-02-13）**：①**手順ドキュメント** `docs/DEPLOY_PUBLIC_AND_INHOUSE.md` を追加。パートナーダッシュボードからデプロイする場合の注意（デプロイするアプリに合わせて APP_MODE を public / inhouse にした状態で push する）と、inhouse と public の切り替え方法を記載。②**APP_MODE 書き換えスクリプト** `scripts/set-app-mode.js` を追加（`node scripts/set-app-mode.js public` または `inhouse` で `extensions/common/appUrl.js` の APP_MODE を変更）。③**npm スクリプト** `deploy:public` と `deploy:inhouse` を追加。実行すると APP_MODE を書き換え→該当 config を有効化→`shopify app deploy` を実行し（2026-02-13 の記録。2026-11 から、間に `scripts/verify-app-mode.js` の確かめが入り、`npm run deploy` は止めてある。`docs/DEPLOY.md` §3）、デプロイのたびに手で appUrl.js を編集せずに切り替え可能。実装: `package.json` に `deploy:public` / `deploy:inhouse` を追加。 | ✅ 完了 |
| **公開アプリ課金** | **プラン取得・サブスク作成・10loc超Usage報告（2026-02）**：①**プラン取得**：`getShopPlan`（app/routes/app.tsx）で `currentAppInstallation.activeSubscriptions` を同一 GraphQL で取得。サブスク名に "Pro"/"Lite" を含むかで `getPlanFromActiveSubscriptions` により plan を判定。開発ストアは課金せず plan=pro。②**Billing ユーティリティ**：`app/utils/billing.ts` に `getPlanFromActiveSubscriptions`・`getUsageLineItemId`・`calculateUsageAmount`・`reportUsageRecord`（appUsageRecordCreate）・`createAppSubscription`（appSubscriptionCreate：Recurring＋Usage キャップ、Lite $40/7日 trial、Pro $120/14日 trial、10 loc 超 $12/ loc）を追加。③**10ロケーション超の従量課金**：getShopPlan 内で公開・本番・Lite/Pro・locationsCount>10 のとき、アクティブサブスクの Usage line item と currentPeriodEnd を取得し、`idempotencyKey = usage-{subscriptionId}-{currentPeriodEnd}` で reportUsageRecord を fire-and-forget 呼び出し。同一請求期間の重複請求を防止。④**料金プランページ**：app.plan.tsx の「このプランを選択する」を form POST に変更。action で createAppSubscription を実行し、confirmationUrl へ redirect。設計・実装メモ: docs/PUBLIC_APP_PLAN_FEATURES_DESIGN.md セクション8。 | ✅ 完了 |
| **出庫** | **「確定する」で常に処理中（IN_TRANSIT）（2026-02-14）**：出庫モーダルで「確定する」を押したときに、追跡情報の有無にかかわらず常に Shipment を IN_TRANSIT で作成するよう変更。以前は追跡情報ありの場合のみ「処理中」になり、追跡なしだと「配送準備完了」のままだった。実装: `submitTransferCore` 内で `hasAnyTracking` 条件を外し、常に `createInventoryShipmentInTransit` を実行（`extensions/stock-transfer-tile/src/ModalOutbound.jsx`）。 | ✅ 完了 |
| **変動履歴** | **inventory_levels/update の既知アクティビティ行 quantityAfter 更新の時間窓を60秒に短縮（2026-02-14）**：Webhook で既存の既知アクティビティ行（出庫・入庫等）が見つかった場合、新規「管理」行を作らずその行の quantityAfter を更新する二重防止の時間窓を 2 分から **60 秒**（1 分）に短縮。実装: `webhooks.inventory_levels.update.tsx`（`recentThreshold`）。 | ✅ 完了 |
| **在庫高** | **表示文言の変更（2026-02-14）**：①Cron による過去日付スナップショットの説明文を削除。②スナップショット未存在時のメッセージを「〇〇のスナップショットが見つかりませんでした。」から「**〇〇の在庫高データが見つかりませんでした。**」に変更（日付は YYYY-MM-DD → **YYYY/MM/DD**）。実装: `app.inventory-info.tsx`。 | ✅ 完了 |
| **変動履歴** | **履歴UIで「仕入-」を「仕入」に表示統一（2026-02-14）**：アクティビティ purchase_cancel（仕入キャンセル）の表示ラベルを「仕入-」から「**仕入**」に変更し、仕入・仕入キャンセルとも「仕入」で統一。実装: `app.inventory-info.tsx`（activityLabels・フィルター）。 | ✅ 完了 |
| **POSロス** | **ロス理由ボタンを右寄せに統一（2026-02-14）**：ロス登録の理由選択ボタンを、希望納品日・到着予定日のクイック日付ボタンと同様に右寄せ・折り返しレイアウトに変更。実装: `extensions/stock-transfer-loss/src/screens/loss/LossConditions.jsx`。 | ✅ 完了 |
| **在庫変動履歴（2026-02-14）** | ①**CSV出力でドメイン入力画面が開く不具合**：ボタン押下で別タブに送るフォームの `form.action` が pathname のみでクエリ（ショップ情報等）が引き継がれず認証できなかったため、`form.action = location.pathname + (location.search || "")` に変更。同一URLで送ることでスムーズにCSVダウンロード可能に。実装: `app.inventory-info.tsx`。②**オンライン売上が「管理」になるWebhook対策**：orders/updated で OrderPendingLocation を「注文ロケーション取得」より**先に**登録するよう処理順を変更し、inventory_levels/update が先に届いてもマッチしやすくした。実装: `webhooks.orders.updated.tsx`。③**売上完全反映**：inventory_levels/update で「管理」で保存する直前に、OrderPendingLocation が見つからない場合は 2.5 秒待機＋最大 2 回再検索（計最大約 5 秒）を実施。Shopify が inventory_levels/update を先に送る場合でも、orders/updated の登録を待って売上で記録する。実装: `webhooks.inventory_levels.update.tsx`（PENDING_ORDER_WAIT_MS / PENDING_ORDER_MAX_RETRIES）。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md` に待機再検索の記載を追加。 | ✅ 完了 |
| **変動履歴** | **返品を売上と同様に処理（RefundPendingLocation）（2026-02-14）**：①**RefundPendingLocation** モデルを追加（売上の OrderPendingLocation と同様）。Prisma に `RefundPendingLocation`、マイグレーション `20260214000000_add_refund_pending_location`。②**refunds/create**：line_item_id 検索失敗時に GraphQL Refund API（`refund(id)` の `refundLineItems`）で inventory_item_id を取得するフォールバックを追加。複数ID形式での line_item 検索も強化。③**RefundPendingLocation 登録**：refunds/create で返品ログ作成の前に RefundPendingLocation を先に登録（inventory_levels/update が先に届いた場合のマッチ用）。④**inventory_levels/update**：delta>0（在庫増＝返品）時に RefundPendingLocation を検索し、マッチすれば「返品」として記録。保存直前再検索・2.5秒待機＋最大2回再検索・既存 admin_webhook→refund 更新で二重防止。⑤成功時に RefundPendingLocation を削除。⑥キャンセル（order_cancel）処理は既存実装で問題なしと確認。実装: `webhooks.refunds.create.tsx`、`webhooks.inventory_levels.update.tsx`、`prisma/schema.prisma`。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md`。 | ✅ 完了 |
| **変動履歴** | **admin_webhook 未検出時リトライ 30 秒を売上・返品含む全経路に適用（2026-02-15）**：共通モジュール `admin-webhook-retry.ts` を作成し、2.5 秒×12 回＝最大 30 秒の待機＋再検索を以下に適用。①api/log-inventory-change（入庫・出庫・ロス・棚卸・仕入）、②webhooks.orders.updated（売上・order_cancel、3箇所）、③webhooks.refunds.create（返品）。見つかり次第抜けて短い応答で返る。実装: `app/utils/admin-webhook-retry.ts`、`api.log-inventory-change.tsx`、`webhooks.orders.updated.tsx`、`webhooks.refunds.create.tsx`。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md`、`docs/WEBHOOK_LINKING_ISSUES_CAUSE.md`。 | ✅ 完了 |
| **変動履歴** | **在庫変動履歴のアクティビティフィルターで「仕入」を1つに統一（2026-02-15）**：仕入（purchase_entry）と仕入キャンセル（purchase_cancel）を同じ「仕入」として扱うため、フィルターの選択肢を「仕入」1つにまとめた。選択時は purchase_entry と purchase_cancel の両方を対象に検索。実装: `app.inventory-info.tsx`（PURCHASE_ACTIVITY_KEY、expandActivityTypesForQuery、normalizeActivityTypesFromUrl、フィルター肢を1つに変更）。 | ✅ 完了 |
| **出庫** | **商品リストの配送情報モーダルで arrivalQuickDays 未定義エラーを修正（2026-02-15）**：出庫の商品リスト画面で「配送情報」ボタンを押してモーダルを開くと「Can't find variable: arrivalQuickDays」が発生する不具合を修正。OutboundList 内で `arrivalQuickDays` が定義されておらず、配送情報モーダル（OutboundConditions と同様の到着予定日ボタンUI）で参照していたためエラーになっていた。OutboundList に arrivalQuickDays の useMemo を追加し、settings から算出するように変更。実装: `extensions/stock-transfer-tile/src/ModalOutbound.jsx`。 | ✅ 完了 |
| **変動履歴** | **履歴を意図通りに扱うための修正（2026-02-16）**：①**救済時に idempotencyKey を変更しない**：orders/updated・refunds/create・inventory_levels/update で admin_webhook→order_sales/refund/order_cancel に更新する際、idempotencyKey を update に含めない。他経路で同じキーが既に使われていると P2002 で救済失敗するため。②**create 時の P2002 を成功扱い**：inventory_levels/update の create で idempotencyKey 重複（P2002）をキャッチし、ログ出力の上で 200 を返す（並列 Webhook で二重送信防止）。③**quantityAfter === available の既存行も更新**：OrderPendingLocation/RefundPendingLocation マッチ時、expectedPrevQty で見つからなければ quantityAfter === available の admin_webhook を検索し、あればその行を order_sales/refund に更新（同一商品で「管理」と「売上」が2行になる残りケースを防止）。④**待機・再検索を 3 回に増加**：PENDING_ORDER_MAX_RETRIES を 2→3（最大約 7.5 秒）。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md` に待機・リトライ一覧（30秒と OrderPendingLocation の違い）・完全化のために対応済みの修正一覧を追加。 | ✅ 完了 |
| **変動履歴** | **OrderPendingLocation に locationId 追加・fulfillments ループで履行ごと登録（2026-02-16）**：①**OrderPendingLocation に locationId 追加**：同一注文で同一商品が複数ロケーションから出荷されるケースに対応するため、スキーマに `locationId` を追加。ユニークを `[shop, orderId, inventoryItemId, locationId]`、インデックスを `[shop, inventoryItemId, locationId, orderCreatedAt]` に変更。マイグレーション `20260216000000_add_location_id_to_order_pending_location`。②**orders/updated の fulfillments あり時**：`fulfillments[0]` のみでなく**全履行をループ**し、各履行の `location_id` と `line_items`（`variant_id`, `quantity`）を収集。variant_id から inventoryItemId を GraphQL で取得し、(rawItemId, locationIdRaw) で quantity を集約。③**(item, location) 単位で救済 or OrderPendingLocation**：既存 order_sales があればスキップ。時間窓内の admin_webhook があれば order_sales に更新（quantityAfter 取得・該当 OrderPendingLocation 削除）。なければ OrderPendingLocation を upsert（locationId 付き）。④処理前にこの注文の OrderPendingLocation を deleteMany し、今回の grouped のみ登録（履行削除時の古い行を残さない）。inventory_levels/update の findMany/deleteMany にも locationId を追加。実装: `webhooks.orders.updated.tsx`、`webhooks.inventory_levels.update.tsx`、`prisma/schema.prisma`。 | ✅ 完了 |
| **棚卸** | **まとめて表示の不具合修正・発行時全グループ取得・502対策（2026-02-16）**：①**0/0表示**：完了済み時の「0/0」を削除。件数は groupItemsFromMap を優先し、0件のときは「実数 X/Y」のみ表示。②**2つ目以降の商品リスト**：発行時に全選択グループの inventoryItemIds を取得（既存がなければコレクション/SKUから取得）して inventoryItemIdsByGroup に保存。POS 側で ID 正規化・inventoryItemIdsByGroup キー照合を追加し、まとめて表示で全グループの商品リストが読めるようにする。③**502対策**：発行時の商品ID取得に22秒の時間予算を設け、グループごとに try/catch して1グループ失敗でも他は続行。要因・対策は `docs/STOCKTAKE_MULTIPLE_GROUPS_PRODUCT_LIST_CAUSE.md`。実装: `app.inventory-count.tsx`（getInventoryItemIdsForGroup・時間予算・try/catch）、`extensions/stock-transfer-stocktake`（InventoryCountList.jsx, stocktakeApi.js）。 | ✅ 完了 |
| **棚卸** | **まとめて表示の安定化（2026-02-17）**：①まとめて表示のループ前に readProductGroups() を1回だけ実行し、cachedProductGroups として全 fetchProductsByGroups に渡す（全グループが同じスナップショットを参照して初回から安定表示）。②fetchProductsByGroups に cachedProductGroups オプションを追加（渡された場合は readProductGroups をスキップ）。③未完了グループで商品0件の場合、約1秒待機して1回だけリトライ。④要因ドキュメントに「グループごとで開いたあとだと表示される理由」「まとめて表示で不備なく表示するためのコード改善」を追記。実装: `extensions/stock-transfer-stocktake`（InventoryCountList.jsx, stocktakeApi.js）、`docs/STOCKTAKE_MULTIPLE_GROUPS_PRODUCT_LIST_CAUSE.md`。 | ✅ 完了 |
| **棚卸** | **CSVグループで履歴の数量母数・商品リストが表示されない事象対応（2026-02-17）**：CSVから作成したグループ（skus のみで inventoryItemIds が未保存）で、管理画面・アプリタイルの履歴一覧に数量母数が出ない・モーダルで商品リストが出ない問題に対応。get_incomplete_group_products にパターン1bを追加：collectionIds も inventoryItemIds も無いが skus がある場合、resolveSkusToInventoryItemIds で ID 解決してから商品・在庫を取得して返す。商品検索・コレクションから作成したグループは従来どおり（同様の要因にはならない）。要因・対策は `docs/STOCKTAKE_CSV_GROUP_HISTORY_QUANTITY_CAUSE.md`。実装: `app.inventory-count.tsx`。 | ✅ 完了 |
| **変動履歴** | **OrderPendingLocation/RefundPendingLocation の locationId="" 検索対応・残存リスク整理（2026-02-17）**：①**要因**：オンライン受注直後は orders/updated でロケーションが取れず OrderPendingLocation に `locationId=""` で登録されるが、inventory_levels/update の検索で `[..., ""].filter(Boolean)` により空文字が除かれマッチしなかった。②**OrderPendingLocation**：orderLocCands から `.filter(Boolean)` を削除し、初回検索・保存直前再検索・待機後再検索の3箇所で `locationId=""` を検索に含める。③**RefundPendingLocation**：locCands に `""` を追加（防御的）。マッチ時に `locationId` を保持し、deleteMany でマッチした行の locationId を使用するよう統一。④**ドキュメント**：要因を `docs/INVENTORY_ACTIVITY_MANAGEMENT_CAUSE_20260217.md`、残存リスク一覧を `docs/INVENTORY_REFLECTION_REMAINING_RISKS.md` に追加。`docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md` に #25・#26 を追記。実装: `webhooks.inventory_levels.update.tsx`。 | ✅ 完了 |
| **棚卸** | **履歴IDモーダル：商品グループごとの進捗カウント修正（2026-02-18）**：管理画面の棚卸履歴一覧でIDのモーダルを開いた際、「商品グループごとの進捗: X/Yグループ完了」のXが常にY（全グループ数）になり正しくカウントされていなかった。**要因**：「X」に `itemsByGroup.size` を使用していたが、itemsByGroup には完了・未完了の両方が入るため size は常に全グループ数になっていた。**対応**：完了数は `completedGroupsMap` で追跡しているため、表示を `Array.from(completedGroupsMap.values()).filter(Boolean).length` に変更。実装: `app.inventory-count.tsx`。 | ✅ 完了 |
| **変動履歴** | **在庫変動履歴：備考クリア・API検索窓15分拡張・救済API・要因ドキュメント（2026-02-19）**：①**備考が残る**：api/log-inventory-change で admin_webhook を入庫・出庫等に上書きする際、delta/quantityAfter を更新するときは **note を null にクリア**（「変動数は直前ログが…」が入庫行に残らない）。②**「管理」のまま残る**：admin_webhook 検索の recentFrom を「現在の60秒前」から **「イベント30分前」と「現在から最大15分前」の遅い方**に変更（API が2〜3分遅れても既存行を拾って上書き）。③**救済API**：`POST /api/reclassify-change-history` を追加。shop/locationId/時刻範囲で admin_webhook を一括で inbound_transfer 等に振り直し、または clearStaleNoteOnly で備考のみクリア。認証は RECLASSIFY_CHANGE_HISTORY_API_KEY（未設定時は INVENTORY_SNAPSHOT_API_KEY）。④**要因・手順ドキュメント**：`docs/INVENTORY_HISTORY_ISSUES_20260219.md` に不具合要因・恒久対策・救済APIのcurl例・CSVと実態を一致させる手順を記載。実装: `api.log-inventory-change.tsx`、`api.reclassify-change-history.tsx`（新規）。 | ✅ 完了 |
| **簡易棚卸（調整）・変動履歴・UI（2026-02-20）** | **簡易棚卸（調整）機能**：①**POS拡張** `stock-transfer-adjustment` を追加（ロス拡張をベースに複製）。コンディションはロケーション・日付・スタッフ・メモのみ。商品リストは在庫数＋実数で、確定時に絶対数で差分調整・`activity: "adjustment"` で変動履歴に記録。履歴は #A0001 形式、キャンセル時は在庫を元に戻す。②**管理画面**：設定に「調整設定」タブ・「調整履歴CSV出力項目設定」を追加。メニューに「調整」を棚卸の直下に配置。`app.adjustment.tsx` で調整履歴一覧・フィルター・商品リストモーダル・CSV（商品グループ列なし）。③**変動履歴**：アクティビティに「調整」を追加（`inventory-change-log.ts`・`api.log-inventory-change`・`app.inventory-info.tsx` のラベル・フィルター）。④**調整タイル**：説明から「（簡易棚卸）」を削除。⑤**デプロイ**：調整拡張の UID を一意に変更（Duplicate UID 解消）。発注 OrderConditions の `!!x ?? true` を `!!(x ?? true)` に修正。⑥**商品リストフッター**：棚卸に「明細 N」を追加。全商品リストでフッター中央に明細を含む表示に統一、2行以上は中央揃え。調整はスキャン・検索追加時は実数=1で追加し数量ボタンでカウント可能に。実装: `extensions/stock-transfer-adjustment`、`app.adjustment.tsx`、`app.settings.tsx`、`app.tsx`、`app.inventory-info.tsx`、`api.log-inventory-change.tsx`、`inventory-change-log.ts`、各拡張の FixedFooterNavBar・商品リスト。ドキュメント: `docs/SIMPLE_STOCKTAKE_ADJUSTMENT_FEASIBILITY.md`。 | ✅ 完了 |
| **管理画面・調整の改善（2026-02-20）** | ①**調整設定CSV項目に「差分」を追加**：設定の調整履歴CSV出力項目に delta（差分＝実数−在庫数）を追加。一括CSV・モーダルCSVの両方で出力。②**調整履歴一覧・モーダルを「メモ」表示に統一**：一覧リストと商品リストモーダルの情報欄を「理由」→「メモ」に変更（entry.memo / modalEntry.memo を表示）。③**商品リストモーダルをCSV設定に連動**：モーダル内テーブルの列を「調整履歴CSV出力項目設定」の並び・ON/OFFに合わせて表示（明細列のみ。差分列は実数−在庫数で計算表示）。実装: `app.adjustment.tsx`、`app.settings.tsx`。 | ✅ 完了 |
| **在庫変動履歴・返品フィルター統一（2026-02-20）** | アクティビティフィルターで「返品」が2つ（refund・order_cancel）あったのを、仕入と同様に1つの「返品」に統一。選択時は refund と order_cancel の両方を検索対象に展開（expandActivityTypesForQuery）。URL の activityTypes 正規化で refund/order_cancel をどちらも「返品」1つにまとめて解釈（normalizeActivityTypesFromUrl）。実装: `app.inventory-info.tsx`（REFUND_ACTIVITY_KEY、REFUND_ACTIVITY_TYPES、フィルター選択肢を1つに変更）。 | ✅ 完了 |
| **POS出庫・発注の確定後・UI（2026-02-21）** | ①**出庫確定後**：確定後にコンディションに戻らない・下書きが残る事象を解消。他タイル（ロス・発注等）と同様に「下書き削除→モーダル閉じる→画面遷移」の順で確実に実行するよう統一。`logInventoryChangeToApi` を try/catch で囲み API 失敗時も後処理を実行。遷移は確定ボタン側でモーダル閉じたあとに `onConfirmSuccess` を実行。②**発注・希望納品日**：入力欄と日付ボタンの間隔（gap=small）・右寄せ（justifyContent=end・wrap）を出庫の到着予定日と統一。実装: `ModalOutbound.jsx`、`OrderConditions.jsx`。 | ✅ 完了 |
| **ホーム・設定・料金まわり（2026-02-22）** | ①**ホーム・スマホ**：767px以下で現在の料金プラン・ロケーション数を最上部に100%幅で表示（order/flex）。②**ホーム・POSステップ**：「POSの設定を開く」「販売チャネル一覧を開く」で管理画面のPOS設定・チャネル一覧を新しいタブで開く（storeHandle を loader/context で渡す）。③**設定**：破棄・保存を下部固定フッターにし、左にステータス（保存しました/未保存の変更があります等）、右に破棄・保存ボタン。④**パートナー価格**：docs/PARTNER_PRICING_SETUP_STEPS.md 追加。4プラン（lite-3, lite-10, pro-3, pro-10）の手順・ハイフン・表示名にLite/Proと3/10を含める前提。⑤**ロケーション数とプラン不一致**：getMaxLocationsFromSubscriptionName でサブスク名から3/10を判定。超過時は locationPlanMismatch でホーム・料金プラン以外を /app/plan にリダイレクト、案内バナー・料金プラン画面で「Shopifyでプランを変更する」リンク。⑥**Pro料金**：10ロケーション $120/月、11ロケーション目以降 $12/ロケーションに変更（billing.ts・app.plan・関連ドキュメント）。実装: app._index.tsx, app.tsx, app.settings.tsx, app.plan.tsx, app/utils/billing.ts, docs/PARTNER_PRICING_SETUP_STEPS.md。 | ✅ 完了 |
| **棚卸（2026-02-24）** | **商品リスト読み込み安定化・完了/処理中不整合解消・数量0/-・ステータス統一・グループ削除後完了扱い**：①**管理画面**：incompleteGroupProducts のキーを文字列で統一（getIncompleteProductsForGroup）・未完了取得中は「読み込み中...」・API エラー時も lastSubmittedGroupIdRef で loading 解除・get_incomplete_group_products で locationId を GID 正規化（一覧・モーダル両方）・一覧用 incompleteGroupProductsForList の保存/参照をキー正規化（母数/- 照合漏れ防止）・完了判定で「削除済みグループは完了とみなす」。②**POS**：在庫調整なし/ありどちらでも「全て0・差分なし」のグループを groupItems に保存・readInventoryCounts の後方互換（単一&items&groupItems 空で完了）を廃止し allDone のみに統一・readProductGroups で削除済みグループを完了扱い、必要時は status をメタに書き戻し。③要因・対策は docs/STOCKTAKE_ADMIN_VS_APP_STATUS_CAUSE.md。実装: app.inventory-count.tsx、extensions/stock-transfer-stocktake（InventoryCountList.jsx、stocktakeApi.js）。 | ✅ 完了 |
| **アプリ表示件数・メタフィールド分割取得・設定説明・棚卸POS（2026-02-24）** | ①**アプリ表示件数の統一**：履歴一覧・商品リスト・検索リストの表示件数を管理画面の設定値で統一。②**メタフィールド分割取得**：発注・仕入・ロス・調整・棚卸の各履歴でメタフィールドをページネーション（first/after）で分割取得し、大量データでも取得を安定化。③**設定画面の表示件数説明**：各表示件数項目の説明を「最大〇〇・推奨〇〇」のみに簡略化。④**棚卸POS**：stocktakeApi に readInventoryCountsFirstPage・readInventoryCountsPage とヘルパーを追加。InventoryCountConditions を分割取得（ページネーション）対応に変更。実装: app.settings.tsx、各履歴 loader/API、extensions/stock-transfer-stocktake（stocktakeApi.js、InventoryCountConditions.jsx）。 | ✅ 完了 |
| **アプリタイル一覧のロケーション・表示件数・タップ後詳細の統一（2026-02-25）** | ①**ロケーション**：発注・仕入・ロス・調整でロケーションIDをGID/数値で正規化して比較（normalizeLocationGidForCompare）し、ログイン中ロケーションのみ表示。棚卸はフィルタ後0件でも全件フォールバックを削除。②**並び順**：全5タイルで履歴一覧を日付降順で表示。③**タップ後詳細**：発注・ロス・調整・仕入は一覧stateを軽く（stripEntryForListでitemsを落とす）、フルエントリはfullEntriesByIdRefに保持し、タップ時にrefから詳細表示（入庫・出庫と同様の操作感で一覧フリーズ短縮）。実装: OrderHistoryList.jsx, LossHistoryList.jsx, AdjustmentHistoryList.jsx, PurchaseHistoryList.jsx, InventoryCountConditions.jsx。docs/APP_TILE_LIST_LOAD_AND_LOCATION_FIX.md。 | ✅ 完了 |
| **棚卸：商品リスト「さらに読み込む」・下書き復元・まとめて表示読込・在庫数読込（2026-02-25）** | ①**コレクション経路のページネーション**：fetchProductsByGroups で collection.products に pageInfo/after を追加し、250件超を取得可能に。クライアントで collectionPageInfoRef を保持して次回渡す。②**下書き復元時**：hasMoreProducts を再設定（inventoryItemIdsByGroup の総数と復元行数比較、または initialLimit 以上で true）し、未読込リストを復元後も読めるように。③**まとめて表示の読込**：loadGroupProducts 内の c→count 参照ミスを修正（Can't find variable c 解消）。④**商品グループ一覧の在庫数読込**：全グループ並列・全商品一括 getCurrentQuantity だとレート制限で0件になるため、グループを順次処理・getCurrentQuantity を15件ずつバッチ化。実装: stocktakeApi.js, InventoryCountList.jsx, InventoryCountProductGroupSelection.jsx。docs/STOCKTAKE_UX_TAP_AND_LOAD_BUTTONS.md。 | ✅ 完了 |
| **履歴詳細の商品リスト：初回表示件数・さらに読み込む（ロス・注文・調整・発注）（2026-02-25）** | 各履歴一覧で詳細表示時の商品リストに、設定の productList.initialLimit（既定250）を反映。表示は entry.items を slice(0, detailDisplayLimit) で表示し、超過分は「さらに読み込む」で detailDisplayLimit を600件ずつ増加。実装: LossHistoryList.jsx, OrderHistoryList.jsx, AdjustmentHistoryList.jsx, PurchaseHistoryList.jsx。docs/STOCKTAKE_UX_TAP_AND_LOAD_BUTTONS.md。 | ✅ 完了 |
| **棚卸・全タイル：追加読み込みタイムアウト延長・読み込みボタン即時フィードバック（2026-02-25）** | ①**棚卸**：fetchProductsByGroups のタイムアウトを初回40秒・追加60秒に変更（初回20秒の根拠なし）。②**全タイル**：読み込み系ボタンで setLoading(true) 等の直後に await setTimeout(0) を挿入し、押した直後に「読込中...」を描画してからAPI取得開始。対象：注文・ロス・調整・発注・入庫・出庫・棚卸の履歴/商品リスト/検索/在庫更新等。実装: stocktakeApi.js, 各 *HistoryList.jsx, *ProductList.jsx, ModalOutbound.jsx, InboundListScreen.jsx, Modal.jsx, InboundShipmentSelection.jsx, InventoryCountConditions.jsx, InventoryCountProductGroupSelection.jsx, OutboundReadyToShipEdit.jsx。 | ✅ 完了 |
| **棚卸：管理画面の商品リストモーダルで編集ボタン押下後すぐに状態が戻る不具合（2026-02-25）** | 要因：モーダル表示中の useEffect が modalCount?.id 等の変化で再実行され、setModalEditMode(false) 等で編集状態がリセットされていた。対応：編集モード・編集数量のリセットを「モーダルを閉じたとき」のみに限定（useEffect の分岐を変更）。実装: app.inventory-count.tsx。 | ✅ 完了 |
| **棚卸：管理画面でモーダルを閉じて再度開くと読み込まれない商品グループが発生する不具合（2026-02-25）** | 要因：useFetcher の data はアンマウント後も残るため、モーダル再オープン時に前回のレスポンスが処理され、incompleteGroupFetchIndexRef 等がずれて一部グループが読まれない状態になっていた。対応：lastSubmittedForModalRef で「今回のモーダルで submit した countId/groupId」を保持し、fetcher.data はその組み合わせと一致するときのみ反映。実装: app.inventory-count.tsx。 | ✅ 完了 |
| **棚卸：同一ショップで複数ブラウザが重い棚卸モーダルを同時に開いた際の負荷軽減（2026-02-25）** | get_incomplete_group_products のレスポンスをサーバー側で in-memory キャッシュ。キー: shop:countId:groupId:offset、TTL 2分。棚卸の数量更新・確定・キャンセル・リセット等の action で当該棚卸のキャッシュを無効化（invalidateIncompleteGroupProductsCacheForCount）。同一ショップ複数ブラウザで同じグループを開いた場合に Shopify API 呼び出しを削減。docs/ADMIN_INVENTORY_COUNT_MULTI_BROWSER_LOAD.md。実装: app.inventory-count.tsx。 | ✅ 完了 |
| **棚卸：POSアプリタイルでまとめて表示・グループごと表示時に完了/キャンセル済みグループが下書きで上書きされる不具合（2026-02-25）** | 完了・キャンセル済みグループは常に API の groupItems を表示し、未完了グループのみ下書きを参照。履歴から完了/キャンセル棚卸を開いた場合も下書き復元せず API データを表示。実装: InventoryCountList.jsx。docs/STOCKTAKE_DRAFT_AND_READONLY_QA.md。 | ✅ 完了 |
| **棚卸：ドキュメント追加（2026-02-25）** | ①**ADMIN_INVENTORY_COUNT_MULTI_BROWSER_LOAD.md**：同一ショップで複数ブラウザが重い棚卸モーダルを同時に開いた際の負荷要因（Node 並行・Shopify API レート制限）とサーバーキャッシュ対策、同一ショップと複数ショップの違い。②**ADMIN_STOCKTAKE_MODAL_LOAD_AND_CONFIRM_CANCEL.md**：商品リスト読み込み中に一括確定・一括キャンセルした場合の挙動（一括確定は読込中は無効、一括キャンセルは有効・読込中リクエストは完了する可能性あり）。③**STOCKTAKE_5SEC_SPEC_ESTIMATE.md**：約5秒で処理完了する目安（リスト表示のみ／リスト＋在庫数表示）、グループ数が効くのはまとめて表示のみ。 | ✅ 完了 |

---

### 公開アプリ完了までにあと何が必要か

**機能・コード面**: ほぼ完了。以下は**運用・環境・審査提出**の準備。

**審査まわり（対応済み）**
- **必須コンプライアンスWebhook**：実装済み（customers/data_request, customers/redact, shop/redact の購読と `/webhooks/compliance` エンドポイント・HMAC 検証）。パートナーダッシュボードの「一般的なエラーの自動チェック」は **通過済み**。提出前にデプロイ（`shopify app deploy` とホスティング側のデプロイ）を実施しておくこと。

| # | やること | 参照 | 必須度 |
|---|----------|------|--------|
| 1 | **本番用永続DBの用意**（PostgreSQL：Render Add-on または Supabase）。`DATABASE_URL` 設定・Prisma 本番用設定・マイグレーション。 | RELEASE_REQUIREMENTS_PUBLIC_APP.md セクション5 | **必須**（デプロイで履歴が消えないように） |
| 2 | **初回オープン案内**：「インストール後（または初回利用前）に、必ず1回は管理画面でアプリを開く」を利用手順・オンボーディングに明記。 | 同上・REQUIREMENTS_FINAL 本番リリース時の2つの課題 | **必須**（POS・Webhook の API が動くため） |
| 3 | **Cron の設定**：在庫高の日次スナップショット用に `/api/inventory-snapshot-daily` を毎日（例: 23:59）呼ぶ。`INVENTORY_SNAPSHOT_API_KEY` を**Cron Job と Web サービスの両方**の環境変数に**同じ値**で設定（Web サービス側に無いと API が 401 を返す）。 | docs/CRON_JOB_SETUP_GUIDE.md | **推奨**（設定しないと前日分は管理画面を開いたときのフォールバックのみ） |
| 4 | **公開アプリ用環境**：パートナーで公開アプリを新規作成、Client ID/Secret 取得、公開用デプロイ先（例: pos-stock.onrender.com）・環境変数・`shopify.app.public.toml` の設定。 | RELEASE_REQUIREMENTS_PUBLIC_APP.md ステップ1〜5 | **必須**（公開として動かすため） |
| 5 | **リスティング用アセット**：アイコン（1200×1200）、フィーチャー画像（1600×900）、スクリーンショット、紹介文・詳細文、プライバシーポリシーURL。 | docs/LISTING_ASSETS_GUIDE.md・RELEASE セクション3 | **必須**（審査提出の前提） |
| 6 | **パートナーでのリスティング入力**：デモ動画・テスト用認証情報・緊急連絡先など審査用項目の登録。 | RELEASE_REQUIREMENTS_PUBLIC_APP.md | **必須**（審査提出前） |
| 7 | **App Store 審査に提出**：提出後は Shopify の審査待ち（数日〜1週間程度のことが多い）。指摘があれば修正して再提出。 | 同上 推奨する進行順 | **必須**（公開アプリ完了のため） |
| 8 | 履歴タブのCSV案内文言の見直し | REQUIREMENTS_FINAL 任意で残っているもの | 任意 |

**まとめ**: コード・機能はリリース可能な状態。あとは **①本番DB ②初回オープン案内 ③Cron（推奨）** の運用と、**④公開用環境 ⑤リスティング ⑥審査提出** で公開アプリ完了まで進められる。在庫変動のアクティビティ反映・二重防止・「管理は管理画面のみ」の保証設計は **`docs/INVENTORY_ACTIVITY_REFLECTION_GUARANTEE.md`** にまとめている（公開アプリ販売前の確認用チェックリスト含む）。

---

**文言・UIトンマナの統一（必須）**  
新規・既存を問わず、**文言（ラベル・ボタン・メッセージ・モーダル見出し等）およびUIのトーン＆マナー（レイアウト・表記・コンポーネントの使い方）は、同一機能や他画面（入出庫・ロス・棚卸・仕入・発注など）と必ず統一すること。** 例：商品リストモーダルの見出しは「商品リスト」に統一（機能名を冠しない）。ボタン表記・読み込み表示・ステータスバッジ・フッター配置などは、既存の直近の統一実装に合わせる。実装・修正時は他画面との整合を確認すること。

**POS：タイルモーダル・タイトルバー内のカメラスキャン（2026-02 実装・仕様まとめ）**  
- **タイトルバー内ボタン**: **s-page** の **slot="secondary-actions"** で、×と同じ1本のアクションバーに「カメラスキャン」を設置可能。**出庫・入庫・ロス・棚卸の全タイル**で実装済み。  
- **カメラの起動・終了**: ホストから渡される **api**（posModalApi）の `api.scanner.showCameraScanner()` / `hideCameraScanner()` を使用（globalThis.shopify は未設定のことがあるため渡された api を優先）。**api_version は 2026-01**（showCameraScanner は 2026-01 で追加）。  
- **カメラを閉じる**: カメラ表示中は同じスロットのボタンを「**カメラを閉じる**」に切り替え、タップで `hideCameraScanner()` を呼ぶ。モーダルを閉じずにカメラだけ終了可能。  
- **連続スキャン**: カメラを開いたまま複数回スキャンし、終了したいときだけ「カメラを閉じる」をタップする運用（スキャンごとにカメラは閉じない）。  
- **表示領域**: **showCameraScanner()** では**指定不可**（API は引数なし、表示はホスト任せ）。表示領域を制御したい場合は **CameraScanner コンポーネント**（React POS API）をレイアウト内に配置する方式が必要（当プロジェクトは Polaris + Preact のため該当画面の React 化が必要）。  
- 詳細・要因・対応履歴は `docs/POS_HEADER_CAMERA_SCAN_FEASIBILITY.md` を参照。

---

## ✅ 要件完了サマリー（2026-02 再まとめ）

**ほぼ要件は完了**。以下を前提に本番リリース・運用を進める。

| 区分 | 内容 |
|------|------|
| **完了** | 棚卸ID発行UI（レイアウト・説明）、履歴モーダルのデバッグ情報削除、履歴のページネーション表示 |
| **不具合なし** | CSV1行目、コレクション/SKU検索（現時点で問題なし） |
| **実装なしで進行** | 一覧でのCSVまとめてダウンロード（入出庫履歴の一括CSVは未実装のまま） |
| **完了** | POS棚卸アプリの読み込み速度を入庫並みに最適化（一覧の数量表示・商品リスト表示の遅延を解消） |
| **微調整済み** | 棚卸ページ：上部メニュー下の余白を狭く（タブ＋区切り線を1ブロックにまとめて余白削減）。設定ページ：「破棄」「保存」は下部固定フッターに常時表示し、左にステータス（保存しました/未保存の変更があります等）を表示 |

**直近の主な更新（2026-02）**:
- **棚卸・全タイル：追加読み込みタイムアウト延長・読み込みボタン即時フィードバック（2026-02-25）**：①**棚卸**：fetchProductsByGroups のタイムアウトを初回40秒・追加読み込み60秒に変更（初回20秒に根拠がなかったため）。②**全タイル**：読み込み系ボタンで setLoading(true) 等の直後に `await new Promise(r => setTimeout(r, 0))` を挿入し、押した直後に「読込中...」を描画してからAPI取得開始（押したか分からない問題を解消）。対象：注文・ロス・調整・発注・入庫・出庫・棚卸の履歴再読込/読込/さらに読み込む/検索/在庫更新等。実装: stocktakeApi.js, 各 *HistoryList.jsx, *ProductList.jsx, ModalOutbound.jsx, InboundListScreen.jsx, Modal.jsx, InboundShipmentSelection.jsx, InventoryCountConditions.jsx, InventoryCountProductGroupSelection.jsx, OutboundReadyToShipEdit.jsx。
- **アプリタイル一覧のロケーション・表示件数・タップ後詳細の統一（2026-02-25）**：①**ロケーション**：発注・仕入・ロス・調整でロケーションIDをGID/数値で正規化してフィルタ（他ロケーション非表示）。棚卸はフィルタ後0件でも全件フォールバックを削除。②**並び順**：全5タイルで履歴一覧を日付降順で表示。③**タップ後詳細**：発注・ロス・調整・仕入は一覧を軽く（itemsを落としたstate）、詳細はタップ時にrefから取得し入庫・出庫と同様の操作感に統一（一覧フリーズ短縮）。実装: OrderHistoryList.jsx, LossHistoryList.jsx, AdjustmentHistoryList.jsx, PurchaseHistoryList.jsx, InventoryCountConditions.jsx。docs/APP_TILE_LIST_LOAD_AND_LOCATION_FIX.md。
- **アプリ表示件数統一・メタフィールド分割取得・設定説明・棚卸POS（2026-02-24）**：①**アプリ表示件数統一**：履歴一覧・商品リスト・検索リストの表示件数を設定で統一。②**メタフィールド分割取得**：発注・仕入・ロス・調整・棚卸の履歴でメタフィールドを first/after で分割取得し大量データでも安定化。③**設定画面**：表示件数項目の説明を「最大・推奨」のみに変更。④**棚卸POS**：stocktakeApi に readInventoryCountsFirstPage/Page とヘルパー追加、InventoryCountConditions を分割取得対応に変更。実装: app.settings.tsx、各履歴、extensions/stock-transfer-stocktake（stocktakeApi.js、InventoryCountConditions.jsx）。
- **棚卸：商品リスト読み込み安定化・完了/処理中不整合・数量0/-・ステータス統一・グループ削除後完了（2026-02-24）**：①**管理画面**：未完了グループの商品取得でキー正規化（先頭グループの「まだ処理されていません」照合漏れ防止）・取得中は「読み込み中...」・API エラー時も loading 解除・get_incomplete_group_products で locationId を GID 正規化（一覧・モーダルの数量表示改善）・一覧の incompleteGroupProductsForList をキー正規化（母数「/-」防止）・完了判定で「商品グループ設定で削除されたグループ」は完了とみなす。②**POS**：在庫調整なし・在庫調整ありの両方で「全て0・差分なし」のグループも groupItems に保存（管理画面とアプリの完了表示を一致）。readInventoryCounts で後方互換を廃止し完了は allDone のみに統一、readProductGroups で削除済みグループを完了扱いし必要時はメタに書き戻し。要因・対策は docs/STOCKTAKE_ADMIN_VS_APP_STATUS_CAUSE.md。実装: app.inventory-count.tsx、InventoryCountList.jsx、stocktakeApi.js。
- **ホーム・設定・料金まわり（2026-02-22）**：①**ホーム・スマホ**：767px以下で現在の料金プラン・ロケーション数を最上部に100%幅で表示（order/flex で制御）。②**ホーム・POSステップ**：「POSの設定を開く」で admin.shopify.com/store/{handle}/apps/point-of-sale-channel を、「販売チャネル一覧を開く」で settings/channels を新しいタブで開く。loader で storeHandle を取得し Outlet context に渡す。③**設定画面**：破棄・保存ボタンを画面下部に固定フッターで常時表示。左にステータス（保存しました/未保存の変更があります/保存中...等）、右に破棄・保存ボタン。④**パートナー価格**：docs/PARTNER_PRICING_SETUP_STEPS.md を追加。4プラン（lite-3, lite-10, pro-3, pro-10）の設定手順・ハイフン利用・表示名に Lite/Pro と 3/10 を含める前提を記載。⑤**ロケーション数とプラン不一致**：サブスク名から getMaxLocationsFromSubscriptionName で3/10を判定。実際のロケーション数がプランを超える場合は locationPlanMismatch を立て、ホーム・料金プラン以外へのアクセスを /app/plan にリダイレクト。画面上部に案内バナー、料金プラン画面で案内ブロックと「Shopifyでプランを変更する」リンク。⑥**Pro料金**：10ロケーションまで $120/月、11ロケーション目以降 $12/ロケーションに変更（billing.ts・app.plan.tsx・関連ドキュメント）。実装: app._index.tsx, app.tsx, app.settings.tsx, app.plan.tsx, app/utils/billing.ts, docs/PARTNER_PRICING_SETUP_STEPS.md。
- **公開アプリ課金実装（2026-02）**：①**プラン取得**：getShopPlan で currentAppInstallation.activeSubscriptions を取得し、サブスク名から lite/pro を判定。開発ストアは課金なしで plan=pro。②**Billing ユーティリティ**（app/utils/billing.ts）：getPlanFromActiveSubscriptions・getMaxLocationsFromSubscriptionName・reportUsageRecord・createAppSubscription（appSubscriptionCreate：Recurring＋Usage キャップ。Lite $40/7日 trial、Pro $120/14日 trial、Pro 従量 $12/loc）。③**10ロケーション超**：公開・本番・Lite/Pro・locationsCount>10 のとき idempotencyKey 付きで Usage 報告を fire-and-forget。④**料金プランページ**：「このプランを選択する」を form POST→createAppSubscription→confirmationUrl へ redirect。設計: docs/PUBLIC_APP_PLAN_FEATURES_DESIGN.md セクション8。
- **POS出庫確定後処理の他タイル統一・発注希望納品日UI（2026-02-21）**：①**出庫確定後**：確定後にコンディション画面に戻らない・下書きが削除されない事象を解消。他タイル（ロス・発注等）と同様に「確定処理の成功後に必ず下書き削除→モーダル閉じる→画面遷移」が実行されるよう統一。`logInventoryChangeToApi` を try/catch で囲み API 失敗時も後処理（下書き削除・コンディション遷移）を確実に実行。遷移は `submitTransferCore` 内ではなく確定ボタンの呼び出し側で、モーダルを閉じたあとに `onConfirmSuccess` を1回だけ実行。②**発注・希望納品日**：入力欄と日付クイックボタンの間隔が無く右寄せもされていなかったため、出庫の「到着予定日」と同様に `gap="small"`・`justifyContent="end"`・`wrap` を指定して間隔と右寄せを統一。実装: `extensions/stock-transfer-tile/src/ModalOutbound.jsx`、`extensions/stock-transfer-order/src/screens/order/OrderConditions.jsx`。
- **管理画面・調整の改善・在庫変動履歴の返品フィルター統一（2026-02-20）**：①**調整設定CSVに「差分」追加**：調整履歴CSV出力項目に delta（差分＝実数−在庫数）を追加。一括・モーダルCSVの両方で出力。②**調整履歴を「メモ」表示に統一**：一覧リストと商品リストモーダルの情報欄を「理由」→「メモ」に変更。③**調整の商品リストモーダルをCSV設定に連動**：モーダル内テーブルの列を設定の並び・ON/OFFに合わせて表示（明細列＋差分）。④**在庫変動履歴のアクティビティフィルター**：返品が2種（refund・order_cancel）あったのを、仕入と同様に1つの「返品」に統一。選択時は両方を検索対象に展開、URL正規化で旧URLも対応。実装: `app.adjustment.tsx`、`app.settings.tsx`、`app.inventory-info.tsx`。
- **簡易棚卸（調整）機能・調整設定・変動履歴「調整」・商品リストフッター（2026-02-20）**：①**簡易棚卸（調整）**：POS拡張 `stock-transfer-adjustment` を追加（ロス拡張をベースに複製）。コンディションはロケーション・日付・スタッフ・メモのみ（理由なし）。商品リストは在庫数＋実数で、確定時に `adjustInventoryToActual` と `logInventoryChangeToApi(activity: "adjustment")` で変動履歴に記録。履歴は #A0001 形式、キャンセル時は在庫を元の currentQuantity に戻す。②**管理画面**：設定の上タブに「調整設定」を追加し「調整履歴CSV出力項目設定」を配置（棚卸と同UI）。メニューに「調整」を棚卸の直下に配置。`app.adjustment.tsx` で調整履歴一覧・フィルター・商品リストモーダル・CSV出力（商品グループ列なし）。③**変動履歴**：アクティビティに「調整」を追加（`activity: adjustment`）。`inventory-change-log.ts`・`api.log-inventory-change`・`app.inventory-info.tsx` のラベル・フィルターに対応。④**調整タイル**：説明から「（簡易棚卸）」を削除。⑤**デプロイ**：調整拡張の UID をロスと重複しない一意の値に変更（Duplicate UID エラー解消）。発注 OrderConditions の `!!x ?? true` を `!!(x ?? true)` に修正（suspicious-nullish-coalescing 警告解消）。⑥**商品リストフッター**：棚卸の固定フッターに「明細 N」を追加。全商品リスト（入庫・出庫・仕入・発注・ロス・棚卸・調整）でフッター中央に明細を含む表示に統一し、2行以上のときは中央揃え。調整はスキャン・検索で商品追加時は実数=1で追加し、数量ボタンでカウント可能に。実装: `extensions/stock-transfer-adjustment`、`app/routes/app.adjustment.tsx`、`app.settings.tsx`、`app.tsx`、`app.inventory-info.tsx`、`api.log-inventory-change.tsx`、`app/utils/inventory-change-log.ts`、各拡張の FixedFooterNavBar・商品リストフッター、`docs/SIMPLE_STOCKTAKE_ADJUSTMENT_FEASIBILITY.md`。
- **入庫メモ1回追記・予定外表示フォールバック（2026-02-20）**：①**入庫メモを1回追記に変更**：これまで「1回目：予定外ブロック」「2回目：在庫調整履歴ブロック」の2回追記していたが、2回目の失敗で在庫調整履歴がメモに残らない事象を防ぐため、在庫の受入・調整をすべて実行したあと、**「予定外＋予定超過＋メモ＋在庫調整履歴」を1本にまとめて1回だけ**追記するよう変更。②**予定外形式B(旧)のオプション表示フォールバック**：メモが形式B(旧)（行に「オプション:」が無く、タイトルに「 / 」でオプションが含まれる）の場合、管理画面でタイトルを「商品名」と「オプション」に分離して表示。過去の確定分もオプション列に表示可能。③**要因ドキュメント**：`docs/INBOUND_NOTE_FORMATS_AND_CAUSES.md` にメモ形式差・在庫調整履歴の有無・二重記載の要因を追記。実装: InboundListScreen.jsx、app.history.tsx、INBOUND_NOTE_FORMATS_AND_CAUSES.md。
- **入出庫・仕入・棚卸の予定外対応と予定外表示修正（2026-02-20）**：①**入出庫履歴の予定外リスト**：入庫拡張のメモ形式（「数量: X」）でもパースして表示するよう対応。形式Bの正規表現で末尾「, 数量: N」を必須にし、商品名に「, SKU: xxx, 数量: 2」が混入しないよう修正。入庫拡張（inboundApi.js）のメモにオプション・JANを出力するよう変更し、管理画面でJAN・オプションを表示可能に。②**仕入履歴の予定外反映**：未処理からの入庫確定時に、POSで予定（lines）・予定外（extras）に isExtra を付与して保存。管理画面で一覧に「（予定外: N件）」、モーダルで「通常」「予定外（N件）」ブロック分け表示、CSVに種別列を追加。予定外保存時に option1〜option3 を通すよう変更。③**棚卸：予定外棚卸許可設定**：設定の棚卸設定タブに「予定外棚卸許可」（左：タイトル＋説明、右：許可/不許可ラジオ）を棚卸履歴CSV出力項目設定の上に追加。不許可時は棚卸アプリで予定外商品の追加をブロックしトーストで案内。④**予定外表示の不具合修正**：入出庫の形式Bでタイトルに数量が入る問題を正規表現修正で解消。実装: app.history.tsx、inboundApi.js、PurchaseHistoryList.jsx、app.settings.tsx、InventoryCountList.jsx、app.purchase.tsx、app.order.tsx。
- **POS出庫：確定後のコンディション画面遷移・下書きリセット修正（2026-02-20）**：アプリタイルで出庫確定後に「商品リストから戻らず、モーダルを閉じて開き直すと自動保存内容が復元される」事象を修正。①**遷移**：確定後は `onBack()`（nav.pop）に頼らず、`onConfirmSuccess` で `nav.reset(SCREENS.OUTBOUND_COND)` を実行しコンディション画面へ強制遷移。②**下書きクリア**：コンディション下書き（OUTBOUND_CONDITIONS_DRAFT_KEY）は `storage.delete` に加え `storage.set(KEY, {})` で空オブジェクトを上書きし、delete 失敗時や反映遅延時も復元されないようにした。新規確定・編集（同ID）確定・配送追加確定の全後処理で適用。実装: `extensions/stock-transfer-tile/src/ModalOutbound.jsx`。
- **在庫変動履歴：備考クリア・API検索窓15分拡張・救済API・要因ドキュメント（2026-02-19）**：①入庫なのに備考「変動数は直前ログが…」が残る問題：api/log-inventory-change で admin_webhook を既知アクティビティに上書きする際に note を null にクリアするよう修正。②特定店舗の入庫がすべて「管理」になる問題：admin_webhook 検索の recentFrom を「現在から最大15分前」まで遡るよう拡張（API が数分遅れても既存行を拾って入庫に上書き）。③既存データ救済：POST /api/reclassify-change-history で「管理」→入庫等の一括振り直し・備考クリアが可能。要因・恒久対策・救済手順は docs/INVENTORY_HISTORY_ISSUES_20260219.md。実装: api.log-inventory-change.tsx、api.reclassify-change-history.tsx（新規）。
- **棚卸：履歴IDモーダルの商品グループ進捗カウント修正（2026-02-18）**：「商品グループごとの進捗: X/Yグループ完了」のXが常にY表示になっていた不具合を修正。itemsByGroup.size ではなく completedGroupsMap から完了グループ数を算出するよう変更。実装: app.inventory-count.tsx。
- **棚卸：まとめて表示の安定化（2026-02-17）**：①まとめて表示のループ前に readProductGroups() を1回だけ実行し、cachedProductGroups として全 fetchProductsByGroups に渡す（全グループが同じスナップショットを参照して初回から安定表示）。②stocktakeApi の fetchProductsByGroups に cachedProductGroups オプションを追加。③未完了グループで商品0件の場合、約1秒待機して1回だけリトライ。④要因ドキュメントに「グループごとで開いたあとだと表示される理由」「まとめて表示で不備なく表示するためのコード改善」を追記。実装: InventoryCountList.jsx, stocktakeApi.js, docs/STOCKTAKE_MULTIPLE_GROUPS_PRODUCT_LIST_CAUSE.md。
- **棚卸：CSVグループで履歴の数量母数・商品リスト表示対応（2026-02-17）**：CSVから作成したグループで、管理画面・アプリタイルの履歴一覧に数量母数が出ない・モーダルで商品リストが出ない事象に対応。get_incomplete_group_products にパターン1bを追加（collectionIds も inventoryItemIds も無いが skus がある場合、resolveSkusToInventoryItemIds で ID 解決してから商品・在庫を取得）。商品検索・コレクションから作成した場合は同様の要因にならない。要因・対策は `docs/STOCKTAKE_CSV_GROUP_HISTORY_QUANTITY_CAUSE.md`。実装: `app.inventory-count.tsx`。
- **在庫変動履歴：OrderPendingLocation/RefundPendingLocation の locationId="" 検索対応・残存リスク整理（2026-02-17）**：オンライン受注直後に「管理」のまま反映されない事象の要因として、OrderPendingLocation が `locationId=""` で登録されているのに検索で `.filter(Boolean)` により `""` が除かれマッチしなかったことを特定。orderLocCands から `.filter(Boolean)` を削除し `locationId=""` を検索に含めるよう修正（3箇所）。RefundPendingLocation は locCands に `""` を追加し、マッチ時に locationId を保持して deleteMany で使用するよう統一。要因: `docs/INVENTORY_ACTIVITY_MANAGEMENT_CAUSE_20260217.md`。残存リスク一覧: `docs/INVENTORY_REFLECTION_REMAINING_RISKS.md`。実装: `webhooks.inventory_levels.update.tsx`。
- **棚卸：まとめて表示の不具合修正・発行時全グループ取得・502対策（2026-02-16）**：①**0/0表示削除**：完了済み時の謎の「0/0」を削除し、件数0のときは「実数 X/Y」のみ表示。②**2つ目以降の商品リスト**：発行時に全選択グループの inventoryItemIds を取得（getInventoryItemIdsForGroup：既存がなければコレクション/SKUから取得）して inventoryItemIdsByGroup に保存。POS 側で ID 正規化・キー照合を追加し、まとめて表示で全グループの商品リストが読めるようにする。③**502対策**：発行時の商品ID取得に22秒の時間予算を設け、グループごとに try/catch して platform の30秒タイムアウトを避ける。要因・対策は `docs/STOCKTAKE_MULTIPLE_GROUPS_PRODUCT_LIST_CAUSE.md`。実装: `app.inventory-count.tsx`、`extensions/stock-transfer-stocktake`（InventoryCountList.jsx, stocktakeApi.js）。
- **在庫変動履歴：OrderPendingLocation に locationId・fulfillments ループで履行ごと登録（2026-02-16）**：同一注文で同一商品が複数ロケーションから出荷されるケースに対応。①OrderPendingLocation に `locationId` を追加（ユニーク・インデックス変更、マイグレーション 20260216000000）。②orders/updated の fulfillments あり時、全履行をループして各履行の location_id と line_items（variant_id, quantity）を収集し、(item, location) 単位で quantity を集約。③各 (item, location) で既存 order_sales がなければ admin_webhook を order_sales に救済、または OrderPendingLocation を upsert（locationId 付き）。処理前にこの注文の OrderPendingLocation を一括削除してから今回分のみ登録。inventory_levels/update のマッチ・削除にも locationId を追加。実装: `webhooks.orders.updated.tsx`、`webhooks.inventory_levels.update.tsx`、`prisma/schema.prisma`。
- **出庫商品リストの配送情報モーダル：arrivalQuickDays 未定義エラー修正（2026-02-15）**：出庫の商品リスト画面で「配送情報」を開くと「Can't find variable: arrivalQuickDays」が発生する不具合を修正。OutboundList 内に arrivalQuickDays の useMemo を追加。実装: `extensions/stock-transfer-tile/src/ModalOutbound.jsx`。
- **在庫高日次Cron：オフライントークン自動リフレッシュ（2026-02-11）**: 管理画面を閉じたあと Cron 実行で「Invalid API key or access token」になる現象に対応。**原因**：有効期限付きオフライントークン（約1時間で期限切れ）のため、管理画面を閉じているとトークンが更新されず Cron が失敗する。**対応**：`/api/inventory-snapshot-daily` で、各ショップ処理前に「期限切れまたはまもなく期限切れならリフレッシュトークンで更新」する `refreshOfflineSessionIfNeeded` を実行。Cron が毎日動いていれば開き直し不要で日次スナップショットが保存される。ドキュメント：`docs/INVENTORY_INFO_SNAPSHOT_AND_HISTORY_DATES.md` に「管理画面を閉じたあと Cron でエラーになる理由」を追記。
- **在庫高の本日集計の自動保存と保存時間表示（2026-02-11）**: ①**自動保存機能**: 在庫高画面で今日の日付を選択した際、スナップショットが存在しない場合は自動的にリアルタイムで在庫情報を取得してスナップショットを保存。初回表示時にバックグラウンドで保存処理を実行し、エラーが発生しても表示は続行。②**保存時間の表示**: スナップショットに`updatedAt`フィールドを追加し、保存時に現在時刻（ISO文字列）を設定。テーブルの最下部に「保存時間：YYYY/MM/DD HH:MM」形式で表示（今日のスナップショットが存在する場合のみ）。ショップのタイムゾーンに基づいて表示。③**Cron実行時の更新**: 夜のCronで実行された際も`updatedAt`が更新されるように実装。23時の実行時は今日のスナップショットを更新し、0時の実行時は前日のスナップショットを保存。実装: `app/utils/inventory-snapshot.ts`（`DailyInventorySnapshot`型に`updatedAt`追加、`saveSnapshotsForDate`で`updatedAt`設定）、`app/routes/app.inventory-info.tsx`（loaderで自動保存処理、actionで「本日集計」ボタン処理、UIで保存時間表示）。
- **在庫変動履歴のエラーハンドリング改善（2026-02-11）**: ①**タイムアウト対策**: 在庫変動履歴の取得処理（データベースクエリ）に30秒のタイムアウトを追加。`Promise.race`を使用してタイムアウトを実装し、タイムアウト時はエラーログを出力して処理を続行。②**エラーハンドリングの改善**: loader全体のエラーハンドリングを改善し、エラー発生時もJSONレスポンスを返すように変更。エラー発生時は空データを返して画面が表示されるように修正（`responseBytes=29`の問題を解決）。③**エラーログの詳細化**: エラーメッセージとスタックトレースをログに記録。タイムアウトエラーの場合は特別なログを出力。実装: `app/routes/app.inventory-info.tsx`（データベースクエリにタイムアウト処理、loader全体のエラーハンドリング改善、エラーログの詳細化）。
- **在庫変動履歴の二重記録防止とオンラインストア対応の改善（2026-02-11）**: ①**検索ロジックの改善**: `inventory_levels/update` webhookの検索ロジックを改善。タイムウィンドウを10分→30分に拡大し、10分以内に見つからない場合は30分前まで再検索。`orders.updated`や`refunds/create`で保存されたログを確実に検出できるように改善。②**オンラインストア対応**: `orders.updated` webhookで`fulfillment.location_id`がnullの場合の処理を追加。GraphQL APIで注文のデフォルトロケーションを取得するように修正。オンラインストアでも`order_sales`ログが作成されるように改善。③**デバッグログの強化**: 検索条件と結果を詳細に出力。実際に存在するログも確認して出力し、問題の原因を特定しやすくする。④**コードの重複修正**: 重複していた`if (recentNonAdminLog)`ブロックを削除。実装: `app/routes/webhooks.inventory_levels.update.tsx`（検索ロジック改善、デバッグログ強化）、`app/routes/webhooks.orders.updated.tsx`（オンラインストア対応）。
- **在庫変動履歴の売上・返品判定・変動数・二重防止の改善（2026-02-11）**: ①**OrderPendingLocation**：受注直後は FulfillmentOrder.assignedLocation が null のため `orders/updated` でロケーションが取れず「管理」のままになる問題に対応。`OrderPendingLocation` テーブル（prisma/schema.prisma、マイグレーション `20260211000000_add_order_pending_location`）を追加。ロケーションが取れない場合は line_items を一時保存し、`inventory_levels/update` で同一商品・時刻が近い保留注文と突き合わせて `order_sales` で保存。②**救済**：`inventory_levels/update` が先に届いて admin_webhook で保存された場合、後から届いた `orders/updated` で直近の admin_webhook を検索し `order_sales` に上書き（ロケーションなし時）。③**FLOW 等の別イベント**：既存ログの quantityAfter と今回の available が異なる場合は別イベントとみなし新規「管理」行を作成。④**POS 二重防止**：`api/log-inventory-change` の recentTo を「ts+5分」と「現在+2分」の遅い方に拡大。既存の order_sales/refund が同一 item・location・時間にいる場合は新規作成せず更新。⑤**返品**：`refunds/create` の searchTo を「返品作成+5分」と「現在+2分」の遅い方に拡大。⑥**変動数**：売上はオーダー数量を変動数に反映。`inventory_levels/update` で OrderPendingLocation マッチ時は `delta = -pendingOrder.quantity`。`orders/updated` で order_sales に更新する際は `delta = -(lineItem.quantity)` で統一。実装: `webhooks.inventory_levels.update.tsx`、`webhooks.orders.updated.tsx`、`webhooks.refunds.create.tsx`、`api.log-inventory-change.tsx`。
- **在庫変動履歴の売上・返品：受注時優先・到着順非依存・POS救済（2026-02-12）**: ①**受注時（fulfillments=0）**で常に OrderPendingLocation を登録（ロケーションの有無にかかわらず）。後から届く inventory_levels/update がマッチして order_sales＋変動数で記録。②**配送完了時（fulfillments あり）**は、この注文で order_sales が1件でも既にあれば救済をスキップ（オンラインは受注時で反映済みのため）。③fulfillments ありで admin_webhook がまだ無い場合（POS で orders/updated が先に届く等）は OrderPendingLocation に登録し、後から inventory_levels/update でマッチ。④admin_webhook を order_sales に更新した際は該当 OrderPendingLocation を削除して二重記録防止。⑤**販売可能数と手持ち在庫数は分けない**方針で運用。ドキュメント: `docs/SALES_REFUND_ACTIVITY_AND_WEBHOOK_API_FLOW.md`（届く情報の差・オンライン/POS の扱い・Webhook 到着順）、`docs/SALES_REFUND_VERIFICATION_CHECKLIST.md`（検証チェックリスト）。実装: `webhooks.orders.updated.tsx`。
- **在庫変動履歴のアクティビティ「管理」残り対策（2026-02-12）**: 履歴とRenderログで 18:29（複数明細の5本目だけ救済漏れ）・19:30（同一商品の連続売上2件目が「管理」）の要因を分析。`inventory_levels/update` で admin_webhook を保存する**直前に** OrderPendingLocation を再検索し、登録されていれば order_sales で保存するように変更。レース・連続売上で「管理」が残るケースを軽減。要因分析: `docs/INVENTORY_ACTIVITY_MANAGEMENT_CAUSE_20260212.md`。実装: `webhooks.inventory_levels.update.tsx`。
- **在庫高の日付・本日集計のスマホレイアウト（2026-02-12）**: 実機のアプリブラウザで日付枠が切れる・本日集計ボタンが改行される事象に対応。フィルター白カード・「日付＋本日集計」行・左カラムに `minWidth: 0` / `overflow: hidden` / `flexWrap: nowrap` / `maxWidth: 100%` を付与し、日付とボタンを同一行で表示しはみ出さないように修正。実装: `app.inventory-info.tsx`。
- **在庫変動履歴：既存 admin_webhook を order_sales に更新して二重「管理」防止（2026-02-12）**: OrderPendingLocation にマッチしたとき、新規行を作る前に同一 item/location で「quantityAfter = available + 売上数量」の admin_webhook が時間窓内にないか検索。見つかったらその既存行を order_sales に更新し新規行は作らない（20:11/20:14 型の同一商品で「管理」が2行並ぶ事象を防ぐ）。実装: `webhooks.inventory_levels.update.tsx`。
- **在庫変動履歴：注文編集時の救済で時間窓を updated_at 基準に変更（2026-02-12）**: fulfillments なし（注文編集等）時の救済で、時間窓が注文作成日時（created_at）基準だったため、昔に作成された注文を編集した場合に編集直後の admin_webhook が窓に入らず救済されない問題を修正。searchFrom/searchTo を注文更新日時（updated_at）基準に変更。実装: `webhooks.orders.updated.tsx`。
- **変動一覧下の注釈文言・在庫高の本日集計で全ロケーション表示（2026-02-12）**: ①変動一覧リスト下の注釈を「管理画面からの在庫数量変更：対象SKUとロケーションの変動が初回の場合は変動数が「-」表記になります。」に変更（改行＋「変動数が」を追記）。②本日を選択したときにロケーションが1つしか表示されない不具合を修正。原因は todaySnapshot を .find() で1件だけ使い currentInventory を1件で作っていたため。本日分も .filter(s.date === todayInShopTimezone) で全件取得するように変更。要因・検証は `docs/INVENTORY_INFO_TODAY_SNAPSHOT_ONE_LOCATION.md`。実装: `app.inventory-info.tsx`。
- **Cron 日次スナップショット・在庫変動履歴の改善（2026-02-13）**: ①**Cron 認証**：401 の要因として Web サービスの Environment に `INVENTORY_SNAPSHOT_API_KEY` が必須であることを明文化。②**Cron 最終確定**：既存のスナップショットがあっても上書きするよう変更（スキップ廃止）。③**Cron 並列処理**：複数ショップを同時処理（デフォルト 3、`SNAPSHOT_CONCURRENCY` で 1〜10）。④**在庫変動履歴ページネーション**：5000 件/ページ、前へ/次へ（入出庫履歴と同様 UI）。⑤**在庫変動履歴 CSV**：検索結果全件ダウンロード（最大 5 万件）。⑥**変動一覧注釈**：管理画面からの在庫数量変更の説明＋CSV ダウンロード制限の案内を追加。⑦**ACTIVITY_LABELS** 定数化。実装: `api.inventory-snapshot-daily.tsx`、`app.inventory-info.tsx`。ドキュメント: `docs/CRON_JOB_SETUP_GUIDE.md`。
- **在庫変動：アクティビティ反映の強固化・二重防止・キャンセル戻り（2026-02-13）**: ①**変動数「-」対策**：直前ログの quantityAfter が null のとき同一 item/location で遡って delta 算出。既知アクティビティ行の quantityAfter 更新時に delta が null なら補完。②**直近が admin_webhook のみ**のとき、2 分前〜1 分後の admin_webhook で quantityAfter 一致または null ならその行を更新して新規を作らない（二重防止）。③**knownActivities に purchase_cancel 追加**。④**注文キャンセル**：cancelled_at 時に在庫戻りを order_cancel で記録。既存 admin_webhook を order_cancel に更新して二重防止。⑤**api/log-inventory-change**：同一 activity（入庫・出庫・ロス・棚卸・仕入・仕入キャンセル）の既存行があれば更新して新規 create しない（POS 重複送信対策）。⑥**order_cancel** のラベル「キャンセル戻り」・フィルター・型を追加。実装: `webhooks.inventory_levels.update.tsx`、`webhooks.orders.updated.tsx`、`api.log-inventory-change.tsx`、`app.inventory-info.tsx`、`inventory-change-log.ts`。ドキュメント: `docs/INVENTORY_ACTIVITY_REFLECTION_GUARANTEE.md`、`docs/INVENTORY_POS_DELTA_AND_ACTIVITY_WEBHOOK_ANALYSIS.md`、`docs/INVENTORY_ACTIVITY_MANAGEMENT_CAUSE_20260213.md`。
- **在庫変動：反映漏れ洗い出し・強固化・大量処理チャンク（2026-02-13）**: ①**公式整理**：管理画面 Webhook に変動数が含まれないことを REST InventoryLevel 仕様で整理し、反映漏れ・二重になりうる箇所を全経路で洗い出し（`docs/INVENTORY_WEBHOOK_DELTA_OFFICIAL_AND_REFLECTION_HARDENING.md`）。②**orders/updated**：ロケーション不明時は他ロケーションの admin_webhook を誤更新しないよう救済をスキップ。③**大量在庫処理**：200SKU 以上の一括で API タイムアウトによる「管理」残りを防ぐため、POS の `logInventoryChange.js` を 50 件チャンク送信に変更。実装: `webhooks.orders.updated.tsx`、`extensions/common/logInventoryChange.js`。
- **在庫変動履歴UI：アクティビティラベル・文言改善（2026-02-13）**: ①**ラベル振り分け**：仕入キャンセル→「仕入」、キャンセル戻り→「返品」に表示統一。②**変動後在庫数**：一覧・CSV の「変動後数量」→「変動後在庫数」に文言変更。③**getActivityDisplayLabel**：大文字小文字・空白に強く、order_sales→売上・admin_webhook→管理が確実に表示されるよう堅牢化。未マッピング時は「その他」。④**チャンク送信リトライ**：`logInventoryChange.js` で失敗時に最大 2 回リトライ。⑤**初回管理画面案内**：README に追記。⑥**監視・確認チェック**：INVENTORY_ACTIVITY_REFLECTION_GUARANTEE に追記。⑦**反映漏れ対応状況**：`docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md` を新規・更新。実装: `app.inventory-info.tsx`、`extensions/common/logInventoryChange.js`、README.md。
- **公開/自社デプロイ手順（2026-02-13）**: 公開アプリとカスタムアプリの2種運用のため、①手順ドキュメント `docs/DEPLOY_PUBLIC_AND_INHOUSE.md`（パートナーダッシュボード・CLI の注意と APP_MODE 切り替え）、②`scripts/set-app-mode.js`（APP_MODE の書き換え）、③npm スクリプト `deploy:public` / `deploy:inhouse`（切り替え＋config use＋deploy）を追加。実装: `package.json`、`scripts/set-app-mode.js`。
- **在庫変動履歴のロケーション名修正（別チャットで実装）**: 在庫変動履歴一覧・CSVで「ロケーション」列に正しいロケーション名が表示されるよう修正。**api/log-inventory-change** で `locationName` が未設定または「出庫元」等のラベルのとき、GraphQL（`location(id)`）で実ロケーション名を取得し DB に保存。管理画面の在庫変動履歴タブの一覧・CSV出力の「ロケーション」列で、ID やラベルではなくショップのロケーション名が表示される。実装: `app/routes/api.log-inventory-change.tsx`（`resolveLocationName`、保存時の `resolvedLocationName`）。
- **希望納品日・到着予定日ボタン設定のUI改善（2026-02-11）**: ①**希望納品日の表示箇所**: 発注先マスタと分離し、仕入先マスタと同様に「左：タイトル＋説明／右：白カード」で「希望納品日の使用」を独立ブロックに。右側にラジオ（使用する/使用しない）＋日程ボタンリストを配置。②**日程ボタンのリストUI**: 希望納品日・到着予定日ともに、CSV出力項目設定に似た縦リストに変更（チェック・並び順・**ボタン名**・日数・↑↓）。チェックを外すとリストから削除、並び順は数字入力または上下ボタンで変更。③**ボタン名の編集**: アプリに表示するボタン名を管理画面で編集可能に。`order.desiredDeliveryQuickDayLabels` / `outbound.arrivalQuickDayLabels`（日数→ラベル）を保存。未設定時は日数から自動（7→1週間後、30→1ヶ月後、それ以外→○日後）。④**初期値**: 希望納品日は 1,2,3,7,30 日後（1週間後・1ヶ月後含む）、到着予定日は 1,2 日後。いずれも編集・追加可能。⑤**POSでの表示**: OrderConditions（発注）・ModalOutbound（出庫）でカスタムラベルを参照し、設定したボタン名を表示。実装: `app.settings.tsx`（型・サニタイザー・ヘルパー・UI）、`OrderConditions.jsx`、`ModalOutbound.jsx`。
- **入出庫・仕入・ロス・棚卸のCSV出力項目設定（2026-02-11）**: ①**設定画面**: 入庫設定タブに「入出庫履歴CSV出力項目設定」、仕入設定タブに「仕入履歴CSV出力項目設定」、ロス設定タブに「ロス履歴CSV出力項目設定」、棚卸設定タブに「棚卸履歴CSV出力項目設定」を追加。いずれも発注のCSV出力項目設定と同様のUI（左：タイトル＋説明、右：選択中項目のチェック・並び番号・項目名・上下ボタン、未選択項目の追加、デフォルトに戻す）。②**型・サニタイザー**: `SettingsV1` に `inbound.csvExportColumns` / `purchase.csvExportColumns` / `loss.csvExportColumns` / `inventoryCount.csvExportColumns` を追加。`sanitizeSettings` で各配列を検証し、空の場合はデフォルト並びを代入。③**各履歴画面のCSV連動**: 入出庫（app.history）・仕入（app.purchase）・ロス（app.loss）・棚卸（app.inventory-count）の loader で設定から該当 `csvExportColumns` を取得し、一括・モーダル両方のCSV出力で設定の並び・含める列でヘッダーと行を生成。入出庫は出庫も入庫と同じ設定を共有。棚卸は明細あり/明細なしの両方に対応（明細なしは設定のうち先頭7項目のみ）。実装: `app.settings.tsx`（定数・サニタイザー・4タブのCSV設定UI）、`app.history.tsx` / `app.purchase.tsx` / `app.loss.tsx` / `app.inventory-count.tsx`（loader で設定取得・CSV生成で設定参照）。
- **在庫変動履歴：出庫・入庫の確定処理から確実に api/log-inventory-change を呼ぶよう修正（2026-02-10）**: ①**出庫**: POS「出庫タイル→出庫モーダルで確定」のメインフロー（`submitTransferCore`）では、Transfer 作成後に `logInventoryChangeToApi` を呼んでおらず「管理」のままだったため、Transfer 作成成功直後に `logInventoryChangeToApi`（`activity: outbound_transfer`）を呼ぶ処理を追加（`extensions/stock-transfer-tile/src/ModalOutbound.jsx`）。②**入庫**: 通常受領分（plannedItems / cappedItems）で `receiveShipmentWithFallbackV2` 後に API が呼ばれていなかったため、単一シップメント・複数シップメントの両方で受領後に `logInventoryChangeToApi`（`activity: inbound_transfer`）を呼ぶ処理を追加（`extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx`）。③**棚卸・仕入・ロス**は全確定処理で既に API を呼んでいることをコード上で確認済み。④**ドキュメント**: 「なぜロス以外が管理になるか」「種別を付けるには api/log-inventory-change を各確定処理で呼ぶ」旨を `docs/INVENTORY_CHANGE_ACTIVITY_WHY_MANAGEMENT.md` に新規作成。
- **出庫マルチシップメント挙動の定義**: `docs/OUTBOUND_MULTI_SHIPMENT_BEHAVIOR.md` を作成。出庫リストの「確定する」「下書き保存」「配送準備完了にする」の挙動を明確化。Shopify Admin API 検証に基づき、既存 Transfer へのシップメント追加は `inventoryShipmentCreate`（下書き）または `inventoryShipmentCreateInTransit`（確定）で `movementId` に Transfer ID を渡すことで可能であることを確認。`READY_TO_SHIP` な Transfer の lineItems 更新は `inventoryTransferSetItems` で可能だが、`READY_TO_SHIP` から `DRAFT` への戻しは API がサポートしていないことを明記。UI では「編集」モーダルから「シップメントを確定」を削除し、出庫リストの「確定する」で Transfer またはシップメント全体の確定が行われるように簡素化。
- **POS拡張の4分割**: 出庫・入庫・ロス・棚卸を各1拡張に分割（stock-transfer-tile=出庫のみ `ModalOutbound.jsx`、stock-transfer-inbound=入庫のみ、stock-transfer-loss=ロスのみ・棚卸関連ファイル削除、stock-transfer-stocktake=棚卸のみ・新規作成）。ビルドサイズ対策・単一機能化。4分割後の検証結果は `docs/EXTENSION_VERIFICATION_4SPLIT.md` に記載。
- **出庫メニュー廃止**: タイルを開くと直接「出庫コンディション」画面を表示（MenuScreen を経由しない）。
- **4モーダル コンディション画面フッター**: 左下の「閉じる」「戻る」（機能しない）を「軽量モード」ボタンに変更。ロス・棚卸には `liteMode` / `onToggleLiteMode` のサポートと UI 設定の永続化を追加。出庫はフッター中央に「履歴一覧」ボタンを配置し、スクロール内の履歴ブロックを削除（ロスと同様の構成）。
- **出庫フッターが消える問題の解消**: 履歴一覧・商品リストからコンディションに戻った際にフッターが消えていた要因（Extension の useEffect が screen===OUTBOUND_COND のときに setFooter(null) していた）を削除して解消。
- **タイル名の統一**: 各タイルの heading/subheading を「メイン / サブ」に統一（出庫/在庫処理、入庫/在庫処理、ロス/在庫調整、棚卸/在庫調整）。モーダル内 s-page heading は短い表記（出庫、入庫、ロス、棚卸）。
- **管理画面「POSのアプリ追加」のアプリ名**: 各拡張の shopify.extension.toml の `name` を「出庫 / 在庫処理」「入庫 / 在庫処理」「ロス / 在庫調整」「棚卸 / 在庫調整」に変更。管理画面で古いアプリ名が表示される問題に対し、**`description` も同表記に更新**（stock-transfer-tile / inbound / loss / stocktake の各 shopify.extension.toml）。デプロイ後も表示が変わらない場合は、ダッシュボードのキャッシュや読み取り専用表示の可能性あり。
- **2カラムレイアウトのSP対応**: 入出庫履歴・ロス履歴・棚卸（商品グループ設定、棚卸ID発行、履歴）・設定画面全タブで、PC時は**左：タイトル＋説明 / 右：白カード（フィルターや一覧・フォーム）**の2カラム構成、SP時は右カラムを左カラム下部に回す。flexWrap + flex-basis で折り返し。
- **コレクション全件読み込み**: 250件以上のコレクションを持つショップに対応。ページネーションで全件取得。
- **商品SKU全件読み込み**: 650件以上のSKUを持つショップに対応。商品・バリアントをページネーションで全件取得（250商品/ページ、250バリアント/商品）。
- **アプリ表示件数の入力検証**: 半角数字以外（全角数字・スペース等）の検証と対処。範囲外・不正入力時は「値を確認してください。半角数字で入力をお願いします。」を入力欄下に表示。バックエンドでもサニタイズ。
- **読み込み中表示**: loader実行中に画面上部に「読み込み中…」バナーを表示（棚卸等の重いloader対応）。
- **棚卸リストのページネーション**: コレクション一覧・SKU一覧を1000件/ページで表示。検索・絞り込み結果の先頭1000件を表示し、リスト下部に「前へ」「1-1000 / 全X件」「次へ」を配置。大量データ時のタブ切り替え遅延を解消。
- **コレクション・SKUリストの下線追加**: 各項目の下に1pxの区切り線を追加し、視認性を向上。選択時は緑枠を優先。
- **コレクション商品選択モーダル強化**: 10000SKU超のコレクション対応。API全件取得（ページネーション）、モーダル内に検索枠・選択済みボタン・1000件/ページのページネーションを追加。
- **出庫履歴一覧のレイアウト統一（入庫リストと同型）**: 出庫の「未出庫/出庫済み」履歴カードを入庫の「未入庫/入庫済み」と同じ行単位レイアウトに変更。1行目：出庫ID｜日付、5行目：状態｜数量（`justifyContent="space-between"`）。配送準備完了時は右端に「編集」ボタン。差の説明は `docs/INBOUND_VS_OUTBOUND_LIST_LAYOUT.md` に記載。
- **出庫履歴の「状態｜数量」行の改行防止**: 状態と数量の行に `flexWrap: "nowrap"` を指定し、数量を `s-box`（`flexShrink: 0`）で囲んで改行しないように修正。ModalOutbound.jsx と OutboundHistoryScreens.jsx の両方に適用。
- **出庫履歴の「未確定：1」表示対応**: API が `shipments` を配列・nodes・edges・単体オブジェクトのいずれで返すか正規化し、処理済みでない配送が1件だけのときも「（未確定：1）」が表示されるように修正。
- **配送リストの「キャンセル」ボタン**: タップで確認モーダル（「この出庫（Transfer）をキャンセルします。よろしいですか？」）を表示し、モーダル内の「キャンセルする」で実行。商品リスト（OutboundHistoryDetail）のキャンセルと同様のフローに統一。
- **出庫履歴一覧から詳細を開いたときのフッター**: 履歴一覧で Transfer をタップして詳細を開く際に `historyFromShipmentSelection: false` を設定。これにより詳細フッターに「戻る」「編集」「キャンセル」が表示され、左に戻るボタンがなくなる問題を解消。
- **Transfer の lineItems を仮想行として表示（2026-02）**: Transfer が READY_TO_SHIP かつ lineItems を持つ場合、シップメントリストの**先頭**に「発送準備完了」相当の仮想行を追加。管理画面の「発送準備完了」ブロック（Shipment ID なし）と同一表示にする。仮想行のラベルは **#T0127-L**（L = Line items）、実 Shipment は **#T0127-1, #T0127-2...** とし、管理画面のシップメント ID と重複しない形式に統一。
- **仮想行タップ時の商品リスト（2026-02）**: 仮想行をタップしたときは **Transfer の lineItems のみ**を表示（Shipment ID が付与されていない商品リストのみ）。下書き・処理中の Shipment の商品は含めず、`loadDetail_` で仮想行選択時は `d.lineItems`（fetchInventoryTransferDetailForHistory の Transfer lineItems）のみで items を構築。
- **複数シップメント追加・編集時の確定モーダル（2026-02）**: ③複数シップメント「追加」および ②④複数シップメント「編集」時は、確定モーダルを**「確定する」「下書き保存」の2種のみ**に変更。「配送準備完了にする」は非表示。詳細は `docs/OUTBOUND_CONFIRM_FLOWS.md` を参照。
- **出庫リストに「配送情報」ボタン・モーダル（2026-02）**: OutboundList ヘッダーに「軽量」「在庫更新」に続けて**「配送情報」**ボタンを追加。タップでモーダルを開き、コンディション画面と同様の入力（配送業者・配送番号・到着予定日、1日後/2日後/クリア）が可能。複数シップメント追加時など、2つ目以降の配送情報をアプリ内で入力できる。
- **「在庫再取得」→「在庫更新」に名称変更（2026-02）**: 出庫・入庫・ロス・棚卸の各リスト画面で、ヘッダーボタン表記を「在庫再取得」から**「在庫更新」**に統一。対象: ModalOutbound.jsx, OutboundListScreen.jsx, Modal.jsx, Screens.jsx, Screens_part2.jsx, Modal_tmp.jsx, InventoryCountList.jsx。
- **入庫の REFERENCE 整合（2026-02）**: 入庫専用拡張（stock-transfer-inbound）を Modal_REFERENCE.jsx の入庫部分と揃える対応を実施。**表示・UI**: 商品画像を inboundApi の fetchInventoryShipmentEnriched で includeImages に応じたクエリに変更し画像表示を有効化。InboundList ヘッダーの配送情報（配送業者・配送番号・予定日）を REFERENCE と同様に常時3行表示に変更。**確定処理・状態**: InboundShipmentSelection で selectedOriginLocationId 設定、確定前メモの overForLog に sku、receiveConfirm の readOnly/二重送信防止・複数シップメント・予定外出庫元マイナス・capped 超過の extraDeltasMerged・確定後メモ（在庫調整履歴）・onAfterReceive 条件を REFERENCE と同一に実装。**遷移・表示**: 確定後の振り分け（完了時 INBOUND_COND＋inbound クリア、未完了時 INBOUND_SHIPMENT_SELECTION＋シップメントのみクリア）、transferForShipment の算出（pendingTransfers から readOnly/originLocationId/ヘッダー表示を優先）、listLimit を appState?.outbound?.settings?.inbound?.listInitialLimit に統一、appendInventoryTransferNote_ に processLogCallback を渡す。**モーダル**: 確定モーダルの「一部入庫」「確定する」に onPress を追加（REFERENCE 互換）。警告エリアの「確認しました」は現行の理由＋メモ＋一方向 ack を維持（意図的）。**監査ログ**: appendInboundAuditLog の extras を確定後実際に反映した extraDeltasMerged から組み立てるよう変更。差分一覧・方針は `docs/INBOUND_REFERENCE_DIFF_ITEMS.md` に記載。
- **商品リストヘッダー・再読込統一・配送一覧フッター（2026-02）**: **① 商品リストヘッダー**: 検索枠以外のボタン（画像表示・全入庫・リセット等）を上下中央配置に変更。入庫 InboundListScreen のヘッダー行を `alignItems="center"` に変更（出庫履歴商品リストは既に中央配置）。**② ボタン表記統一**: 「再取得」と「再読込」の混在を解消し、全拡張で**「再読込」**に統一。ローディング表記は「取得中...」→**「読込中...」**に統一。対象：出庫（ModalOutbound.jsx）、入庫（InboundListScreen.jsx, InboundShipmentSelection.jsx, Modal.jsx）、ロス（LossConditions.jsx, LossHistoryList.jsx）、棚卸（InventoryCountConditions.jsx, InventoryCountProductGroupSelection.jsx）。**③ 配送一覧フッター**: 出庫の配送一覧（OutboundShipmentSelection）のフッターを**左：戻る、中央：キャンセル、右：再読込**に変更。キャンセル不可（TRANSFERRED/CANCELED）時はキャンセルボタンを無効化（グレーアウト）。キャンセル可時はタップで確認モーダル（「この出庫をキャンセルします。よろしいですか？」＋戻る／キャンセルする）を表示し、履歴商品リストのキャンセルモーダルと同じフローでキャンセル処理（inventoryTransferCancelSafe＋在庫を出庫元に戻す＋メモ追記）を実行。
- **入庫：確定済み時の検索・数量グレーアウト・画像表示は有効（2026-02）**: 確定済み（readOnly）の InboundList で、検索枠と数量ボタン（−／数値／＋）をグレーアウト（disabled＋tone="subdued"）。画像表示トグルは確定済みでも**グレーアウトせず機能させる**（readOnly の影響から除外）。InboundUiParts.jsx の QtyControlCompact_3Buttons に disabled 対応、renderInboundShipmentItems_／InboundAddedLineRow に readOnly を渡して数量コントロールを無効化。
- **出庫履歴商品リスト：ヘッダーボタン並び・表記（2026-02）**: ヘッダー右側のボタン並びを**画像表示 → 在庫更新 → 複製**に統一。画像表示ボタンは「画像表示」のみ表示（ON/OFF表記なし）。下書き複製ボタンは**「複製」**のみ表示。
- **ロス・入庫・読み込み表示のUI統一（2026-02）**:
  - **ロス**: ①コンディション画面のフッターで、ボタン上のロケーション・スタッフ・日付/理由のサマリー行を非表示。②商品リストのヘッダーを「ロス登録」「ロケーション：」「日付：」「理由：」に変更。③履歴商品リストのフッター（ボタン上）を**左：ステータス（バッジ）／右：合計：N（商品リストの数量合計）**に変更。④画像表示ON/OFFが商品リストに反映されていなかった問題を修正：LossScreen から LossProductList に `liteMode` / `onToggleLiteMode` を渡し、親の設定を優先。⑤ロス商品リストのヘッダーで、左のステータス文領域の**右寄せ上下中央**に「画像表示」ボタンを設置（リセットは右端に分離）。
  - **入庫**: ①商品リストのフッターにステータスバッジを追加（履歴含む）。②バッジはボタン上ではなく、中央の「予定0/入庫3」の**左**に表示。③商品リストのステータスがトランスファー一覧のステータスを引き継ぐよう修正：`inbound.selectedTransferStatus` および `transferForShipment?.status` を一覧と同じ `STATUS_LABEL`（下書き・配送準備完了・処理中・進行中・入庫・入庫済み・キャンセル・その他）で表示。
  - **読み込み表示の統一**: 画面上の「取込中...」「読込中...」「商品を読み込み中...」「検索中...」「取得中...」等を全て**「読み込み中...」**に統一。ボタン**内**のラベル（再読込ボタン・読込ボタン等のローディング時）は**「読込中...」**に統一。
  - **出庫の商品リスト「読み込み中...」**: 出庫履歴詳細（OutboundHistoryDetail）の商品リストで、読み込み中が領域左上に空白なしで表示され直下に下線が出ていた問題を修正。他商品リストと同様、`detailLoading` 時は早期 return で `<s-box padding="base">読み込み中...</s-box>` のみ表示（下線なし）。
- **入庫・棚卸のまとめて表示UI改善・棚卸下書き修正（2026-02）**:
  - **入庫複数シップメント・まとめて表示**: ①処理済みシップメントの商品リストの数量ボタンをグレーアウト（per-shipment readOnly）。②シップメントタイトル行を右寄せにステータスバッジ（入庫済み/未入庫）を表示。③ステータスバッジの横に件数（〇件）を表示。
  - **入庫複数シップメント・シップメントごと表示**: 処理済みの商品リストで検索枠と数量ボタン（全入庫・リセット・検索候補の数量/追加）をグレーアウト。検索枠に `opacity: 0.6`、InboundCandidateRow に `readOnly` を渡して disabled＋tone="subdued"。
  - **棚卸複数商品グループ・まとめて表示**: ①商品グループタイトル右のステータスを `s-badge` 化（完了済み/未完了）。②件数の括弧を削除（`(3/5)` → `3/5`、`(5件)` → `5件`）。
  - **棚卸自動下書き・復元の不具合修正**: 複数商品グループ・単一商品グループともに下書きが動作しなかった要因を解消。①Storage API 戻り値のハンドリング（`got?.[key] ?? got` で wrapped 形式に対応、入庫と同様）。②countId/locationId の GID 形式差異に対応（正規化して比較）。③`currentGroupId` の重複宣言を削除。
  - **棚卸複数商品グループの下書きを商品グループIDごとに連動（2026-02）**: 商品グループリストから1つだけ表示して自動保存すると全グループが同じリストで復元されていた不具合を修正。下書きキー判定を「表示中のグループ数」ではなく「棚卸IDが持つグループ数」（`count.productGroupIds.length > 1`）に変更。複数グループの棚卸IDは常にグループIDごとのキーで保存・復元し、まとめて表示とグループごと表示が連動。単一商品グループの棚卸IDは従来どおりレガシーキーのみで影響なし。
  - **ロス商品リストヘッダー**: 画像表示とリセットボタンを2つとも右寄せに調整（`justifyContent="end"`）。
  - **検索からの商品追加トースト**: 棚卸・入庫のトースト文言を出庫ベースに統一（「〇〇 を追加しました（+N）」形式）。
- **POS画像表示ON/OFFの設置箇所一覧・棚卸連動・ロス履歴（2026-02）**:
  - **設置箇所ドキュメント**: 出庫・入庫・ロス・棚卸で画像表示を設置している画面・箇所を一覧化。`docs/POS_IMAGE_DISPLAY_PLACEMENT.md` に記載。各機能のコンディション（フッター左／中央）、商品リスト（ヘッダー右）、履歴一覧・履歴詳細の設置箇所を表で整理。
  - **棚卸の画像表示引き継ぎ**: コンディション画面と商品リストで画像表示ON/OFFが引き継がれていなかった問題を修正。StocktakeScreen から InventoryCountList に `liteMode` / `onToggleLiteMode` を渡し、商品リストでは親の設定を優先（ロスと同様）。単一拡張内で連動。
  - **ロス履歴の画像表示**: 履歴一覧のフッター中央に「画像表示:ON/OFF」ボタンを追加（出庫履歴一覧と同様）。履歴詳細のヘッダー右に「画像表示」ボタンを追加（商品リストヘッダーと同様）。LossScreen から LossHistoryList に `liteMode` / `onToggleLiteMode` を渡し、ロス内で連動。
- **管理画面：入出庫履歴モーダルを棚卸UIに寄せた表示（2026-02）**: Action の戻り値に `groupedLineItems`（配送単位のグループ配列）を追加。モーダル上部に進捗状況を情報欄最下部で表示（各配送の入庫済み/未入庫・予定外入庫件数）。モーダル本文は配送ごとのブロック表示（各ブロックにタイトル＋明細テーブル、商品0件は「この配送には商品がありません」）。CSVは従来どおり `lineItems` のフラット形式を維持。
- **管理画面：棚卸モーダルの進捗・ブロック・予定外（2026-02）**: 進捗状況を情報欄の最下部に移動（入出庫と同様）。単一グループ時も複数と同じブロック＋背景色で表示。予定外は各グループのテーブルから分離し、一覧最後に「予定外（N件）」ブロックとして表示（入出庫の予定外入庫ブロックと同様）。
- **管理画面：ステータスをバッジ表示に統一（2026-02）**: 入出庫・ロス・棚卸の一覧およびモーダルで、ステータスをピル型バッジ（完了系=緑、キャンセル系=グレー/赤、進行中=青等）で表示。管理画面でもアプリと同様のバッチ表示を実装。
- **POS 棚卸アプリの読み込み速度を入庫並みに最適化（2026-02）**: 棚卸タイルの「一覧の数量表示」と「商品リスト表示」が遅かった要因に対応。①商品リストの在庫取得をバッチ並列化（15件ずつ Promise.all）し、返り値に `currentQuantity` を付与。②商品リスト画面で在庫の二重取得を廃止（fetch 1回で表示まで完結）。③商品グループ名の取得で `readProductGroups` を 60秒 TTL でキャッシュ。④一覧の未完了グループ取得を最大3並列で実行。詳細・要因分析は `docs/POS_STOCKTAKE_SLOWNESS_ANALYSIS.md` に記載。実装: stocktakeApi.js, InventoryCountList.jsx, InventoryCountConditions.jsx。
- **ロケーション切り替え（出庫のみ実装済み・他機能は将来対応）**: 2026-02時点で **出庫** のみ画面上部「出庫元」「宛先」の右に「変更」ボタンを設置し、ロケーション切り替えが可能（`ModalOutbound.jsx`）。**2026-02追記**: モーダルから **インライン展開** に変更。ボタン押下で同一画面内に検索窓とロケーションリストを展開（到着時刻・配送業者変更と同様）。「変更」ボタンは展開中「閉じる」に切り替わる。ロス・入庫・棚卸については、POSセッションロケーションを利用する従来仕様を維持しつつ **将来的な実装候補として管理**（タイル上部のボタンは非表示に戻す）。必要となる追加作業（管理画面のロケーション設定との連携、各処理フローでのロケーション ID 受け渡しの再設計）は `docs/FUTURE_LOCATION_SWITCH_NOTES.md` にまとめた。
- **出庫「確定する」で常に処理中（2026-02-14）**: 出庫モーダルで「確定する」を押したときに、追跡情報の有無にかかわらず常に Shipment を IN_TRANSIT で作成するよう変更。以前は追跡ありの場合のみ「処理中」になり、追跡なしだと「配送準備完了」のままだった。実装: `ModalOutbound.jsx` の `submitTransferCore`。
- **在庫変動履歴：履歴を意図通りに扱うための修正（2026-02-16）**: ①救済時の update で idempotencyKey を変更しない（orders/updated・refunds/create・inventory_levels/update）。P2002 で救済失敗する残りを防止。②inventory_levels/update の create で P2002（idempotencyKey 重複）をキャッチして 200 を返す。③OrderPendingLocation/RefundPendingLocation マッチ時、quantityAfter === available の既存 admin_webhook も order_sales/refund に更新（二重行防止）。④OrderPendingLocation 待機・再検索を 2 回→3 回（約 7.5 秒）に増加。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md` に待機一覧・完全化の修正一覧を追加。
- **在庫変動履歴の二重防止：Webhook 時間窓60秒（2026-02-14）**: `inventory_levels/update` で既存の既知アクティビティ行（出庫・入庫等）の quantityAfter を更新する時間窓を 2 分から **60 秒**に短縮。新規「管理」行を作らず既存行を更新する二重防止の精度を向上。実装: `webhooks.inventory_levels.update.tsx`。
- **在庫高表示文言の変更（2026-02-14）**: ①Cron による過去日付スナップショットの説明文を削除。②スナップショット未存在時を「〇〇の在庫高データが見つかりませんでした。」に変更し、日付表示を YYYY/MM/DD に統一。実装: `app.inventory-info.tsx`。
- **在庫変動履歴で「仕入-」を「仕入」に表示統一（2026-02-14）**: 仕入キャンセル（purchase_cancel）の表示を「仕入-」から「仕入」に変更。実装: `app.inventory-info.tsx`。
- **ロス理由ボタンを右寄せに統一（2026-02-14）**: ロス登録の理由選択ボタンを、希望納品日・到着予定日ボタンと同様の右寄せ・折り返しレイアウトに変更。実装: `LossConditions.jsx`。
- **在庫変動履歴：CSV出力・オンライン売上完全反映（2026-02-14）**: ①**CSV出力**：在庫変動履歴の「CSV出力」ボタンで別タブに送る際、`form.action` に `location.search` を含めるよう修正。pathname のみだとショップ情報が渡らずドメイン入力画面になっていたため、同一URL（クエリ含む）で送信しスムーズにダウンロード可能に。実装: `app.inventory-info.tsx`。②**OrderPendingLocation 先登録**：orders/updated の fulfillments なし時、注文ロケーション取得（GraphQL）の**前**に line_items 分の OrderPendingLocation を登録するよう処理順を変更。inventory_levels/update が先に届いてもマッチしやすくする。実装: `webhooks.orders.updated.tsx`。③**待機＋再検索**：inventory_levels/update で「管理」で保存する直前に OrderPendingLocation が見つからない場合、2.5 秒待機してから最大 2 回再検索（計最大約 5 秒）。オンライン受注で inventory_levels/update が orders/updated より先に届いても、売上として確実に記録する。実装: `webhooks.inventory_levels.update.tsx`。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md`。
- **返品を売上と同様に処理：RefundPendingLocation・GraphQLフォールバック（2026-02-14）**: ①**RefundPendingLocation**：売上の OrderPendingLocation と同様に、返品用の一時テーブルを追加。refunds/create で返品ログ作成前に登録し、inventory_levels/update が先に届いた場合にマッチして「返品」で記録。②**line_item 検索失敗時のフォールバック**：order の lineItems で line_item_id が見つからない場合、GraphQL Refund API（`refund(id)` の `refundLineItems.edges[].node`）で quantity・location を突き合わせて inventory_item_id を取得。③**inventory_levels/update**：delta>0（在庫増）時に RefundPendingLocation を検索し、マッチすれば refund として記録。保存直前再検索・待機＋再検索・既存 admin_webhook→refund 更新で二重防止。④**キャンセル（order_cancel）**：既存実装を確認し、fulfillments と line_items からロケーション・バリアントが取得できており問題なしと確認。実装: `webhooks.refunds.create.tsx`、`webhooks.inventory_levels.update.tsx`、`prisma/schema.prisma`、マイグレーション `20260214000000_add_refund_pending_location`。
- **admin_webhook 未検出時リトライ 30 秒を全経路に適用（2026-02-15）**: 共通モジュール `admin-webhook-retry.ts` を作成し、売上・返品・入庫・出庫・ロス・棚卸・仕入の全アクティビティに 2.5 秒×12 回＝最大 30 秒の待機＋再検索を適用。①api/log-inventory-change、②webhooks.orders.updated（3箇所）、③webhooks.refunds.create。見つかり次第抜けて短い応答で返る。実装: `app/utils/admin-webhook-retry.ts`、`api.log-inventory-change.tsx`、`webhooks.orders.updated.tsx`、`webhooks.refunds.create.tsx`。ドキュメント: `docs/INVENTORY_REFLECTION_STATUS_AND_REMEDIATION.md`。
- **在庫変動履歴フィルターで「仕入」を1つに統一（2026-02-15）**: 仕入（purchase_entry）と仕入キャンセル（purchase_cancel）を同じ「仕入」として扱うため、フィルターの選択肢を「仕入」1つにまとめた。選択時は両方のアクティビティを対象に検索。実装: `app.inventory-info.tsx`。
- **出庫UI：ロケーション選択・到着時刻のボタン統一（2026-02）**: ①ロケーション選択をモーダルから **インライン展開** に変更。「変更」ボタン押下で検索窓＋スクロール可能なリストを同一画面内に表示。②「閉じる」ボタンを廃止し、「変更」「時間を選択」ボタンを展開中は「閉じる」に切り替えてトグルで開閉。③到着時刻の表示ラベルを「到着時刻」→**「時間指定」**に変更（`ModalOutbound.jsx`）。
- **管理画面：入出庫履歴の商品リストモーダルに配送情報を追加（2026-02）**: 商品リストモーダルの情報欄で、入庫先とステータスの間に **配送業者**・**配送番号**・**予定日** の3行を追加。Action で `shipments` に `tracking { trackingNumber company trackingUrl arrivesAt }` を取得し、先頭シップメントの `transferTracking` を返却。出庫アプリで登録した配送情報が管理画面でも確認可能（`app.history.tsx`）。
- **仕入・発注の進捗（2026-02-06）**:  
  ①処理確定モーダルで「仕入予定（#P0000）が作成されました。」と表示（`purchaseName` 使用）。  
  ②CSVファイル名を統一（一覧: 機能_日付、単一: 機能_名称_日付。発注は orderName、仕入は purchaseName をサニタイズ）。  
  ③発注→仕入の名称引き継ぎ（#P0000 / #P0000-1）は既存実装で完了。  
  ④発注・仕入の `loadItems` で JAN（barcode）・オプション（selectedOptions）を API から補完し、キャンセル時・CSV出力でも利用。  
  ⑤POS 仕入拡張 `extensions/stock-transfer-purchase` を実装：  
  　- コンディション: ロケーション＋仕入先（**選択時は「選択中」バッジ（info/ブルー）、未選択時は「必須」バッジ（critical/赤）**・サプライヤーマスタ＋「その他（仕入先入力）」は設定の `purchase.allowCustomSupplier` で表示制御）、備考、履歴一覧ボタン。仕入先未選択時はピッカー初期展開（**「仕入先を選択してください」エラーテキストは削除**）。下書き復元時に選択済みの場合はピッカーを閉じた状態で復元（発注と同様）。  
  　- 仕入商品リスト: 出庫商品リストUIをベースに、数量ボタン幅・予定/仕入表示・検索リスト・在庫表示・予定外仕入セクションを入庫と同じ仕様で実装。下書き自動保存/復元あり。  
  　- 仕入履歴一覧＋商品リスト: 入庫コンディション/商品リストUIをベースに、ステータスバッジ・予定/仕入/超過/不足/予定外サマリ、検索からの追加（予定行加算 or 予定外行追加）、確定時の在庫加算＋`purchase_entries_v1` 更新（#P→#B 採番）、履歴ごとの下書き自動保存/復元を実装。  
  　- カメラスキャン: 発注/ロス/棚卸と同じく、`api.scanner.showCameraScanner()` / `hideCameraScanner()` を利用（`api_version = "2026-01"`）。スキャン値はストレージキュー経由で商品リストに連携し、トースト「スキャン: 値」を表示。  
  ⑥POS 発注コンディションの仕入先UIを仕入と統一：ロケーション直下に仕入先ブロックを配置し、**選択時は「選択中」バッジ（info/ブルー）、未選択時は「必須」バッジ（critical/赤）**を表示（「仕入先を選択してください」エラーテキストは削除）、未選択時はピッカー初期展開、「その他（仕入先入力）」は設定の `purchase.allowCustomSupplier` で表示制御（ラベル・説明文なしのテキストフィールド）。  
  ⑦POS 発注/ロスコンディションのフッター summaryLeft に「ロケーション: {locationName}」を表示し、全拡張でロケーション表示と画像ON/OFFボタンの配置を統一。
- **公開アプリリリース向け・本番前整理（2026-02）**: ①**本番前コード整理**: server 側（app/routes、api、webhooks）および **全POS拡張**（出庫・入庫・ロス・棚卸）のデバッグ用 `console.log` / `console.warn`（`[検証]` や詳細ダンプ系含む）を削除。loader/action の catch 内の `console.error` は本番時の障害追跡のため残置。②**リスティング用ガイド**: `docs/LISTING_ASSETS_GUIDE.md` を新規作成。フィーチャー画像・スクリーンショットの内容、紹介文・詳細文の案、プライバシーポリシーURL・価格帯の目安（月額単一プラン 1,980〜2,980円、プラン分け時ベーシック 980〜1,480円・プロ 2,480〜3,980円）、デモ用ストアの必要性、チェックリストを記載。③**SKU数・明細の表現一覧**: `docs/POS_SKU_MEMORY_LIST.md` を新規作成。POS 各画面で「明細」「SKU数」「〇件」を表示している箇所を一覧化し、表記統一の参照用に整理。
- **POS 微調整・表記統一（2026-02）**:
  - **入庫**: 商品リストヘッダーのリセットボタンをロスと同様に赤（`tone="critical"`）に変更。
  - **出庫**: ①履歴商品リストフッターを**左：戻る、中央：キャンセル、右：編集**に変更。②コンディションの時間帯選択（午前中・12:00等）を**横並び・左寄せ**に変更。③配送情報モーダルから「戻る」ボタンとその上の区切り線を削除（閉じるで閉じる想定）。④**棚卸画像ON/OFF**: 画像切替時に商品リストを再読込しないよう変更（常に includeImages: true で初回取得し、表示切替のみ。ロス・入庫・出庫と同様）。⑤画像ボタン表記を全拡張で**「画像ON」「画像OFF」**に統一（コンディション・一覧・商品リストの全ページ）。⑥複数配送の配送リスト（OutboundShipmentSelection）フッターを**中央：キャンセル、右：再読込**に変更。⑦出庫商品リストフッター中央の画像ON/OFF表記を削除し、「明細 X / 合計 Y」のみ表示・中央寄せ（入庫の商品リストフッターと合わせる）。
  - **ロス**: 商品リスト内サマリーの「合計ロス」を**「合計」**に変更（他機能と表記統一）。
  - **棚卸**: 一覧カードの「N SKU」表記を**「N件」**に変更（InventoryCountConditions.jsx の2箇所、InventoryCountProductGroupSelection.jsx の1箇所）。数量（qtyText）の表示は従来どおり。
- **管理画面：ロス区分設定の実装（2026-02-06）**: ①**ロス区分（lossReasons）のCRUD機能**: 管理画面「ロス設定」タブで、ロス理由（破損・紛失など）を登録・編集・削除・並び替え可能に。デフォルトで「破損」「紛失」の2区分を自動設定。②**「その他（理由入力）」の表示制御**: ラジオボタンで「表示する」「表示しない」を選択可能（`loss.allowCustomReason`）。デフォルトは「表示する」。③**POSロス画面との連動**: POSロスコンディション画面で、設定から読み込んだ `lossReasons` を理由ボタンとして表示。「その他」が許可されている場合は「その他」ボタン＋テキスト入力欄を表示。実装: `app.settings.tsx`（ロス設定タブ）、`LossConditions.jsx`（設定読み込み＋動的ボタン生成）。
- **管理画面：「その他」表示制御の統一（2026-02-06）**: ①**仕入設定**: 「その他（仕入先入力）」の表示/非表示をラジオボタンで制御（`purchase.allowCustomSupplier`）。デフォルトは「表示する」。②**出庫設定**: 「その他（配送会社入力）」の表示/非表示をラジオボタンで制御（`outbound.allowCustomCarrier`、フラグ先行実装）。デフォルトは「表示する」。③**UIトンマナ統一**: すべて「『その他（〇〇入力）』を表示」という見出し＋「表示する」「表示しない」のラジオボタン形式に統一。実装: `app.settings.tsx`（仕入設定タブ・出庫設定タブ）、`PurchaseConditions.jsx`・`OrderConditions.jsx`（設定に応じた「その他」ボタン表示制御）。
- **POS UI：選択中バッジ・ボタン表記統一（2026-02-06）**: ①**出庫タイル**: 配送業者・時間指定に選択時に「選択中」バッジ（`tone="info"`/ブルー）を表示。未選択時はバッジ非表示。「変更」ボタンは開いている時「閉じる」に変更。「その他」ボタンを最下部に配置し、タップでテキストフィールドを表示。②**仕入・発注タイル**: 仕入先行に選択時に「選択中」バッジ（`tone="info"`/ブルー）、未選択時は「必須」バッジ（`tone="critical"`/赤）を表示。「仕入先を選択してください」エラーテキストを削除。③**下書き復元時のピッカー制御**: 仕入コンディション画面で、選択済みの場合は閉じた状態で復元（発注と同様）。実装: `ModalOutbound.jsx`（配送業者・時間指定）、`PurchaseConditions.jsx`・`OrderConditions.jsx`（仕入先バッジ・ピッカー制御）。

- **在庫変動履歴のアクティビティ種別振り分け・二重記録防止（2026-02-07）**: ①**表示文言**: アクティビティ「管理画面」→**「管理」**、「仕入キャンセル」→**「仕入-」**（`app.inventory-info.tsx`）。②**売上・返品 Webhook**: `shopify.clients` が無い場合の session ベース GraphQL フォールバック追加（`webhooks.orders.updated` / `webhooks.refunds.create`）。③**ロス**: `referenceDocumentUri` 付与＋確定後に `api/log-inventory-change`（`activity: loss_entry`）。管理／ロスでのロケーション ID 表示はロケーション名取得・GID 変換で対応。④**入庫・出庫・棚卸**: 各拡張で確定後に `api/log-inventory-change` 呼び出し（対応する activity で履歴に種別記録）。⑤**仕入**: `purchaseApi.js` に `referenceDocumentUri` 追加。PurchaseProductList / PurchaseHistoryList で確定後に `api/log-inventory-change`（`activity: purchase_entry`）。⑥**inventory_levels/update Webhook**: `inventoryAdjustmentGroups` は API に存在しないためフォールバック削除。同一変動が既に記録されていれば保存スキップ（`knownActivities`: loss_entry, purchase_entry, inbound_transfer, outbound_transfer, inventory_count, order_sales, refund）。売上・返品時の二重「管理」防止。⑦**種別上書き**: `api/log-inventory-change` 呼び出し時に直近の「管理」行（同一 item/location/quantityAfter）があれば activity をロス・仕入等に更新。⑧**二重表示解消**: ロス1個が「4個マイナス」表示になっていた要因（Webhook とアプリの二重記録）をスキップ・上書きで解消。

- **公開アプリ用 appUrl 設定・切り替え（2026-02-07）**: ①**共通設定**: `extensions/common/appUrl.js` を新規作成。`APP_MODE = "public"` で本番 `https://pos-stock.onrender.com`、`"inhouse"` で `https://stock-transfer-pos.onrender.com`。開発用 `DEV_APP_URL` はトンネル利用時に手動変更可。②**全POS拡張で参照**: ロス・仕入・入庫・出庫・棚卸・発注で `/api/log-inventory-change` 等のベース URL を `getAppUrl()` で取得。参照パスは `../../../../common/appUrl.js` 等で統一。③**公開開発**: 本番ビルド時は `getAppUrl()` を使用。Render への push と `shopify app deploy` で公開アプリとして利用可能。

- **api.log-inventory-change デバッグログ削除（2026-02-07）**: 本番運用前に `app/routes/api.log-inventory-change.tsx` からデバッグ用ログを削除。①トークン payload の未検証デコード＋`console.warn`（aud/iss/dest 等）のブロック削除。②リクエスト受信時の `[api.log-inventory-change] Called: ...` および専用変数（rawItemIdLog / rawLocIdLog / qtyAfterLog）の削除。③`Updated admin_webhook to ...` の `console.log` 削除。認証エラー時の `No Authorization Bearer header`・`decodeSessionToken error`・`POS auth failed` は本番追跡のため残置。

- **在庫変動履歴：全確定処理で log-inventory-change API 呼び出しを網羅（2026-02-10）**: 出庫・入庫・棚卸・仕入・ロスの**全ての確定処理**で `api/log-inventory-change` が呼ばれるよう補完・確認。**出庫**: `submitTransferCore` で Transfer 新規作成成功後に `logInventoryChangeToApi`（outbound_transfer）を追加。**入庫**: 通常受領（plannedItems/cappedItems）で API が未呼び出しだったため、単一・複数シップメント両方で受領後に呼び出しを追加（inbound_transfer）。**棚卸・仕入・ロス**: 既存で全パス呼び出し済みであることをコード確認。詳細は `docs/INVENTORY_CHANGE_ACTIVITY_WHY_MANAGEMENT.md` 参照。

- **リリース時必須対策の要件整理（2026-02-07）**: デプロイで履歴が消える・管理画面を開かないとエラーになる問題の原因と対処を RELEASE_REQUIREMENTS_PUBLIC_APP.md の「5. 本番で必須の2つの対策」に記載。①**履歴が消える**: 本番は SQLite がエフェメラルなため、Render PostgreSQL または Supabase 等の永続DBを用意し DATABASE_URL 設定・Prisma 本番用設定・マイグレーション実施が必須。②**管理画面を開かないとエラー**: オフラインセッションは初回に管理画面でアプリを開いたときに保存されるため、インストール後「1回は管理画面でアプリを開く」旨を利用手順で案内する運用で対応。詳細・Prisma 設定例は RELEASE_REQUIREMENTS_PUBLIC_APP.md セクション5 参照。

**以前の主な更新**:
- **SKU/CSVグループの確認・編集**: 編集で「SKU選択から作成」タブに切り替え、選択済みSKUを復元。一覧外のinventoryItemIdは維持。右パネルに「SKU一覧（N件）を確認・編集」を表示。
- **CSV**: 登録済みをCSVダウンロード、インポートモード（新規作成・追加・上書き）、新規作成を選択肢の一番上に配置。
- **CSV行数**: 最大10000行まで対応。SKU解決をバッチ（25件/クエリ）＋並列（10本）で行い、行数に応じて処理を分岐。
- 商品グループ作成方法: コレクション / SKU選択 / CSV一括登録の3方式。タブ・ボタン・編集中バナー統一、選択済み絞り込み、編集リセットバグ修正済み。

## 📋 目次
1. [ここまでの要件まとめ](#ここまでの要件まとめ)（直近チャットで整理した要件・対応状況）
2. [管理画面](#1-管理画面)
3. [ロス登録](#2-ロス登録)
4. [棚卸](#3-棚卸)
5. [データベース設計](#4-データベース設計)
6. [実装優先順位](#5-実装優先順位)

---

## ここまでの要件まとめ

棚卸管理画面（`/app/inventory-count`）まわりで要望された要件と、対応済み・未対応の整理。

### 対応済み

| 要件 | 内容 | 対応内容 |
|------|------|----------|
| 商品グループ作成方法 | コレクションに依存せず、グループ名＋SKUで指定したい | **コレクションから作成** / **SKU選択から作成** / **CSVで一括登録** の3方式を実装。CSVは「グループ名,SKU」行で指定可能 |
| CSVテンプレート | CSVインポート近くにテンプレートダウンロードが欲しい | 「CSVテンプレートダウンロード」ボタンを「CSVでインポート」付近に配置 |
| 上部タブのスタイル | 選択中タブだけ背景をつけたい（ライトグレー・角丸） | 商品グループ設定 / 棚卸ID発行 / 履歴のタブを `borderRadius: 8px`、選択時 `background: #e5e7eb` に統一 |
| 商品グループ作成ボタン | タブと同様の見た目にしたい | コレクションから作成 / SKU選択から作成 / CSVで一括登録を通常ボタンで実装し、選択時はグレー背景・角丸でタブと統一 |
| 編集中バナー | 背景色・はみ出し・文言を調整したい | 背景を薄グレー、枠線をグレーに変更。長文のはみ出しを防止。「（コレクションから作成）」等の接尾辞を削除し「「{グループ名}」編集中」のみ表示 |
| コレクション・SKU一覧UI | 履歴フィルターのように、絞り込み＋選択済み表示にしたい | コレクションは「コレクションで絞り込み」、SKUは全件取得＋クライアント絞り込み。いずれも「選択済み」トグルで選択済みのみ表示可能に |
| SKU検索の不具合 | 検索結果が表示されない | 初回ロードでバリアント一覧を loader 取得（最大1000件）、クライアント側で SKU・商品名・JAN・オプションで絞り込み。useFetcher 依存を廃止し表示安定化 |
| 編集中の編集が戻る | グループ編集でコレクションを外すと数秒で元に戻る | 編集中フォーム初期化の useEffect の依存を `[editingGroupId]` のみに変更し、loader 再検証で上書きされないように修正 |
| SKU/CSVグループの確認・編集 | SKU選択・CSVで作成したグループのリストを確認・編集したい | 編集クリックで「SKU選択から作成」タブに切り替え、選択済みSKUを復元。一覧外のinventoryItemIdは `editingSkuOnlyPreservedIds` で維持。右パネルに「SKU一覧（N件）を確認・編集」を表示。更新・キャンセル対応。アクション側で一覧外SKUの skus を既存グループから補完して保存。 |
| CSVダウンロード・上書き | アップロードしたものをダウンロードして再度上書きアップロードしたい | 「登録済みをCSVダウンロード」でSKU指定グループをCSV出力。インポートモードに「上書き」を追加（同じグループ名のSKUをCSVの内容で置き換え）。 |
| CSVインポートモード「新規作成」 | 既存は触れず、存在しない名前だけ新規作成したい | 選択肢「新規作成」を追加（既存のグループ名はスキップ、存在しない名前だけ新規グループ作成）。選択肢の並びは新規作成・追加・上書きの順。 |
| CSV最大行数 | 10000行まで耐えたい | 最大行数を10000行に変更。SKU解決をバッチ（25件/クエリの OR 検索）＋並列（10本）で実行。3件以下は従来の1件1クエリ。OR失敗時はそのバッチのみ1件ずつフォールバック。 |
| 2カラムレイアウトのSP対応 | PCで2カラムの画面がSPで右カラムが狭すぎる | 入出庫履歴・ロス履歴・棚卸（商品グループ設定、棚卸ID発行、履歴）で flexWrap と flex-basis を調整し、SP時は右カラムを左カラム下部に回す |
| コレクション250件以上の全件読み込み | 5000件以上のコレクションを持つショップで250件しか表示されない | loader でページネーション（first: 250, after: cursor）をループし、全件取得 |
| 商品SKU650件以上の全件読み込み | 22000件以上のSKUを持つショップで650件しか表示されない | loader で商品・バリアントをページネーション（products first: 250, variantsFirst: 250）でループし、全件取得 |
| アプリ表示件数の入力検証 | 半角数字以外（全角・スペース等）の検証が未対応 | フロント・バックエンドでサニタイズ。不正入力・範囲外時に「値を確認してください。半角数字で入力をお願いします。」を入力欄下に表示 |
| loader 読み込み中表示 | 棚卸等の重いloader実行中の表示がない | 画面上部に「読み込み中…」バナーを固定表示（useNavigation().state === 'loading'） |
| 棚卸リストのページネーション | コレクション・SKU一覧が2万件超でタブ切り替えが遅い | コレクション・SKU一覧を1000件/ページで表示。検索・絞り込み結果に対してページネーション。リスト下部に「前へ」「1-1000 / 全X件」「次へ」を配置 |
| コレクション・SKUリストの下線 | 一覧の各項目の区切りが分かりにくい | 各項目の下に `borderBottom: 1px solid #e5e7eb` の区切り線を追加。選択時は緑枠を優先し下線非表示 |
| コレクション商品選択モーダルの強化 | 1コレクションに10000SKU超があると全件表示できない・重い | `get_collection_products` APIを全件取得（ページネーション対応）に変更。モーダル内に検索枠・選択済みボタン・1000件/ページのページネーションを追加 |
| 入出庫履歴の件数表示 | 管理画面の表示ロジックをアプリ（POS）と一致させたい | 拒否分はマイナス、予定外はプラス。`receivedQuantityDisplay = receivedQuantity - rejectedQuantity + extrasQuantity` で統一。loader で shipments.totalRejectedQuantity を取得して反映 |
| 棚卸メニュー下の余白 | 上部タブ下の領域が広く感じる | タブと s-divider を1つのブロックでラップし、タブ下パディングを0に。ブロック下のみ4pxにしてメニュー下の余白を狭くした |
| 設定の破棄・保存ボタン | 少し浮いているので右寄せにしたい | `width: 100%` と `justifyContent: flex-end` で右寄せ。上下パディングを 16px→8px に変更し浮き感を軽減 |
| 入出庫履歴モーダルを棚卸UIに寄せた表示 | 複数配送時も棚卸のようにブロック分けで表示したい | Action で `groupedLineItems` を返す。モーダル上部に進捗状況（配送ごと・予定外件数）を最下部に表示。本文は配送ごとのブロック＋各ブロック内テーブル。予定外は「予定外入庫」ブロックで表示 |
| 棚卸モーダルの進捗状況の表示位置 | 入出庫と同様に情報欄の最下部にしたい | ステータス・作成日時・完了日時の後に「進捗状況」を配置。予定外がある場合は「予定外: N件」を追加 |
| 棚卸単一グループ時のブロック背景 | 単一の場合も背景色をつけたい | 単一グループ時も複数と同じブロック（padding・角丸・背景色：完了=緑系・未完了=黄系）とタイトル行で表示 |
| 棚卸の予定外を別ブロックで表示 | 入出庫と同様に予定外だけ分けて表示したい | 各グループのテーブルには通常商品のみ。全予定外を集め、一覧最後に「予定外（N件）」ブロックを追加。進捗状況にも「予定外: N件」を表示 |
| 管理画面のステータスをバッジ表示に | 入出庫・ロス・棚卸のステータスをアプリと同様バッチ表示にしたい | 一覧・モーダルでステータスをピル型バッジ（padding・角丸・ステータス別の背景色）で表示。app.history / app.loss / app.inventory-count に getStatusBadgeStyle を追加 |

### コード確認結果（2026-02-01）

上記「対応済み」および下記「未対応」について、コード上で実装有無を確認した結果です。

**実装済みと確認した項目（未対応表から除外）**

| 要件 | 確認内容 |
|------|----------|
| 設定レイアウト | `app.settings.tsx`: 左右2カラム（`flex: "1 1 360px"` / 右カラム）、項目ごとに section でブロック分け済み |
| 店舗設定UI | `app.settings.tsx`: ロケーションを履歴フィルター同様の選択式（チェック・背景色）で表示。「アプリ表示件数」は左カラム内に配置済み |
| 設定の保存・破棄ボタン | `app.settings.tsx`: 保存・破棄ボタンは画面上部（`s-scroll-box` 内の先頭）に配置済み |
| 入出庫履歴とロス履歴の統一 | `app.tsx`: ナビは「ロス履歴」表記。`app.loss.tsx`: 画面見出しは「ロス履歴」。入出庫・ロスとも左フィルター＋右一覧の同一レイアウトで統一済み |
| 履歴フィルターUI | `app.history.tsx` / `app.loss.tsx`: フィルターは左側の選択式（チェック・背景色で選択状態表示）で実装済み |
| 管理画面ロス登録履歴 | `app.loss.tsx`: ロス履歴一覧・フィルター・CSV出力・詳細モーダルが実装済み（2.5の「未実装」は古い記述） |

**完了・方針確定した項目（未対応表から除外）**

| 要件 | 状態 |
|------|------|
| 棚卸ID発行UI | **完了**（レイアウト・説明は現状でOK） |
| 履歴モーダルのデバッグ情報 | **完了**（デバッグ表示削除対応済み） |
| 履歴のページネーション | **完了**（左: 表示件数、右: 前へ・次へ。入出庫・ロス・棚卸で統一） |
| CSV1行目 | **不具合なし**（問題あれば随時対応） |
| コレクション/SKU検索 | **不具合なし**（問題あれば随時対応） |
| 一覧でのCSVまとめてダウンロード | **実装なしで進行**（入出庫履歴の一括CSVは未実装のまま） |
| 未完了グループの商品リスト読込 | **改善レベルで完了**（多少時間はかかるが許容範囲と判断） |

**未対応・今後の改善要件（必要に応じて対応）**

| 要件 | 内容・希望 | 備考 |
|------|------------|------|
| 履歴タブのCSV案内 | 「履歴タブで結果を確認・CSV出力できます」の文言・配置の見直し | 必要に応じて修正 |
| 本番前のデバッグログ | server 側の `console.log` 削除・整理 | ✅ 実施済み（2026-02） |

### 残りの進行の整理（2026-02 最終）

**完了している範囲**
- Phase 1〜4 の主要機能はすべて実装済み（管理画面・POS UI・設定・履歴・棚卸・ロス）。
- 設定レイアウト・店舗設定UI・保存・破棄ボタン（右寄せ＋余白調整）・履歴フィルターUI・入出庫とロスの表記統一・履歴件数表示（拒否分マイナス・予定外プラス）・ページネーション表示・2カラムSP対応は対応済み。
- 棚卸：上部メニュー下の余白を狭くする微調整（タブ＋区切り線を1ブロックにまとめ）・設定：破棄・保存ボタン右寄せ＋上下余白8pxで浮き感軽減を反映済み。

**今後のアクション（任意）**
1. 履歴タブのCSV案内文言・配置の見直し（必要に応じて）
2. **公開アプリリリースに向けて**: ① 更新されたコードのデプロイ ② **本番で必須の2つの対策**（RELEASE_REQUIREMENTS_PUBLIC_APP.md セクション5）：永続DB（PostgreSQL 等）の用意・DATABASE_URL 設定・マイグレーション、および「インストール後1回は管理画面でアプリを開く」旨の利用案内 ③ リスティング用アセットの準備（`docs/LISTING_ASSETS_GUIDE.md` 参照） ④ アプリの審査提出。手順は RELEASE_REQUIREMENTS_PUBLIC_APP.md および docs/LISTING_ASSETS_GUIDE.md を参照。
3. **外部DB前提の全体設計**: 永続DBを前提にしたデータ配置・移行対象の洗い出しとおすすめDB（Supabase）は **`docs/ARCHITECTURE_EXTERNAL_DB.md`** に整理済み。ロス・棚卸・仕入・発注・日次スナップ等の DB 移行は Phase に分けて実施可能。
4. **Render PostgreSQL で実装し将来 Supabase を想定する場合**: ゴールとタスク整理は **`docs/TASKS_RENDER_POSTGRES_AND_FUTURE_SUPABASE.md`** を参照（Phase A: Prisma を PostgreSQL 対応、Phase B: Render で Postgres 追加・デプロイ、Phase C: ドキュメント・将来移行手順）。

---

## 1. 管理画面構成

### 管理画面の構造
管理画面は以下の **6つのページ** に分割します（2026-02 追記）：

1. **在庫情報**: `/app/inventory-info` - 在庫高 / 在庫変動履歴（※詳細は別紙）
2. **入出庫**: `/app/history` - 入出庫の履歴管理（従来: 入出庫履歴）
3. **仕入**: `/app/purchase` - 仕入の履歴管理（新規）
4. **ロス**: `/app/loss` - ロス履歴管理（従来: ロス履歴）
5. **発注**: `/app/order` - 発注の履歴管理（新規）
6. **棚卸**: `/app/inventory-count` - 棚卸（商品グループ設定 / 棚卸ID発行 / 履歴）

**別紙（新規・検討中の要件）**:
- 在庫情報（在庫高/在庫変動履歴）: `docs/REQUIREMENTS_INVENTORY_INFO_AND_SETTINGS.md`
- 在庫変動履歴で「管理」になる要因・種別の付け方: `docs/INVENTORY_CHANGE_ACTIVITY_WHY_MANAGEMENT.md`
- 売上・返品のアクティビティと Webhook/API の関係・受注時優先・到着順非依存: `docs/SALES_REFUND_ACTIVITY_AND_WEBHOOK_API_FLOW.md`
- 売上・返品まわり修正の検証チェックリスト: `docs/SALES_REFUND_VERIFICATION_CHECKLIST.md`
- 仕入/発注（POS/管理画面）: `docs/REQUIREMENTS_PURCHASE_AND_ORDER.md`

---

### 1.1 設定画面（`/app/settings` - TOP）

#### 現在の実装状況（2026-01-27更新）
- ✅ **店舗グループ（destinationGroups）設定**: 実装済み（後方互換性のため残す、非推奨）
- ✅ **配送会社（carriers）設定**: 実装済み
- ✅ **表示ロケーション選択設定**: 実装済み（`visibleLocationIds`）
- ✅ **出庫：強制キャンセル処理許可設定**: 実装済み（`outbound.allowForceCancel`）
- ✅ **入庫：過剰入庫許可設定**: 実装済み（`inbound.allowOverReceive`）
- ✅ **入庫：予定外入庫許可設定**: 実装済み（`inbound.allowExtraReceive`）
- ✅ **棚卸：予定外棚卸許可設定**: 実装済み（`inventoryCount.allowExtraCount`。棚卸設定タブでCSV設定の上に配置。不許可時はアプリで予定外追加をブロック）
- ✅ **表示件数設定**: 実装済み
  - ✅ **履歴一覧リスト**: 出庫履歴・入庫履歴・ロス履歴に適用（`outbound.historyInitialLimit`、`inbound.listInitialLimit`）
  - ✅ **商品リスト**: 出庫・入庫・ロス登録に適用（`productList.initialLimit`）
  - ✅ **検索リスト**: 出庫・入庫・ロス登録に適用（`searchList.initialLimit`）

#### 設定画面のタブ化（2026-02 実装）
設定は棚卸画面と同じように **タブで分ける**（見つけやすくするため）。  
2026-02 時点で `/app/settings` に実装済み（`app.routes/app.settings.tsx`）。

| タブ | 内容 |
|------|------|
| ① アプリ設定 | 店舗設定（表示ロケーション等）/ アプリ表示件数設定 |
| ② 出庫設定 | 出庫設定 / 配送設定（carriers） |
| ③ 入庫設定 | 入庫設定（過剰入庫・予定外入庫の許可など） |
| ④ 仕入設定 | 仕入設定 |
| ⑤ ロス設定 | ロス区分設定（ロス理由の登録・「その他（理由入力）」表示制御） |
| ⑥ 棚卸設定 | 予定外棚卸許可（許可/不許可） / 棚卸履歴CSV出力項目設定 |

- **レイアウト共通ルール（PC）**: 各タブ内の設定セクションは、**左カラムにタイトル＋説明テキスト（グレー背景） / 右カラムに設定フォームを収めた白いカード**の2カラム構成に統一。
- **SPレイアウト**: 画面幅が狭い場合は `flexWrap` により、右カラム（白カード）が左カラム（タイトル＋説明）の**下**に縦積みされる。
- **適用範囲**: この「左説明 / 右白カード」パターンは、設定画面全タブに加え、入出庫履歴（`/app/history`）、ロス履歴（`/app/loss`）、棚卸（商品グループ設定 / 棚卸ID発行 / 履歴）のフィルター＋一覧レイアウトにも適用済み。
- **保存・破棄ボタンの挙動**: `/app/settings` 上部の「破棄」「保存」ボタンは、**設定値に変更がない場合はグレーアウト**し（クリック不可）、何か1つでも変更が入ったときにのみ有効化される。表示件数入力にバリデーションエラーがある場合は「保存」のみグレーアウトされ、「破棄」は常に変更前の状態へ戻せる。

**新規追加する設定（検討中）**:
- **サプライヤー設定**（仕入で選べるようにする）: `docs/REQUIREMENTS_PURCHASE_AND_ORDER.md`

**実装済み設定（2026-02-06追加）**:
- ✅ **ロス区分設定**（破損/紛失…を設定から登録）: 管理画面「ロス設定」タブで実装済み。詳細は下記「⑥ ロス区分設定」を参照。

#### 実装済み設定項目の詳細

##### ① 表示ロケーション選択設定 ✅ 実装済み
- **目的**: POS側で表示するロケーションを制限
- **データ構造**:
  ```typescript
  {
    visibleLocationIds: string[]; // 表示するロケーションIDの配列（空配列=全ロケーション表示）
  }
  ```
- **UI**: ボタンでロケーションを選択（複数選択可、選択済みは緑色で表示）
- **デフォルト**: 空配列（全ロケーション表示）
- **実装ファイル**: `/app/routes/app.settings.tsx`

##### ② 配送業者選択設定 ✅ 実装済み
- **現在の実装**: `carriers` として実装済み
- **機能**: 表示名、company、表示順の設定が可能
- **デフォルト**: 日本の配送会社（ヤマト運輸、佐川急便、日本郵便、エコ配）
- **実装ファイル**: `/app/routes/app.settings.tsx`

##### ③ 出庫：強制キャンセル処理許可設定 ✅ 実装済み
- **目的**: 出庫処理で強制キャンセル（在庫を戻す処理）を許可するかどうか
- **データ構造**:
  ```typescript
  {
    outbound: {
      allowForceCancel: boolean; // デフォルト: true（許可）
    }
  }
  ```
- **UI**: ボタンで許可/不許可を切り替え（許可時は緑色）
- **デフォルト**: `true`（許可）
- **影響範囲**: 出庫履歴画面のキャンセルボタンの表示/非表示
- **実装ファイル**: `/app/routes/app.settings.tsx`

##### ④ 入庫：過剰入庫許可設定 ✅ 実装済み
- **目的**: 予定数量を超える入庫を許可するかどうか
- **データ構造**:
  ```typescript
  {
    inbound: {
      allowOverReceive: boolean; // デフォルト: true（許可）
    }
  }
  ```
- **UI**: ボタンで許可/不許可を切り替え（許可時は緑色）
- **デフォルト**: `true`（許可）
- **影響範囲**: 入庫処理時の過剰入庫チェック
- **実装ファイル**: `/app/routes/app.settings.tsx`

##### ⑤ 入庫：予定外入庫許可設定 ✅ 実装済み
- **目的**: 予定にない商品の入庫を許可するかどうか
- **データ構造**:
  ```typescript
  {
    inbound: {
      allowExtraReceive: boolean; // デフォルト: true（許可）
    }
  }
  ```
- **UI**: ボタンで許可/不許可を切り替え（許可時は緑色）
- **デフォルト**: `true`（許可）
- **影響範囲**: 入庫処理時の予定外商品チェック
- **実装ファイル**: `/app/routes/app.settings.tsx`

##### ⑥ 棚卸：予定外棚卸許可設定 ✅ 実装済み
- **目的**: 予定にない商品の棚卸を許可するかどうかを設定する
- **データ構造**:
  ```typescript
  {
    inventoryCount: {
      allowExtraCount?: boolean; // デフォルト: true（許可）
    }
  }
  ```
- **UI**: 棚卸設定タブ内で、棚卸履歴CSV出力項目設定の**上**に配置。左：タイトル「予定外棚卸許可」＋説明「予定にない商品の棚卸を許可するかどうかを設定します。」、右：白カード内でラジオボタン（許可/不許可）
- **デフォルト**: `true`（許可）
- **影響範囲**: 棚卸アプリ（stock-transfer-stocktake）で、予定外商品を検索・スキャンから追加しようとした際に不許可ならブロックしトーストで案内
- **実装ファイル**: `/app/routes/app.settings.tsx`、`extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

##### ⑦ 表示件数設定 ✅ 実装済み
- **目的**: 各画面の初回読み込み時の表示件数を設定
- **データ構造**:
  ```typescript
  {
    outbound: {
      historyInitialLimit?: number; // 履歴一覧リスト（出庫・入庫・ロス履歴）初回件数。API上限250、推奨100
    },
    inbound: {
      listInitialLimit?: number; // 履歴一覧リスト（出庫・入庫・ロス履歴）初回件数。API上限250、推奨100
    },
    productList?: {
      initialLimit?: number; // 商品リスト（出庫・入庫・ロス登録）初回件数。lineItems上限250、推奨250
    },
    searchList?: {
      initialLimit?: number; // 検索リスト（出庫・入庫・ロス登録）初回件数。productVariants上限50、推奨50
    }
  }
  ```
- **UI**: 履歴一覧リスト・商品リスト・検索リストの**3つの数値入力**を別々に設定。半角数字以外（全角・スペース等）は検証し、入力欄下に「値を確認してください。半角数字で入力をお願いします。」を表示（2026-02追加）。履歴一覧リストは出庫履歴・入庫履歴の両方に同じ値で適用。各項目に「最大〇〇・推奨〇〇」の説明を表示。
- **デフォルト**: 
  - 履歴一覧リスト: 100件
  - 商品リスト: 250件
  - 検索リスト: 50件
- **影響範囲**: 
  - 履歴一覧リスト: 出庫履歴・入庫履歴・ロス履歴の一覧表示
  - 商品リスト: 出庫・入庫・ロス登録の商品リスト表示
  - 検索リスト: 出庫・入庫・ロス登録の検索結果表示
- **実装ファイル**: `/app/routes/app.settings.tsx`

##### ⑦ ロス区分設定 ✅ 実装済み（2026-02-06）
- **目的**: POSロス登録画面で選択できるロス理由（破損・紛失など）を管理画面から登録・編集可能にする
- **データ構造**:
  ```typescript
  {
    lossReasons?: LossReasonOption[]; // ロス区分設定（破損/紛失 など）
    loss?: {
      allowCustomReason?: boolean; // 「その他（理由入力）」を表示するかどうか（デフォルト: true）
    };
  }
  type LossReasonOption = {
    id: string;
    label: string; // ロス区分名（例：破損、紛失）
    sortOrder?: number; // 表示順（小さい順、デフォルト: 999）
  };
  ```
- **UI**: 
  - ロス設定タブ右カードで、ロス区分の一覧・追加・編集・削除・並び替えが可能
  - デフォルトで「破損」「紛失」の2区分を自動設定
  - 「その他（理由入力）」の表示/非表示をラジオボタンで制御（見出し：「その他（理由入力）」を表示、選択肢：「表示する」「表示しない」）
- **デフォルト**: 
  - `lossReasons`: `[{ id: "damage", label: "破損" }, { id: "lost", label: "紛失" }]`
  - `loss.allowCustomReason`: `true`（表示する）
- **影響範囲**: 
  - POSロスコンディション画面（`LossConditions.jsx`）で、設定から読み込んだ `lossReasons` を理由ボタンとして表示
  - 「その他」が許可されている場合は「その他」ボタン＋テキスト入力欄を表示
- **実装ファイル**: `/app/routes/app.settings.tsx`（ロス設定タブ）、`extensions/stock-transfer-loss/src/screens/loss/LossConditions.jsx`（設定読み込み＋動的ボタン生成）

##### ⑧ 仕入設定：「その他（仕入先入力）」表示制御 ✅ 実装済み（2026-02-06）
- **目的**: POS仕入・発注画面で「その他（仕入先入力）」ボタンと入力欄を表示するかどうかを制御
- **データ構造**:
  ```typescript
  {
    purchase?: {
      allowCustomSupplier?: boolean; // 「その他（仕入先入力）」を表示するかどうか（デフォルト: true）
    };
  }
  ```
- **UI**: 仕入設定タブ右カードの先頭に、「その他（仕入先入力）」の表示/非表示をラジオボタンで制御（見出し：「その他（仕入先入力）」の表示、選択肢：「表示する」「表示しない」）
- **デフォルト**: `true`（表示する）
- **影響範囲**: 
  - POS仕入コンディション画面（`PurchaseConditions.jsx`）で、設定に応じて「その他」ボタンと入力欄を表示/非表示
  - POS発注コンディション画面（`OrderConditions.jsx`）でも同じ設定を参照
- **実装ファイル**: `/app/routes/app.settings.tsx`（仕入設定タブ）、`extensions/stock-transfer-purchase/src/screens/purchase/PurchaseConditions.jsx`・`extensions/stock-transfer-order/src/screens/order/OrderConditions.jsx`（設定に応じた表示制御）

##### ⑨ 出庫設定：「その他（配送会社入力）」表示制御 ✅ 実装済み（2026-02-06、フラグ先行）
- **目的**: POS出庫画面で「その他（配送会社入力）」ボタンと入力欄を表示するかどうかを制御（将来の実装に向けたフラグ先行）
- **データ構造**:
  ```typescript
  {
    outbound?: {
      allowCustomCarrier?: boolean; // 「その他（配送会社入力）」を表示するかどうか（デフォルト: true）
    };
  }
  ```
- **UI**: 出庫設定タブ「配送設定」右カードの先頭に、「その他（配送会社入力）」の表示/非表示をラジオボタンで制御（見出し：「その他（配送会社入力）」の表示、選択肢：「表示する」「表示しない」）
- **デフォルト**: `true`（表示する）
- **影響範囲**: 将来のPOS出庫画面での「その他（配送会社入力）」実装時に使用予定
- **実装ファイル**: `/app/routes/app.settings.tsx`（出庫設定タブ）

#### 設定データの保存先
- **現在**: `currentAppInstallation.metafield` (namespace: `stock_transfer_pos`, key: `settings_v1`)
- **拡張**: 既存の `SettingsV1` 型を拡張して保存

#### 実装ファイル
- `/app/routes/app.settings.tsx` を拡張（基本的な設定項目のみ）

---

### 1.2 入出庫履歴管理画面（新規作成: `/app/history`）

#### 実装状況
- ✅ **履歴一覧表示**: 実装済み（出庫・入庫を統合表示）
- ✅ **フィルター機能**: 実装済み（出庫ロケーション、入庫ロケーション、ステータス - 複数選択対応）
- ✅ **ページネーション**: 実装済み（次へ/前へボタン、ページ表示）
- ✅ **モーダル表示**: 実装済み（履歴クリックで商品リストをモーダル表示）
- ✅ **CSV出力**: 実装済み（モーダルから個別CSV出力）
- ✅ **予定数/入庫数表示**: 実装済み（予定数と入庫数を分けて表示）
- ✅ **予定外入庫表示**: 実装済み（メモから抽出、薄い赤背景で表示）
- ✅ **予定外入庫を含めた数量**: 実装済み（一覧表示の数量に予定外入庫を含める）
- ✅ **予定外入庫の件数表示**: 実装済み（一覧の状態横に「（予定外: X件）」を表示）
- ⏸️ **一括CSV出力**: 調整中（一時的に非表示、チェックボックス機能も非表示）
- ❌ **詳細ページ**: 不要と判断（モーダルで代替）

#### 機能概要
- 出庫・入庫履歴をID毎に確認
- 全ロケーション＋フィルター可能
- モーダルから個別CSV出力
- 予定外入庫の表示と数量計算

#### 画面構成

##### ① 履歴一覧画面
- **表示項目**:
  - 履歴ID（Transfer ID）
  - 名称
  - 出庫元 / 入庫先（改行表示）
  - 日付
  - ステータス（予定外入庫がある場合は「（予定外: X件）」を表示）
  - 数量（入庫数/予定数、予定外入庫を含む）
- **フィルター機能**:
  - 出庫ロケーションフィルター（複数選択可）
  - 入庫ロケーションフィルター（複数選択可）
  - ステータスフィルター（複数選択可）
- **ページネーション**:
  - 次へ/前へボタン
  - ページ表示（1/2形式）
  - 表示件数/全件数表示
- **CSV出力機能**:
  - ⏸️ 一括CSV出力: 調整中（一時的に非表示）
  - ✅ モーダルから個別CSV出力: 実装済み

##### ② 商品リストモーダル
- **表示項目**:
  - 履歴情報（履歴ID、名称、日付、出庫元、入庫先、**配送業者**、**配送番号**、**予定日**（2026-02追加・入庫先とステータスの間）、ステータス【バッジ表示】、数量、**進捗状況**（情報欄最下部・各配送の入庫済み/未入庫・予定外入庫件数））
  - 商品リストは**配送ごとのブロック**表示（棚卸の商品グループブロックと同様）。各ブロックにタイトル行（配送ID＋ステータス）＋その配送の明細テーブル（配送ID・配送ステータス列は省略）。予定外は「予定外入庫」ブロックで最後に表示。
  - 予定外入庫は薄い赤背景で表示（ブロック全体も薄い赤系）
- **CSV出力機能**:
  - 表示している商品リストをCSVでダウンロード（従来どおりフラット形式・配送ID・配送ステータス列あり）
  - CSV形式: 履歴ID, 名称, 日付, 出庫元, 入庫先, ステータス, 配送ID, 配送ステータス, 商品名, SKU, JAN, オプション1-3, 予定数, 入庫数, 種別

#### データ取得方法
- **出庫履歴**: `inventoryTransfers` GraphQLクエリ（出庫元ロケーションでフィルター）
- **入庫履歴**: `inventoryTransfers` GraphQLクエリ（入庫先ロケーションでフィルター）
- **監査ログ**: 既存の `readInboundAuditLog()` を使用（入庫履歴の詳細情報取得）

#### 実装ファイル
- 新規作成: `/app/routes/app.history.tsx`
- 必要に応じて: `/app/routes/app.history.$id.tsx`（詳細画面）

---

### 1.3 ロス登録履歴管理画面（新規作成: `/app/loss`）

#### 機能概要
- ロス登録履歴をID毎に確認
- 全ロケーション＋フィルター可能
- 選択した履歴をCSV出力
- 詳細確認時は表示詳細のCSV出力

#### 画面構成

##### ① 履歴一覧画面
- **表示項目**:
  - チェックボックス（選択用）
  - ロス登録ID
  - ロケーション
  - 日付
  - 理由
  - 商品数
  - 数量サマリー（合計ロス数量）
  - ステータス（登録済み / キャンセル済み）
- **フィルター機能**:
  - ロケーションフィルター（全ロケーション / 特定ロケーション）
  - 日付範囲フィルター（開始日 / 終了日）
  - 理由フィルター（破損 / 紛失 / その他 / カスタム）
  - ステータスフィルター（登録済み / キャンセル済み）
- **CSV出力機能**:
  - チェックボックスで選択した履歴をCSVでダウンロード
  - CSV形式: ロス登録ID, ロケーション, 日付, 理由, 商品数, 数量サマリー, ステータス

##### ② 履歴詳細画面
- **表示項目**:
  - ロス登録ID
  - ロケーション
  - 日付
  - 理由
  - 商品明細（商品名, SKU, 数量等）
  - ステータス
- **CSV出力機能**:
  - 表示している詳細情報をCSVでダウンロード
  - CSV形式: 商品名, SKU, 数量等

#### 実装ファイル
- 新規作成: `/app/routes/app.loss.tsx`
- 必要に応じて: `/app/routes/app.loss.$id.tsx`（詳細画面）

---

## 2. ロス登録（POS UI機能）✅ 実装完了（2026-01-27更新）

**実装状況**: POS UI機能は実装完了。商品リスト画面の初期化エラーは修正完了。管理画面（履歴管理・CSV出力）も実装完了。

### 2.1 機能概要
- 出庫処理のロス（在庫マイナス調整）版
- コンディション画面でロケーション、日付、理由、スタッフ名を選択入力
- ロス登録リストから対象ロケーションの履歴確認（現在のロケーションで自動フィルター）
- 商品リスト画面は出庫商品リストと完全に同じUI/UX、確定で選択SKUと数量の差分調整

### 2.2 実装状況（2026-01-27更新・機能検証完了）
- ✅ **コンディション画面**: 実装完了（`LossConditions.jsx`）
  - ✅ 自動保存・復元機能: 実装完了（入力値変更時に500msデバウンスで自動保存、確定時にクリア）
  - ✅ 復元時に「下書きを復元しました」トーストを表示
  - ✅ 商品リストに進む時点では下書きをクリアしない（確定時のみクリア）
  - ✅ 商品リストから戻った時に下書きを復元
- ✅ **商品リスト画面**: 実装完了（`LossProductList.jsx`）- **エラー修正完了・機能検証完了**
  - ✅ スキャナー処理を`Modal.jsx`に移動、出庫/入庫と同じ実装に統一
  - ✅ 設定から検索リストの表示件数を読み込むように修正
  - ✅ 自動保存・復元機能: 実装完了
  - ✅ 確定時にコンディション画面の下書きもクリア
- ✅ **履歴一覧画面**: 実装完了（`LossHistoryList.jsx`）
- ✅ **キャンセル機能**: 実装完了（`LossHistoryList.jsx`内で実装、在庫を戻す処理も含む）
- ✅ **データ保存**: 実装完了（Metafield方式、`loss_entries_v1`）
- ✅ **在庫調整**: 実装完了（`inventoryAdjustQuantity` GraphQL mutation）

### 2.3 画面構成

#### ① コンディション画面（ロス登録開始画面）✅ 実装完了
- **入力項目**:
  - ✅ ロケーション選択（必須、セッションのロケーションをデフォルト選択）
  - ✅ 日付選択（必須、デフォルト: 今日）
  - ✅ 理由選択（必須、**管理画面のロス設定から読み込んだ区分を動的に表示**）
    - ✅ デフォルトで「破損」「紛失」の2区分を設定から取得
    - ✅ 設定で追加した区分もボタンとして表示（横並びで均等に表示）
    - ✅ 「その他（理由入力）」は設定の `loss.allowCustomReason` が `true` のときのみ表示
    - ✅ 「その他」選択時はテキスト入力欄を表示（必須）
  - ✅ スタッフ名入力（必須、手入力）
- **機能**:
  - ✅ 「次へ」ボタンで商品リスト画面へ遷移
  - ✅ 「履歴一覧」ボタンで履歴一覧画面へ遷移
  - ✅ 自動保存機能: 入力値変更時に500msデバウンスで自動保存
  - ✅ 下書き復元機能: マウント時に下書きを復元、復元時に「下書きを復元しました」トーストを表示
  - ✅ 商品リストに進む時点では下書きをクリアしない（確定時のみクリア）
  - ✅ 商品リストから戻った時に下書きを復元（コンポーネント再マウント）
  - ✅ **設定読み込み**: `fetchSettings()` で `lossReasons` と `loss.allowCustomReason` を取得し、理由ボタンを動的生成（2026-02-06追加）
- **実装ファイル**: `/extensions/stock-transfer-loss/src/screens/loss/LossConditions.jsx`、`lossApi.js`（`fetchSettings()`）

#### ② 商品リスト画面 ✅ 実装完了（機能検証完了）
- **表示**: 出庫商品リストと完全に同じUI/UX
  - ✅ 検索フィールド（商品名 / SKU / バーコード）
  - ✅ 検索結果リスト（OutboundListと同じデザイン）
  - ✅ 追加済み商品リスト（OutboundListと同じデザイン）
  - ✅ 数量コントロール（OutboundListと同じUI）
  - ✅ 「さらに表示」ボタン（検索結果が50件以上の場合）
- **機能**:
  - ✅ 商品スキャンまたは手動選択
  - ✅ 数量入力（マイナス調整用）
  - ✅ 確定ボタンで確認モーダルを表示（OutboundListと同じ仕様）
  - ✅ 確認モーダルで確定すると在庫調整を実行
- **在庫調整処理**:
  - ✅ `inventoryAdjustQuantity` GraphQL mutationを使用
  - ✅ 数量はマイナス値として処理（例: ロス5個 → -5で調整）
- **修正内容（2026-01-27）**:
  - ✅ スキャナー処理を`Modal.jsx`に移動、出庫/入庫と同じ実装に統一
  - ✅ エラー解消完了
  - ✅ 設定から検索リストの表示件数を読み込むように修正
  - ✅ 確定時にコンディション画面の下書きもクリア
- **実装ファイル**: `/extensions/stock-transfer-loss/src/screens/loss/LossProductList.jsx`

#### ③ ロス登録リスト画面 ✅ 実装済み
- **表示項目**:
  - ✅ ロス登録ID（自動生成: `loss_${timestamp}_${random}`）
  - ✅ ロケーション
  - ✅ 日付
  - ✅ 理由
  - ✅ スタッフ名
  - ✅ 商品数
  - ✅ 数量サマリー（合計ロス数量）
  - ✅ ステータス（登録済み / キャンセル済み）
- **機能**:
  - ✅ 現在のロケーションで自動フィルター（フィルターUIは削除済み）
  - ✅ 詳細確認（商品明細表示）
  - ✅ キャンセル機能（実装済み、在庫を戻す処理も含む）
- **実装ファイル**: `/extensions/stock-transfer-loss/src/screens/loss/LossHistoryList.jsx`

### 2.4 データ保存 ✅ 実装済み

#### データ構造
```typescript
type LossEntry = {
  id: string; // ロス登録ID（自動生成: loss_${timestamp}_${random}）
  locationId: string; // ロケーションID
  locationName: string; // ロケーション名
  date: string; // ISO日付文字列（YYYY-MM-DD形式）
  reason: string; // 理由（破損 / 紛失 / その他 / カスタム入力）
  staffMemberId: string | null; // スタッフID（現在は使用しない、null）
  staffName: string | null; // スタッフ名（手入力）
  items: Array<{
    inventoryItemId: string;
    variantId: string;
    sku: string;
    title: string;
    quantity: number; // ロス数量（正の値で保存、調整時はマイナスで処理）
  }>;
  status: "active" | "cancelled"; // ステータス（現在は "active" のみ）
  createdAt: string; // 作成日時（ISO）
  cancelledAt?: string; // キャンセル日時（ISO、未実装）
};
```

#### 保存先 ✅ 実装済み
- **実装方法**: `currentAppInstallation.metafield` にJSON配列として保存
  - namespace: `stock_transfer_pos`
  - key: `loss_entries_v1`
- **実装ファイル**: `/extensions/stock-transfer-loss/src/screens/loss/lossApi.js`
  - `readLossEntries()`: ロス登録履歴を読み取り
  - `writeLossEntries()`: ロス登録履歴を書き込み

### 2.5 実装ファイル ✅ 実装済み
- ✅ POS UI: `/extensions/stock-transfer-loss/src/screens/loss/` に実装
  - `LossConditions.jsx`: コンディション画面
  - `LossProductList.jsx`: 商品リスト画面
  - `LossHistoryList.jsx`: 履歴一覧画面
  - `lossApi.js`: API関数（検索、在庫調整、データ保存）
  - `FixedFooterNavBar.jsx`: フッターナビゲーション（出庫処理から移植）
- ✅ 管理画面: `/app/routes/app.loss.tsx` - **実装済み**（ロス履歴一覧・フィルター・CSV・詳細モーダル、2026-02 コード確認）

### 2.6 修正履歴（2026-01-27更新）

#### 問題1: 商品リスト画面の初期化エラー ✅ 解決完了
- **発生タイミング**: コンディション画面から「次へ」を押した瞬間
- **エラーメッセージ**: `undefined is not an object (evaluating 'Object.prototype.hasOwnProperty.call(e,t)')`
- **根本原因**: スキャナー処理の実装場所の違い（出庫/入庫は`Modal.jsx`でタイルを開いた時点で開始、ロス登録は`LossProductList`内で開始）
- **最終修正（2026-01-27）**:
  1. ✅ `Modal.jsx`にscanner subscribeを追加（出庫/入庫と同じ実装）
  2. ✅ `LossScreen`からviewを親に通知する仕組みを追加
  3. ✅ `LossProductList`内のscanner subscribeを削除
  4. ✅ `pushScanToQueue_`を`Modal.jsx`に移動
  5. ✅ `normalizeScanQueueObj_`を出庫/入庫と同じ実装に修正（`if (raw && typeof raw === "object")`）
- **修正結果**: ✅ 完了（エラー解消確認済み）

#### 追加実装（2026-01-27）
- ✅ ロスコンディション画面の自動保存・復元機能を実装（500msデバウンス）
  - ✅ 復元時に「下書きを復元しました」トーストを表示
  - ✅ 商品リストに進む時点では下書きをクリアしない（確定時のみクリア）
  - ✅ 商品リストから戻った時に下書きを復元（コンポーネント再マウント）
- ✅ 出庫コンディション画面にも自動保存・復元機能を実装（ロス登録と同様）
  - ✅ 復元時に「下書きを復元しました」トーストを表示
  - ✅ 商品リストに進む時点では下書きをクリアしない（確定時のみクリア）
- ✅ モーダルの「キャンセル」を「戻る」に修正（ロス登録のリセット確認モーダル）
- ✅ 設定から検索リストの表示件数を読み込むように修正
- ✅ スキャナーのトースト整理
  - ✅ `scanner subscribe start`のトーストを削除（出庫/入庫、ロス登録の両方）
  - ✅ `env: toast=... scanner=...`のデバッグ用トーストを削除
  - ✅ `SCAN: ${data} (${source})`のトーストは残す（スキャン確認用）
- ✅ 配送番号のスキャン機能を実装
  - ✅ 出庫コンディション画面でスキャンした際に配送番号に自動入力
  - ✅ 確定モーダル内でもスキャン可能（モーダルが開いている時は配送番号に自動入力）
  - ✅ ラベルを「配送番号（任意）※スキャン可能」に変更

---

## 3. 棚卸 ✅ 実装完了（2026-01-27更新）

**実装状況**: 管理画面は実装完了。POS UI機能も実装完了（UI改善・バグ修正完了）。

### 3.1 機能概要
- 棚卸の指定された商品をPOS UIから実数のスキャン・入力処理
- 在庫絶対値処理（現在の在庫数を実数に更新）
- 入庫機能の棚卸版として実装（UI/UXを模倣）

### 3.2 管理画面での設定と履歴管理（`/app/inventory-count`）

#### ① 対象商品グループ設定（カテゴリ設定）✅ 実装完了（2026-01更新）

- **画面**: `/app/inventory-count` の「商品グループ設定」タブ
- **UIレイアウト**: ✅ 二分割レイアウト
  - **左側（約300px固定幅）**: グループ名入力 + 「グループを追加する」ボタン + 作成方法タブ（コレクションから作成 / SKU選択から作成 / CSVで一括登録）＋ 編集モード時のフォーム
  - **右側（残りの幅）**: 登録済み商品グループのリスト（各グループにコレクション/SKU/CSV由来の内容と商品数量を表示）
- **商品の選択方法（3方式）**:
  - **方法1: コレクションから作成** ✅ 実装済み
    - Shopifyコレクションから選択（複数選択可）。ラベル「コレクションで絞り込み」、クライアント側絞り込み。「選択済み」トグルで選択済みコレクションのみ表示可能。
    - 1000件/ページで表示、リスト下部にページネーション（前へ/次へ）を配置（2026-02追加）。
    - コレクション内商品の個別選択: モーダルでデフォルト全選択、チェックで対象外に可能。コレクション名横に「選択数 / 合計数」表示。モーダル内に検索枠・選択済みボタン・1000件/ページのページネーションを追加（10000SKU超のコレクション対応、2026-02追加）。
    - 右側のコレクション名クリックで直接編集可能。
  - **方法2: SKU選択から作成** ✅ 実装済み
    - ページネーションで全商品・全バリアントを loader 取得（250件以上のショップ対応）。クライアントで SKU・商品名・JAN・オプションにて絞り込み。「選択済み」トグルで選択済みSKUのみ表示可能。
    - 表示形式: 商品名 / SKU / JAN / オプション（4行）。1000件/ページで表示、「表示: 1-1000件 / 全Y件」形式。リスト下部にページネーション（前へ/次へ）を配置（2026-02追加）。
  - **方法3: CSVで一括登録** ✅ 実装済み
    - CSV形式: `グループ名,SKU` の行で指定。コレクションに依存せずグループ名＋SKUで商品グループを定義可能。
    - 「CSVテンプレートダウンロード」でテンプレートをダウンロード。「CSVでインポート」で一括登録。
    - **登録済みをCSVダウンロード**: SKU指定のグループのみをCSV出力。編集して再アップロード可能。
    - **インポートモード**: 新規作成（既存のグループ名はスキップ）・追加（同じグループ名にSKUを足す）・上書き（同じグループ名のSKUをCSVの内容で置き換え）。選択肢の並びは新規作成・追加・上書き。
    - **行数**: 1ファイル最大10000行。SKU解決はバッチ（25件/クエリの OR 検索）＋並列10本で実行し、タイムアウトを抑制。
- **タブ・ボタンスタイル**: 上部タブ（商品グループ設定 / 棚卸ID発行 / 履歴）および作成方法ボタンは、選択時のみ `background: #e5e7eb`、`borderRadius: 8px` で統一。
- **リスト項目の下線**: コレクション・SKU一覧の各項目の下に `borderBottom: 1px solid #e5e7eb` の区切り線を追加。選択時は緑枠を優先し下線非表示（2026-02追加）。
- **編集中バナー**: 「「{グループ名}」編集中」のみ表示。背景・枠は薄グレー。長文のはみ出し防止のスタイル適用。
- **編集中のリセット不具合**: 編集フォーム初期化の useEffect 依存を `[editingGroupId]` のみにし、loader 再検証で編集中内容が上書きされないよう修正済み。
- **データ構造**:
  ```typescript
  type CollectionConfig = {
    collectionId: string; // コレクションID
    selectedVariantIds: string[]; // 選択されたバリアントIDの配列（空配列=全選択）
    totalVariantCount?: number; // コレクション内の全バリアント数（0/0表示用）
  };

  type ProductGroup = {
    id: string; // グループID（自動生成）
    name: string; // グループ名（カテゴリ名）
    collectionIds: string[]; // ShopifyコレクションIDの配列（後方互換性のため残す）
    collectionConfigs?: CollectionConfig[]; // コレクションごとの選択商品設定
    productIds?: string[]; // 直接指定する商品ID（オプション）
    variantIds?: string[]; // 直接指定するバリアントID（SKU選択・CSVで一括登録時に使用）
    inventoryItemIds?: string[]; // 商品グループに含まれるinventoryItemIdのリスト（判定用に保存）
    createdAt: string; // 作成日時（ISO）
  };
  ```
  - **CSV一括登録**: 取り込み後は `variantIds` / `inventoryItemIds` 等に展開して保存。フォーマットは「グループ名,SKU」行。

#### ② 棚卸ID発行処理 ✅ 実装完了（2026-01-27更新）
- **画面**: `/app/inventory-count` の「棚卸ID発行」セクション
- **機能**:
  - ✅ ロケーション選択（必須、検索機能付き、空白で全ロケーション表示）
  - ✅ 対象商品グループ選択（必須、複数選択可、チェックボックス形式）
  - ✅ 「棚卸ID発行」ボタンで棚卸IDを生成
  - ✅ 棚卸ID表示形式: `#C0000`形式（ロス登録の`#L0000`と同様）
- **データ構造**:
  ```typescript
  type InventoryCount = {
    id: string; // 棚卸ID（自動生成: count_${timestamp}_${random}）
    countName?: string; // 表示用名称（#C0000形式）
    locationId: string; // ロケーションID
    locationName?: string; // ロケーション名
    productGroupId?: string; // 商品グループID（後方互換性のため残す）
    productGroupIds: string[]; // 商品グループIDの配列（複数選択対応）
    productGroupName?: string; // 後方互換性のため残す
    productGroupNames?: string[]; // 商品グループ名の配列
    inventoryItemIdsByGroup?: Record<string, string[]>; // ✅ 商品グループごとのinventoryItemIds（生成時の状態を保持、2026-01-27追加）
    status: "draft" | "in_progress" | "completed" | "cancelled";
    createdAt: string; // 作成日時（ISO）
    completedAt?: string; // 完了日時（ISO）
    groupItems?: Record<string, Array<{
      inventoryItemId: string;
      variantId?: string;
      sku?: string;
      title?: string;
      currentQuantity?: number; // 現在の在庫数
      actualQuantity?: number; // 実数
      delta?: number; // 差分（actualQuantity - currentQuantity）
    }>>; // 商品グループごとの完了データ（key: productGroupId）
    items?: Array<{
      inventoryItemId: string;
      variantId?: string;
      sku?: string;
      title?: string;
      currentQuantity?: number; // 現在の在庫数
      actualQuantity?: number; // 実数
      delta?: number; // 差分（actualQuantity - currentQuantity）
    }>; // 後方互換性のため残す（最後に完了したグループのデータ）
  };
  ```
- **注意**: 
  - `productGroupId`（単数）から`productGroupIds`（複数）に変更
  - **複数グループ対応**: `groupItems`でグループごとの完了データを管理、全グループ完了時のみ`status: "completed"`に設定
  - ✅ **商品グループ編集の影響を受けないようにする**: 棚卸ID生成時に`inventoryItemIdsByGroup`を保存し、POS UI側で商品リストを取得する際は保存された`inventoryItemIdsByGroup`を優先的に使用（2026-01-27追加）
    - これにより、商品グループを編集しても、既に生成済みの棚卸IDには影響しない
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

#### ③ 棚卸履歴表示
- **画面**: `/app/inventory-count` の「履歴」タブまたはセクション
- **表示項目**: 
  - チェックボックス（選択用）
  - 棚卸ID
  - ロケーション
  - 商品グループ（複数選択時は「グループ1, グループ2...」形式で表示）
  - ステータス（draft / in_progress / completed / cancelled）
  - 作成日時
  - 完了日時
- **フィルター機能**: 
  - ロケーションフィルター（全ロケーション / 特定ロケーション）
  - 商品グループフィルター
  - ステータスフィルター
  - 日付範囲フィルター（開始日 / 終了日）
- **CSV出力機能**: 
  - チェックボックスで選択した棚卸履歴をCSVでダウンロード
  - 詳細画面からも詳細情報をCSV出力可能
  - CSV形式: 棚卸ID, ロケーション, 商品グループ, ステータス, 作成日時, 完了日時, 商品明細（商品名, SKU, 現在在庫数, 実数, 差分等）

### 3.3 POS UIでの処理

#### 画面遷移フロー
```
棚卸ID入力画面（コンディション相当）
  ↓
商品グループ選択画面（シップメント選択相当、商品グループが複数の場合のみ）
  ↓
商品リスト画面（入庫商品リスト相当）
  ↓
確定処理（在庫絶対値調整）
```

#### ① 棚卸ID入力画面（コンディション画面相当）✅ 実装完了
- **機能**: 
  - ✅ 棚卸ID一覧を表示（未完了/完了済みタブ）
  - ✅ 棚卸IDが存在し、ステータスが `draft` または `in_progress` であることを確認
  - ✅ 商品グループが1つの場合は直接商品リストへ、複数の場合は商品グループ選択画面へ
  - ✅ 選択時にステータスを`in_progress`に更新（`draft`の場合のみ）
- **UI**: 入庫のコンディション画面（入庫ID一覧）と同じUI/UX
  - ✅ 棚卸ID表示形式: `#C0000`形式（既存データにも自動付与）
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountConditions.jsx`

#### ② 商品グループ選択画面（シップメント選択画面相当）✅ 実装完了（2026-01-27更新）
- **表示条件**: 棚卸IDに紐づく商品グループが複数の場合のみ表示
- **機能**: 
  - ✅ 商品グループ一覧を表示（入庫のシップメント選択画面と同じUI/UX）
  - ✅ 商品グループごとに状態（未処理/処理中/処理済み）と数量進捗（実数/在庫数）を表示
  - ✅ 商品グループを選択して商品リスト画面へ遷移
  - ✅ 選択時にステータスを`in_progress`に更新（`draft`の場合のみ）
  - ✅ **完了済みグループの判定**: `groupItems[productGroupId]`が存在するか、または`count.status === "completed"`の場合、`readOnly`モードで表示
  - ⏸️ 「まとめて表示」オプション（管理画面で設定可能な場合、デフォルト動作を設定、将来拡張）
- **スキップ条件**: 商品グループが1つの場合は自動で商品リスト画面へ遷移
- **管理画面設定（将来拡張）**: 
  - 商品グループが複数の場合のデフォルト動作を設定可能に
  - 選択肢: 「リスト選択（個別選択）」「まとめて表示（全グループの商品を1画面で表示）」
  - 入庫処理にも同様の設定を追加（シップメントが複数の場合のデフォルト動作）
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountProductGroupSelection.jsx`

#### ③ 商品リスト画面（入庫商品リスト相当）✅ 実装完了
- **表示**: 
  - ✅ 選択した商品グループ（カテゴリ）に含まれる商品リスト
  - ✅ **重要**: 対象ロケーションに在庫レベルがないSKUは初期表示では非表示
  - ✅ スキャンや検索入力で該当商品が見つかった場合は、リストに追加して有効化（表示・編集可能）して処理できる
- **機能**:
  - ✅ 商品をスキャンまたは手動選択（検索機能、VariantCache活用）
  - ✅ 実数を入力（初期値は0、スキャンで積み上げる方式）
  - ✅ 「データ数量反映」ボタン: 現在在庫数を実数に一括反映
  - ✅ 「リセット」ボタン: 実数を0にリセット
  - ✅ 確定ボタンで確認モーダルを表示（入庫の確定モーダルを参考）
  - ✅ 確認モーダルで確定すると在庫調整を実行
  - ✅ 在庫レベルがないSKUもスキャン/検索で追加可能
- **在庫調整処理**:
  - ✅ `inventorySetQuantities` GraphQL mutationを使用（ロス登録と同じ処理方法）
  - ✅ **絶対値処理**: 現在の在庫数に関係なく、入力した実数に在庫を設定
  - ✅ 例: 現在10個、実数8個 → 在庫を8個に設定
  - ✅ 例: 現在5個、実数10個 → 在庫を10個に設定
- **UI**: 入庫商品リスト画面と完全に同じUI/UX
  - ✅ 軽量モードボタン（ヘッダー右側、「軽量」のみ表示、色でON/OFF表現）
  - ✅ ヘッダーに「在庫更新」「全数量反映」「リセット」ボタン
  - ✅ フッターに「在庫 / 実数」表示（ボタンと上下中央揃え）
  - ✅ フッターに「超過 / 不足」表示（差分がある場合は赤色表示）
  - ✅ 予定外リスト表示（初期リストにない商品を最下部に別表示、数量1の場合は×ボタンで削除可能）
- **自動保存・復元機能**: ✅ 実装完了
  - ✅ 下書きの自動保存（lines変更時に300msデバウンスで保存）
  - ✅ 下書きの復元（マウント時に下書きを確認、条件一致時のみ復元）
  - ✅ 確定時に下書きをクリア
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### ④ 棚卸完了処理 ✅ 実装完了（2026-01-27更新）
- **機能**: 全ての商品の実数入力が完了したら「確定」ボタンで確認モーダルを表示
- **確認モーダル**: 
  - ✅ 入庫の確定モーダルを参考に実装
  - ✅ サマリー表示（在庫 / 実数 / 差分）
  - ✅ 調整対象の明細表示（1件のみ表示、「…他X件」形式）
  - ✅ 「戻る」ボタンと「確定する」ボタン
  - ✅ 空白ボタン問題を修正（slot="footer"を明示的に空にする）
- **処理**: 
  - ✅ 在庫調整を実行（`inventorySetQuantities`で絶対値設定、ロス登録と同じ方法）
  - ✅ 在庫調整と履歴更新を分離し、エラーハンドリングを改善（HTTP 400エラー修正）
  - ✅ **複数グループ対応**: `groupItems[productGroupId]`にグループごとの完了データを保存
  - ✅ **完了判定の修正**: 全`productGroupIds`の`groupItems[id]`が存在し、かつ配列の長さが0より大きい場合のみ`status: "completed"`に設定
  - ✅ 下書きをクリア
- **完了済み商品リストの編集不可対応** ✅ 実装完了（2026-01-27）
  - ✅ `readOnly`モード: `count.status === "completed"`または`groupItems[productGroupId]`が存在する場合、編集不可
  - ✅ 編集不可時の挙動: 商品追加・数量変更・削除を禁止、在庫更新・全数量反映・リセット・確定ボタンを無効化
  - ✅ 完了済みグループタップ時のフリーズ修正: `groupItems`から直接読み込み、API取得をスキップ

### 3.4 データ保存

#### 保存先
- **商品グループ**: `currentAppInstallation.metafield` (namespace: `stock_transfer_pos`, key: `product_groups_v1`)
- **棚卸ID**: `currentAppInstallation.metafield` (namespace: `stock_transfer_pos`, key: `inventory_counts_v1`)

### 3.5 実装ファイル ✅ 実装完了
- ✅ **管理画面**: `/app/routes/app.inventory-count.tsx`（設定・履歴・CSV出力を含む）
- ✅ **POS UI**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/` に実装
  - `InventoryCountConditions.jsx`: 棚卸ID入力画面
  - `InventoryCountProductGroupSelection.jsx`: 商品グループ選択画面
  - `InventoryCountList.jsx`: 商品リスト画面
  - `stocktakeApi.js`: API関数（商品検索、在庫調整、データ保存、VariantCache）
  - `StocktakeScreen.jsx`: 画面ルーター
- ✅ **エントリポイント**: 4分割後は棚卸は独立拡張（stock-transfer-stocktake）。`/extensions/stock-transfer-stocktake/src/Modal.jsx` がタイルのモーダル。タイルを開くと棚卸ID入力（コンディション相当）画面を表示。
  - ✅ 軽量モードボタンを追加（コンディション画面、商品リスト画面）
  - ✅ スキャナー処理を実装（出庫/入庫と同じ方式）

### 3.7 入庫処理UIの流用（実装時の参考）

棚卸機能のPOS UIは、入庫（受領）処理のUIをそのまま流用します。以下の対応関係で実装します：

#### 画面構成の対応関係

| 入庫処理（既存） | 棚卸処理（新規） | 説明 |
|----------------|----------------|------|
| `InboundConditions` | `InventoryCountConditions` | 棚卸ID入力画面（コンディション画面相当） |
| `InboundShipmentSelection` | `InventoryCountProductGroupSelection` | 商品グループ選択画面（シップメント選択相当） |
| `InboundList` | `InventoryCountList` | 商品リスト画面（入庫商品リスト相当） |

#### ① InventoryCountConditions（棚卸ID入力画面）

**流用元**: `InboundConditions` (7463行目～)

**変更点**:
- 入庫ID一覧 → 棚卸ID一覧
- Transfer → InventoryCount
- タブ「未受領/受領済み」→ タブ「未完了/完了済み」
- 出庫元/入庫先 → ロケーション/商品グループ
- `fetchTransfersForDestinationAll` → 棚卸ID取得API
- `onTapTransfer` → `onTapInventoryCount`（商品グループが1つの場合は直接商品リストへ、複数の場合は商品グループ選択画面へ）

**実装箇所**: 4分割後は `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountConditions.jsx` に実装

#### ② InventoryCountProductGroupSelection（商品グループ選択画面）

**流用元**: `InboundShipmentSelection` (8070行目～)

**変更点**:
- シップメント選択 → 商品グループ選択
- シップメント一覧 → 商品グループ一覧
- Transfer情報 → 棚卸ID情報
- `onSelectShipment` → `onSelectProductGroup`
- シップメントの数量情報 → 商品グループの対象SKU数（オプション）

**実装箇所**: 4分割後は `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountProductGroupSelection.jsx` に実装

**表示条件**: 棚卸IDに紐づく商品グループが複数の場合のみ表示（1つの場合は自動で商品リストへ）

#### ③ InventoryCountList（商品リスト画面）

**流用元**: `InboundList` (8346行目～)

**変更点**:
- 入庫商品リスト → 棚卸商品リスト
- 予定数/受領数 → 現在在庫数/実数
- 受領確定処理 → 在庫絶対値調整処理
- `receiveConfirm` → `inventoryCountConfirm`（絶対値処理）
- 予定外入庫/過剰入庫の警告 → 不要（絶対値処理のため）
- ヘッダーの「出庫元/入庫先」→「ロケーション/商品グループ」
- フッターの「予定/受領」→「現在在庫/実数」

**実装箇所**: 4分割後は `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx` に実装

**重要な違い**:
- **在庫調整処理**: 入庫は差分調整、棚卸は絶対値調整
- **初期表示**: 在庫レベルがないSKUは非表示（スキャン/検索で追加可能）
- **数量入力**: 実数を直接入力（現在在庫数は参考表示のみ）

#### データ構造の対応関係

| 入庫処理 | 棚卸処理 | 説明 |
|---------|---------|------|
| `inbound.selectedShipmentId` | `inventoryCount.selectedProductGroupId` | 選択中の商品グループID |
| `inbound.selectedTransferId` | `inventoryCount.selectedCountId` | 選択中の棚卸ID |
| `inbound.selectedTransferName` | `inventoryCount.selectedCountName` | 棚卸ID名 |
| `inbound.selectedOriginName` | `inventoryCount.selectedLocationName` | ロケーション名 |
| `inbound.selectedDestinationName` | `inventoryCount.selectedProductGroupName` | 商品グループ名 |

#### 実装時の注意事項

1. **appStateの拡張**: `appState` に `inventoryCount` スライスを追加
   ```typescript
   type AppState = {
     // ... 既存のスライス ...
     inventoryCount?: {
       selectedCountId: string;
       selectedCountName: string;
       selectedLocationId: string;
       selectedLocationName: string;
       selectedProductGroupId: string;
       selectedProductGroupIds: string[]; // 複数選択時
       productGroupMode: "single" | "multiple";
       selectedProductGroupName: string;
       selectedReadOnly: boolean;
       // ... その他の状態 ...
     };
   };
   ```

2. **SCREENS定数の追加**: 
   ```javascript
   const SCREENS = {
     // ... 既存の画面 ...
     INVENTORY_COUNT_COND: "inv_count_cond",
     INVENTORY_COUNT_PRODUCT_GROUP_SELECTION: "inv_count_group_selection",
     INVENTORY_COUNT_LIST: "inv_count_list",
   };
   ```

3. **メニュー画面への追加**: メニュー画面に「棚卸」ボタンを追加

4. **スキャナー処理**: 入庫処理と同じように `Modal.jsx` の `Extension` コンポーネントでスキャナーを購読し、`INVENTORY_COUNT_LIST` 画面の時だけキューに積む

5. **在庫調整API**: `inventoryAdjustQuantity` GraphQL mutationを使用（絶対値処理）

### 3.6 実装時の注意事項

#### 在庫レベルがないSKUの扱い
- **初期表示**: 対象ロケーションに在庫レベルがないSKUは商品リストに表示しない
- **スキャン/検索時**: スキャンや検索入力で該当商品が見つかった場合、リストに追加して有効化（表示・編集可能）して処理できる
- **実装方法**: 
  - 商品グループのコレクションから商品を取得する際、在庫レベルでフィルタリング
  - スキャン/検索時は在庫レベルの有無に関係なく商品を検索し、見つかった場合はリストに追加

#### 商品グループ選択画面の表示制御
- **商品グループが1つの場合**: 商品グループ選択画面をスキップして商品リスト画面に直接遷移
- **商品グループが複数の場合**: 商品グループ選択画面を表示（入庫のシップメント選択と同じUI/UX）
- **将来拡張**: 管理画面でデフォルト動作を設定可能に（「リスト選択」or「まとめて表示」）

#### 入庫処理への影響
- 棚卸機能実装時に、入庫処理にも同様の設定を追加することを検討
- シップメントが複数の場合のデフォルト動作を管理画面で設定可能にする

---

## 4. データベース設計

### 外部DB前提の全体設計（2026-02 方針）

本番で「デプロイで履歴が消えない」「管理画面を開かなくても情報取得が可能」を満たすため、**全体設計を外部DB（PostgreSQL）使用前提で組み直す**方針としました。

- **全体設計・データ洗い出し・DB選定**: **`docs/ARCHITECTURE_EXTERNAL_DB.md`** を参照してください。
  - 現状のデータ保存箇所の整理（Prisma / Metafield）
  - 在庫変動履歴以外で外部DBに寄せた方がスムーズになるデータの洗い出し（日次スナップ・ロス・棚卸・仕入・発注・設定など）
  - 外部DB前提のデータ配置方針と移行 Phase
- **おすすめのDB**: 全体設計を外部DB前提で見直し、データを増やしていく場合は **Supabase（PostgreSQL）** を推奨。Render のみで完結させたい場合は Render PostgreSQL（Add-ons）も選択肢。比較と理由は上記ドキュメントの「4. おすすめのDB」を参照。

以下は現行実装と、在庫変動履歴まわりの確定事項です。Metafield から DB への移行対象・スキーマ案は ARCHITECTURE_EXTERNAL_DB.md に記載しています。

### 4.1 現在の実装
- **Session管理**: Prisma SQLite（開発）/ 本番は PostgreSQL 必須（`/prisma/schema.prisma`）
- **在庫変動履歴**: Prisma（`InventoryChangeLog`）。本番は PostgreSQL 必須。
- **設定データ**: Shopify Metafield（`currentAppInstallation.metafield`）
- **ロス・棚卸・仕入・発注の履歴／マスタ**: 各 Metafield（250KB/値の制限あり）。外部DB移行対象は ARCHITECTURE_EXTERNAL_DB.md 参照。

### 4.2 新規データの保存方法（方針）

#### 外部DB前提の方針（2026-02）
- **永続化が必要なデータ**（セッション・在庫変動履歴・および移行対象のロス/棚卸/仕入/発注/日次スナップ等）は **PostgreSQL（外部DB）** に保存する。本番では SQLite は使わない。
- **Metafield** は、外部DBに移行するまでは現状どおり利用。移行後は該当キーは書込をやめ、DB を正とする（詳細は ARCHITECTURE_EXTERNAL_DB.md）。

#### 参考：Metafield と DB の比較（移行前の現状）
- **Metafield方式**: 実装が簡単・Shopify標準。デメリットは 250KB 制限・検索・集計のしづらさ。適用: ロス登録、棚卸設定・棚卸ID、仕入・発注履歴（現状）。
- **Prisma（PostgreSQL）方式**: 検索・集計が容易・データ量制限なし。適用: Session、在庫変動履歴（必須）。その他は段階的に移行（ARCHITECTURE_EXTERNAL_DB.md の Phase 参照）。

#### 確定事項（在庫情報実装方針 - 2026-02-06更新）

**Phase 1: 在庫高表示（合計のみ） - Metafieldベース実装**
- **在庫高（過去日付）の日次スナップショット** は、**Metafieldに保存**する（合計小売価値・合計原価のみをロケーション別に日次で集計）。
  - 理由: 合計値のみであればデータ量が少なく、Metafieldの250KB制限内に収まる見込み。
  - データ構造: `namespace: "inventory_info", key: "daily_snapshots"` に日付別のスナップショットを保存。
  - 実装確認済み: Webhook（`inventory_levels/update`）とOrders API（売上時の変動検知）の実装可能性を確認済み。

**Phase 2以降: 在庫変動履歴 - ✅ 完了（2026-02-06）**
- **在庫変動履歴（Change Log）** は、データ量と検索要件を考慮して**Prisma DB**で実装（`InventoryChangeLog`モデル）。
- **実装方式**：
  - アプリ実行分（仕入確定・キャンセル）は、在庫調整成功後に直接ログ記録
  - 入庫・出庫・ロス・棚卸は、既存の`inventory_levels/update` Webhookで検知（`admin_webhook`として記録）
  - 売上時の変動は、`orders/updated` Webhookで検知（`order_sales`として記録）
- **データ保存**：Prisma DB（SQLite開発環境 / 本番は PostgreSQL）。**本番リリース時**は Render 等のエフェメラルなディスクでは SQLite がデプロイごとに消えるため、**永続DB（PostgreSQL）の利用が必須**。**Render PostgreSQL（Add-ons）と Supabase のどちらか一方**を用意し、接続URLを `DATABASE_URL` に設定すればよい。手順・Prisma 設定例は RELEASE_REQUIREMENTS_PUBLIC_APP.md の「5. 本番で必須の2つの対策」を参照。
- **検索・フィルター**：期間・ロケーション・商品（InventoryItem ID）・アクティビティ種別でフィルター可能
- **表示件数**：最大1000件まで表示
  - 変動履歴には「どの操作が原因か」を必ず追えるように、参照IDを保存する。
  - 例: `sourceType`（inbound/outbound/loss/stocktake/purchase/admin_webhook など） + `sourceId`（Transfer IDやMetafieldエントリーID）

### 4.3 データ構造の統一

#### SettingsV1 の実装（2026-01-27更新）
```typescript
type SettingsV1 = {
  version: 1;
  destinationGroups?: DestinationGroup[]; // 非推奨（後方互換性のため残す）
  carriers: CarrierOption[];
  // 2026-02 追加予定（仕入・ロス）
  suppliers?: Array<{
    id: string;
    name: string; // サプライヤー名
    code?: string; // 任意
    sortOrder?: number;
  }>;
  lossReasons?: Array<{
    id: string;
    label: string; // ロス区分（例: 破損、紛失）
    sortOrder?: number;
  }>;
  // 実装済み設定項目
  visibleLocationIds?: string[]; // 表示ロケーション選択設定（空配列=全ロケーション表示）
  outbound?: {
    allowForceCancel?: boolean; // 強制キャンセル処理許可（デフォルト: true）
    historyInitialLimit?: number; // 履歴一覧リスト（出庫・入庫・ロス履歴）初回件数。API上限250、推奨100
  };
  inbound?: {
    allowOverReceive?: boolean; // 過剰入庫許可（デフォルト: true）
    allowExtraReceive?: boolean; // 予定外入庫許可（デフォルト: true）
    listInitialLimit?: number; // 履歴一覧リスト（出庫・入庫・ロス履歴）初回件数。API上限250、推奨100
    shipmentSelectionMode?: "list" | "all"; // シップメントが複数の場合のデフォルト動作（"list": リスト選択, "all": まとめて表示、将来拡張）
  };
  productList?: {
    initialLimit?: number; // 商品リスト（出庫・入庫・ロス登録）初回件数。lineItems上限250、推奨250
  };
  searchList?: {
    initialLimit?: number; // 検索リスト（出庫・入庫・ロス登録）初回件数。productVariants上限50、推奨50
  };
  inventoryCount?: {
    productGroupSelectionMode?: "list" | "all"; // 商品グループが複数の場合のデフォルト動作（"list": リスト選択, "all": まとめて表示、将来拡張）
  };
};
```

**注意**: 
- `outbound.historyInitialLimit`と`inbound.listInitialLimit`は、設定画面で統合して「履歴一覧リスト」として表示・設定されます
- 設定画面で変更すると、両方の値が同時に更新されます（出庫履歴・入庫履歴・ロス履歴に適用）
- `productList.initialLimit`と`searchList.initialLimit`は、出庫・入庫・ロス登録の全てに適用されます

---

## 5. 実装優先順位

### Phase 1: 管理画面の設定拡張（最優先）✅ 完了
1. ✅ 設定画面の拡張（`/app/settings.tsx`）- 完了（2026-01-27）
   - ✅ 表示ロケーション選択設定
   - ✅ 履歴一覧リスト表示件数設定（出庫・入庫・ロス履歴に適用）
   - ✅ 商品リスト表示件数設定（出庫・入庫・ロス登録に適用）
   - ✅ 検索リスト表示件数設定（出庫・入庫・ロス登録に適用）
   - ✅ 各種許可設定（強制キャンセル、過剰入庫、予定外入庫）

### Phase 2: 入出庫履歴管理画面（高優先度）
2. ✅ 履歴管理画面の作成（`/app/history.tsx`）
   - ✅ 履歴一覧表示（出庫・入庫統合表示）
   - ✅ フィルター機能（出庫ロケーション、入庫ロケーション、ステータス - 複数選択対応）
   - ✅ ページネーション（次へ/前へボタン、ページ表示）
   - ✅ モーダル表示（履歴クリックで商品リストをモーダル表示）
   - ✅ モーダルから個別CSV出力
   - ✅ 予定数/入庫数表示（分けて表示）
   - ✅ 予定外入庫表示（メモから抽出、薄い赤背景）
   - ✅ 予定外入庫を含めた数量計算（一覧表示に反映）
   - ✅ 予定外入庫の件数表示（一覧の状態横に表示）
   - ⏸️ 一括CSV出力（調整中、一時的に非表示）
   - フィルター機能
   - CSV出力機能
   - 詳細画面

### Phase 3: ロス登録機能（中優先度）✅ 完了
3. ✅ ロス登録機能の実装（POS UI・管理画面とも実装完了・エラー修正済み）
   - ✅ POS UIでのロス登録処理
     - ✅ コンディション画面（ロケーション、日付、理由、スタッフ名入力）
     - ✅ 商品リスト画面（出庫処理と完全に同じUI/UX）- **エラー修正済み**（2026-01-27、スキャナー処理を Modal.jsx に統一）
     - ✅ 履歴一覧画面（現在のロケーションで自動フィルター）
     - ✅ 在庫調整処理（`inventoryAdjustQuantity` GraphQL mutation）
     - ✅ データ保存（Metafield方式、`loss_entries_v1`）
   - ✅ 管理画面でのロス登録履歴表示（`/app/loss` 実装済み・コード確認済み）
   - ✅ CSV出力機能（実装済み）
   - ✅ キャンセル機能（実装済み、在庫を戻す処理も含む）

### Phase 4: 棚卸機能（中優先度）✅ 完了
4. ✅ 棚卸機能の実装（管理画面・POS UIとも実装完了）
   - ✅ 管理画面での商品グループ設定（実装済み）
   - ✅ 管理画面での棚卸ID発行処理（実装済み、複数商品グループ選択対応済み）
   - ✅ 管理画面での棚卸履歴表示（実装済み）
   - ✅ POS UIでの棚卸処理（実装済み・コード確認済み）
     - ✅ 棚卸ID入力画面（`InventoryCountConditions.jsx`）
     - ✅ 商品グループ選択画面（`InventoryCountProductGroupSelection.jsx`、商品グループが複数の場合のみ）

### Phase 5: 在庫情報（在庫高表示・変動履歴）✅ 完了（2026-02-06完了）
5. 🔄 在庫情報機能の実装
   - ✅ **Phase 5-1: 在庫高表示（合計のみ）** - Metafieldベース実装（2026-02-06完了）
     - ✅ 日次スナップショット保存機能（Metafieldに合計小売価値・合計原価をロケーション別に保存）
       - ✅ 日次バッチAPI（`/api/inventory-snapshot-daily`）の実装（Cronジョブから呼び出し可能）
       - ✅ ショップのタイムゾーンに基づく日付計算
       - ✅ 前日のスナップショットを自動保存（日付変更時に実行）
     - ✅ 在庫高表示画面（`/app/inventory-info`）の作成
       - ✅ 日付選択（今日はリアルタイム、過去日付はスナップショット）
       - ✅ ロケーション選択（複数選択対応）
       - ✅ 最初のスナップショット日付以降の日付選択制限
       - ✅ 履歴確認可能日付の可視化（YYYY/MM/DD形式で表示）
     - ✅ 日付指定での過去在庫高表示（Metafieldから取得）
     - ✅ ロケーション別サマリー表示
       - ✅ ロケーション名
       - ✅ 合計数量
       - ✅ 販売価格合計（上代合計）
       - ✅ 割引前価格合計
       - ✅ 原価合計
       - ✅ 全ロケーション合計のサマリー表示
     - ✅ CSV出力機能
       - ✅ ロケーション別サマリーのCSV出力
       - ✅ 日本語ヘッダー（日付、モード、ショップ、ロケーションID、ロケーション名、合計数量、販売価格合計、割引前価格合計、原価合計）
       - ✅ モード列（「現在」= リアルタイム、「確定」= スナップショット）
       - ✅ 合計行を含むCSV出力
       - ✅ CSV出力ボタンを合計タイトル行に配置
   - ✅ **Phase 5-2: 在庫変動履歴** - 完了（2026-02-06完了）
     - ✅ **在庫変動履歴記録の共通ユーティリティ関数**
       - ✅ `app/utils/inventory-change-log.ts` に共通関数を実装
       - ✅ `logInventoryChange`: 単一の在庫変動を記録
       - ✅ `logInventoryChangesFromAdjustment`: 在庫調整の結果から複数商品の変動を記録
       - ✅ `getShopTimezoneAndDate`: ショップタイムゾーンと日付を取得
       - ✅ `getInventoryItemInfo`: InventoryItemからSKUとvariantIdを取得
       - ✅ `getLocationName`: Locationからロケーション名を取得
       - ✅ `getVariantInfo`: ProductVariantからInventoryItem IDとSKUを取得
     - ✅ **アプリ実行分からの変動履歴記録**
       - ✅ 仕入確定時（`executePurchaseReceive`）にログ記録（`purchase_entry`）
       - ✅ 仕入キャンセル時（`executePurchaseCancel`）にログ記録（`purchase_cancel`）
       - ✅ 入庫・出庫・ロス・棚卸は既存の`inventory_levels/update` Webhookで検知（`admin_webhook`として記録）
     - ✅ **Webhook実装**
       - ✅ `inventory_levels/update` Webhook（既存実装を活用、`admin_webhook`として記録）
       - ✅ `orders/updated` Webhook（売上時の変動検知、`order_sales`として記録）
       - ✅ 注文履行時の在庫変動を検知し、履行された商品ごとにログ記録
       - ✅ idempotencyKeyによる二重登録防止
     - ✅ **変動履歴一覧表示**
       - ✅ タブUI実装（設定画面と同じスタイル、在庫高/在庫変動履歴を切り替え）
       - ✅ フィルターUI（左にフィルター、右にリスト、他の管理画面と統一）
       - ✅ 期間フィルター（開始日・終了日、縦並び表示）
       - ✅ ロケーション選択（チェックボックス形式、複数選択対応）
       - ✅ 商品検索（SKU・商品名・JANで検索、複数選択対応）
       - ✅ 選択済み商品の表示（検索結果エリア内にインライン表示）
       - ✅ 選択解除ボタン（選択済み商品を一括解除）
       - ✅ アクティビティ種別フィルター（チェックボックス形式、複数選択対応）
       - ✅ 並び順選択（新しい順/古い順）
       - ✅ フィルター適用ボタン（URLパラメータ更新）
       - ✅ 最大1000件まで表示
     - ✅ **日付選択の制限**
       - ✅ ログの最初の日付より前は選択不可（`firstChangeHistoryDate`を取得）
       - ✅ ログが1件もない場合は、今日の日付より前は選択不可
       - ✅ 開始日の初期値：ログがある場合は直近30日（ログ最初の日付より前の場合はログ最初の日付）、ログが無い場合は今日
       - ✅ 終了日の初期値：今日
     - ✅ **CSV出力機能**
       - ✅ 発生日時、SKU、ロケーション、アクティビティ、変動数、変動後在庫数、参照ID、備考を含むCSV出力（2026-02-13 に変動後数量→変動後在庫数に文言変更）
       - ✅ 日本語ヘッダー
       - ✅ BOM付きUTF-8形式
       - ✅ ファイル名に期間を含む（`在庫変動履歴_YYYY-MM-DD.csv` または `在庫変動履歴_YYYY-MM-DD_YYYY-MM-DD.csv`）
     - ✅ **UI/UX調整**
       - ✅ 日付入力の縦並び表示（開始日と終了日を縦に配置）
       - ✅ 日付入力の幅100%（ラベルは固定幅、入力欄は残り幅いっぱい）
       - ✅ 商品検索UIの改善（仕入画面と同じUIに統一）
       - ✅ 商品検索ボタンのサイズ調整（小さく）
       - ✅ 選択済み/選択解除ボタンの追加
       - ✅ 商品リストの間隔調整（ロケーション選択と同じ間隔に統一）
       - ✅ フィルター適用ボタンのUI統一（他の管理画面と統一）
     - ✅ **バグ修正**
       - ✅ ロス画面の`pageInfo`エラー修正（loaderから`pageInfo`を取得するように修正）
       - ✅ 日付初期値の調整（ログが無い場合の処理を追加）
       - ✅ カレンダーのmin属性の調整（在庫変動履歴の最初の日付のみを使用）
     - ✅ **データベーススキーマ**
       - ✅ `InventoryChangeLog`モデル（Prisma）
       - ✅ フィールド：shop, timestamp, date, inventoryItemId, variantId, sku, locationId, locationName, activity, delta, quantityAfter, sourceType, sourceId, adjustmentGroupId, idempotencyKey, note
       - ✅ アクティビティ種別：`inbound_transfer`, `outbound_transfer`, `loss_entry`, `inventory_count`, `purchase_entry`, `purchase_cancel`, `order_sales`, `refund`, `admin_webhook`
       - ✅ ユニーク制約：`shop_idempotencyKey`（二重登録防止）
       - ✅ インデックス：shop, date, inventoryItemId, locationId, activity

---

## 6. 実装時の注意事項

### 6.1 既存機能への影響
- 既存の出庫・入庫機能を壊さないよう注意
- 設定項目のデフォルト値は既存の動作を維持するように設定

### 6.2 パフォーマンス
- 履歴一覧の表示件数に制限を設ける（ページネーション対応）
- 大量データのCSV出力は非同期処理を検討

### 6.3 エラーハンドリング
- 在庫調整時のエラーを適切に処理
- キャンセル処理時の差分調整を確実に実行

### 6.4 UI/UX
- Shopify Polarisデザインガイドラインに準拠
- POS UI Extensionの制約を遵守
- タッチ操作に最適化
- **文言・UIトンマナの統一**: 本文冒頭「文言・UIトンマナの統一（必須）」に従い、他画面・同一機能内で文言およびUIのトーン＆マナーを必ず統一する。

---

## 7. 確認事項

### 7.1 現状コードの確認結果 ✅（2026-01-27更新）
- [x] 出庫履歴リストの現在の表示件数: **100件/ページ**（`fetchTransfersForOriginAll`、設定で変更可能）
- [x] 入庫リストの現在の表示件数: **100件/ページ**（設定で変更可能、`outbound.historyInitialLimit`と`inbound.listInitialLimit`で統合管理）
- [x] ロス履歴リストの表示件数: **設定画面の履歴一覧リスト設定に従う**（`outbound.historyInitialLimit`と`inbound.listInitialLimit`で統合管理）
- [x] 商品リストの現在の表示件数: **250件（初期）**、20件ずつ追加読み込み（`candidatesDisplayLimit`、設定で変更可能、`productList.initialLimit`）
- [x] 検索リストの現在の表示件数: **50件（初期）**（設定で変更可能、`searchList.initialLimit`、出庫・入庫・ロス登録に適用）
- [x] 強制キャンセル処理の現在の実装状況: **実装済み**（noteに"[強制キャンセル]"が含まれているかで判定、設定で許可/不許可を切り替え可能）
- [x] 過剰入庫・予定外入庫の現在の実装状況: **実装済み**（監査ログで管理、`over`と`extras`として処理、設定で許可/不許可を切り替え可能）

### 7.2 設計判断が必要な項目
- [x] 管理画面のURL構造: **決定済み**（4つのページに分割）
- [ ] ロス登録・棚卸のデータ保存方法（Metafield vs Prisma）
- [ ] 商品グループのネスト機能の必要性
- [ ] CSV出力の詳細フォーマット

---

## 8. 次のステップ

1. ✅ **現状コードの確認**: 完了（表示件数、強制キャンセル、過剰入庫・予定外入庫の実装状況を確認）
2. ✅ **管理画面の構造**: 決定済み（4つのページに分割）
3. ✅ **ロス登録機能のエラー修正**: **完了・機能検証完了**（2026-01-27）
   - エラー: `undefined is not an object (evaluating 'Object.prototype.hasOwnProperty.call(e,t)')`
   - 発生タイミング: コンディション画面から「次へ」を押した瞬間
   - 根本原因: スキャナー処理の実装場所の違い（出庫/入庫は`Modal.jsx`で開始、ロス登録は`LossProductList`内で開始）
   - 修正内容: スキャナー処理を`Modal.jsx`に移動、出庫/入庫と同じ実装に統一
   - 修正状況: ✅ 完了（機能検証完了）
4. ✅ **自動保存・復元機能の改善**: **完了**（2026-01-27）
   - ✅ ロスコンディション画面: 復元時にトースト表示、商品リストから戻った時に復元
   - ✅ 出庫コンディション画面: 自動保存・復元機能を実装（ロス登録と同様）
5. ✅ **配送番号のスキャン機能**: **完了**（2026-01-27）
   - ✅ 出庫コンディション画面でスキャンした際に配送番号に自動入力
   - ✅ 確定モーダル内でもスキャン可能
6. ✅ **スキャナーのトースト整理**: **完了**（2026-01-27）
   - ✅ 不要なデバッグ用トーストを削除
7. **棚卸機能（POS UI）の実装**: **✅ 完了**（コード確認済み 2026-02）
   - [x] 棚卸ID入力画面（`InventoryCountConditions.jsx`）
   - [x] 商品グループ選択画面（`InventoryCountProductGroupSelection.jsx`）
   - [x] 商品リスト画面（`InventoryCountList.jsx`）
   - [x] 在庫絶対値調整処理（`inventorySetQuantities`）
   - [x] 在庫レベルがないSKUの扱い（スキャン/検索で追加可能）
   - [x] 管理画面での棚卸ID発行処理の複数商品グループ選択対応
8. **設計判断**: データ保存方法、商品グループのネスト機能、CSV出力フォーマット等を決定
9. **実装開始**: Phase 1から順次実装
   - ✅ ナビゲーションメニューの更新（`/app/routes/app.tsx`）- 完了
   - ✅ 各管理画面ページの実装 - 完了
10. **テスト**: 各Phase完了後にテスト実施
11. **ドキュメント更新**: 実装完了後にREADME等を更新

---

## 9. 実装サマリー

### 9.1 管理画面の構成（4つのページ）

#### ① TOP（設定）: `/app/settings` ✅ 実装完了
- **ファイル**: `/app/routes/app.settings.tsx`
- **実装済み設定項目**: 
  - ✅ 店舗グループ（destinationGroups）設定（非推奨、後方互換性のため残す）
  - ✅ 配送会社（carriers）設定
  - ✅ 表示ロケーション選択設定（`visibleLocationIds`）
  - ✅ 出庫：強制キャンセル処理許可設定（`outbound.allowForceCancel`）
  - ✅ 入庫：過剰入庫許可設定（`inbound.allowOverReceive`）
  - ✅ 入庫：予定外入庫許可設定（`inbound.allowExtraReceive`）
  - ✅ 履歴一覧リスト表示件数設定（`outbound.historyInitialLimit`、`inbound.listInitialLimit`、出庫・入庫・ロス履歴に適用）
  - ✅ 商品リスト表示件数設定（`productList.initialLimit`、出庫・入庫・ロス登録に適用）
  - ✅ 検索リスト表示件数設定（`searchList.initialLimit`、出庫・入庫・ロス登録に適用）
- **データ保存**: `SettingsV1` 型で `currentAppInstallation.metafield` に保存

#### ② 入出庫履歴: `/app/history`
- **新規ファイル**: `/app/routes/app.history.tsx`（一覧画面）、`/app/routes/app.history.$id.tsx`（詳細画面、オプション）
- **機能**: 履歴一覧表示、フィルター、CSV出力、詳細表示
- **データ取得**: GraphQL `inventoryTransfers` クエリ + 監査ログ

#### ③ ロス登録履歴: `/app/loss`
- **ファイル**: `/app/routes/app.loss.tsx`（一覧画面、実装済み）
- **機能**: 履歴一覧表示、フィルター、CSV出力、詳細モーダル表示
- **データ保存**: `currentAppInstallation.metafield` (key: `loss_entries_v1`)
- **POS UI**: `/extensions/stock-transfer-loss/src/screens/loss/` に実装
  - ✅ **商品リスト画面**: 実装済み・エラー修正済み（2026-01-27）
- **在庫調整**: `inventoryAdjustQuantity` GraphQL mutation（マイナス値で処理）

#### ④ 棚卸: `/app/inventory-count` ✅ 実装完了（確定処理のエラー修正中）
- **ファイル**: `/app/routes/app.inventory-count.tsx`（設定・履歴・CSV出力を含む）
- **実装状況**: ✅ 管理画面は実装完了、✅ POS UIも実装完了（確定処理のエラー修正中）
- **機能**: 
  - ✅ 商品グループ設定（カテゴリ設定、コレクション選択）
  - ✅ 棚卸ID発行（ロケーション選択、商品グループ複数選択対応）
  - ✅ 履歴一覧表示、フィルター、CSV出力
  - ✅ 棚卸ID表示形式: `#C0000`形式（既存データにも自動付与）
- **データ保存**: 
  - ✅ 商品グループ: `currentAppInstallation.metafield` (key: `product_groups_v1`)
  - ✅ 棚卸ID: `currentAppInstallation.metafield` (key: `inventory_counts_v1`)
- **POS UI**: ✅ `/extensions/stock-transfer-stocktake/src/screens/stocktake/` に実装完了
  - ✅ 棚卸ID入力画面（コンディション画面相当）
  - ✅ 商品グループ選択画面（シップメント選択相当、商品グループが複数の場合のみ）
  - ✅ 商品リスト画面（入庫商品リスト相当）
  - ✅ 確定モーダル（入庫の確定モーダルを参考）
  - ✅ 自動保存・復元機能（下書きの自動保存・復元）
  - ✅ VariantCache活用（スキャン時の商品検索を高速化）
  - ✅ 軽量モード（画像OFF機能）
- **在庫調整**: ✅ `inventorySetQuantities` GraphQL mutation（ロス登録と同じ処理方法、絶対値設定）

### 9.5 実装優先順位（2026-01-27更新）
1. **Phase 1（最優先）**: 管理画面の構成 ✅ 完了
   - ✅ TOP（設定）: `/app/settings` の拡張（完了）
   - ✅ 入出庫履歴: `/app/history` の作成（完了）
   - ✅ ロス登録履歴: `/app/loss` の作成（完了）
   - ✅ 棚卸: `/app/inventory-count` の作成（完了）
2. **Phase 2（高優先度）**: POS UI機能の実装 ✅ 完了
   - ✅ ロス登録機能（POS UI）（完了、エラー修正済み）
   - ✅ 棚卸機能（POS UI）（実装完了、確定処理のエラー修正中）

---

## 10. 確認事項と判断が必要な項目

### 10.1 設計判断が必要な項目
- [x] 管理画面のURL構造: **決定済み**
  - `/app/settings` - TOP（設定）
  - `/app/history` - 入出庫履歴
  - `/app/loss` - ロス登録履歴
  - `/app/inventory-count` - 棚卸（設定・履歴）
- [ ] ロス登録・棚卸のデータ保存方法（Metafield vs Prisma）
  - **推奨**: Phase 1はMetafield方式で実装、必要に応じてPrismaに移行
- [ ] 商品グループのネスト機能の必要性
  - **判断**: まずはフラットな構造で実装、必要に応じてネスト機能を追加
- [ ] CSV出力の詳細フォーマット
  - **判断**: 基本的な項目（ID, 日付, ロケーション, 商品明細等）を出力、必要に応じて拡張

### 10.2 技術的な確認事項（2026-01-27更新）
- [ ] Metafieldのデータ量制限（大量の履歴データを保存する場合）
- [ ] CSV出力時のパフォーマンス（大量データの処理）
- [ ] 在庫調整時のエラーハンドリング（同時更新の競合等）
- [x] ✅ ロス登録機能の商品リスト画面の初期化エラー: **修正完了・機能検証完了**（2026-01-27）
  - エラー: `undefined is not an object (evaluating 'Object.prototype.hasOwnProperty.call(e,t)')`
  - 発生タイミング: コンディション画面から「次へ」を押した瞬間
  - 根本原因: スキャナー処理の実装場所の違い（出庫/入庫は`Modal.jsx`で開始、ロス登録は`LossProductList`内で開始）
  - 修正内容: スキャナー処理を`Modal.jsx`に移動、出庫/入庫と同じ実装に統一
  - 修正状況: ✅ 完了（機能検証完了）
- [x] ✅ 自動保存・復元機能の改善: **完了**（2026-01-27）
  - ロスコンディション画面: 復元時にトースト表示、商品リストから戻った時に復元
  - 出庫コンディション画面: 自動保存・復元機能を実装
- [x] ✅ 配送番号のスキャン機能: **完了**（2026-01-27）
  - 出庫コンディション画面と確定モーダル内でスキャン可能
- [x] ✅ 棚卸機能の確定処理: **修正完了**（2026-01-27）
  - 在庫調整と履歴更新を分離、エラーハンドリング改善済み。ロス登録と同様 `inventorySetQuantities` で絶対値設定

---

## 11. 参考情報

### 11.1 現状コードの主要な実装箇所
- **設定管理**: `/app/routes/app.settings.tsx`
- **ナビゲーション**: `/app/routes/app.tsx`（ナビゲーションメニューの更新が必要）
- **出庫処理**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`（4分割後は出庫専用。OutboundHistoryConditions, OutboundHistoryDetail, OutboundShipmentSelection 等）
  - ✅ 出庫コンディション画面: 自動保存・復元機能実装済み（2026-01-27）
  - ✅ 配送番号のスキャン機能実装済み（出庫コンディション画面、確定モーダル内）
  - ✅ 出庫マルチシップメント挙動: `docs/OUTBOUND_MULTI_SHIPMENT_BEHAVIOR.md` に定義。編集モーダルから「シップメントを確定」削除、リストの「確定する」で統一。
  - ✅ 出庫履歴一覧: 入庫リストと同型の行単位レイアウト（`docs/INBOUND_VS_OUTBOUND_LIST_LAYOUT.md`）。状態｜数量行の改行防止、未確定：1 表示（shipments 正規化）、履歴一覧から詳細を開くときのフッター（historyFromShipmentSelection: false）。
  - ✅ 仮想行・配送情報・確定2種（2026-02）: Transfer lineItems を仮想行（#T0127-L）で表示、仮想行タップ時は lineItems のみ表示。OutboundList に「配送情報」ボタン・モーダル。複数シップメント追加・編集時は確定モーダルを「確定」「下書き」の2種に。「在庫再取得」→「在庫更新」に名称変更。`docs/OUTBOUND_CONFIRM_FLOWS.md`、`docs/OUTBOUND_TRANSFER_VS_SHIPMENT_STATUS.md` 参照。
  - ✅ 配送一覧フッター（2026-02）: 左＝戻る、中央＝再読込、右＝キャンセル。キャンセル不可（TRANSFERRED/CANCELED）時はキャンセルボタンをグレーアウト。キャンセル可時はタップで確認モーダル（履歴商品リストと同じ）表示後、キャンセル処理を実行。
  - ✅ 全拡張でボタン表記「再取得」→「再読込」に統一（「取得中...」→「読込中...」含む）。商品リストヘッダーは検索枠以外のボタンを上下中央配置。
- **入庫処理**: `/extensions/stock-transfer-inbound/src/Modal.jsx`（4分割後は入庫専用。InboundConditions, InboundShipmentSelection, InboundListScreen 等）
  - ✅ **REFERENCE 整合（2026-02）**: Modal_REFERENCE.jsx の入庫部分との差分を `docs/INBOUND_REFERENCE_DIFF_ITEMS.md` に整理。確定処理・確定後遷移・transferForShipment・listLimit・processLogCallback・モーダル（onPress・警告「確認しました」は現行維持）・監査ログの extras を REFERENCE に合わせて反映済み。
  - ✅ 入庫リストの Jt/Ot 等 TDZ 対策は InboundListScreen.jsx でモジュールレベル関数化・dialog 宣言順等を反映済み（`docs/INBOUND_LIST_SCREEN_COMPLETE_CHECK.md` 参照）。
  - ✅ **確定済み時の検索・数量グレーアウト・画像表示は有効（2026-02）**: 確定済み（readOnly）の InboundList で検索枠と数量ボタン（−／数値／＋）をグレーアウト。画像表示トグルは確定済みでも有効のまま（readOnly の影響から除外）。InboundUiParts.jsx の QtyControlCompact_3Buttons に disabled 対応、renderInboundShipmentItems_／InboundAddedLineRow に readOnly を渡す。
- **監査ログ**: 入庫拡張内（readInboundAuditLog, appendInboundAuditLog 等）
- **ロス登録**: `/extensions/stock-transfer-loss/src/screens/loss/`（4分割後はロス専用。LossConditions, LossProductList, LossHistoryList 等）
  - ✅ 自動保存・復元機能実装済み（2026-01-27）
  - ✅ スキャナー処理を Modal に統一。棚卸関連ファイルは削除済み。
  - ✅ 画像表示の連動（2026-02）: 履歴一覧フッター中央・履歴詳細ヘッダー右に画像表示ボタンを追加。LossScreen から LossHistoryList に liteMode/onToggleLiteMode を渡し、ロス内で連動。
- **棚卸**: `/extensions/stock-transfer-stocktake/src/`（4分割後は棚卸専用。StocktakeScreen, InventoryCountConditions 等）
  - ✅ 画像表示ON/OFFをコンディションと商品リストで連動（2026-02）: StocktakeScreen から InventoryCountList に liteMode/onToggleLiteMode を渡し、親の設定を優先。
- **POS画像表示の設置箇所一覧**: 出庫・入庫・ロス・棚卸で画像表示を設置している画面・箇所の一覧は `docs/POS_IMAGE_DISPLAY_PLACEMENT.md` に記載。

### 11.4 ナビゲーションメニューの更新
`/app/routes/app.tsx` のナビゲーションメニューを以下のように更新する必要があります：

```tsx
<s-app-nav>
  <s-link href="/app">設定</s-link>
  <s-link href="/app/inventory-info">在庫情報</s-link>
  <s-link href="/app/history">入出庫</s-link>
  <s-link href="/app/purchase">仕入</s-link>
  <s-link href="/app/loss">ロス</s-link>
  <s-link href="/app/order">発注</s-link>
  <s-link href="/app/inventory-count">棚卸</s-link>
</s-app-nav>
```

**注意**: `/app` (Home) は `/app/settings` にリダイレクトするように実装済み（`/app/routes/app._index.tsx` で `redirect("/app/settings")` を実行）

### 11.2 GraphQL API
- **在庫調整**: `inventoryAdjustQuantity` mutation
- **Transfer取得**: `inventoryTransfers` query
- **Shipment取得**: `inventoryShipment` query
- **商品検索**: `productVariants` query

### 11.3 データ構造
- **SettingsV1**: `/app/routes/app.settings.tsx` で定義
- **監査ログ**: `/extensions/stock-transfer-tile/src/Modal.jsx` で定義（INBOUND_AUDIT_NS, INBOUND_AUDIT_KEY）

---

## 12. 最新の修正履歴（2026-01-27）

### 12.1 UI改善（2026-01-27）

#### ① タイル・メニュータイトルの変更 ✅ 完了
- **タイルタイトル**: 「ロス・棚卸」→「在庫調整」
- **タイルサブタイトル**: 「ロス登録/棚卸」→「ロス / 棚卸」
- **メニュータイトル**: 「ロス・棚卸」→「メニュー」
- **実装ファイル**: 
  - `/extensions/stock-transfer-loss/src/Tile.jsx`
  - `/extensions/stock-transfer-loss/src/Modal.jsx`

#### ② ロス登録コンディション画面の改善 ✅ 完了
- **理由ボタンのレイアウト**: 縦並び→横3列で均等に表示
- **実装ファイル**: `/extensions/stock-transfer-loss/src/screens/loss/LossConditions.jsx`

#### ③ 棚卸商品グループリストの改善 ✅ 完了
- **棚卸ID表示**: ID数値→名称（#C0000形式）で表示
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountProductGroupSelection.jsx`

#### ④ 棚卸商品リストの改善 ✅ 完了
- **フッター表示**: 「現在在庫」→「在庫」に変更、差分を改行して赤色表示
- **ヘッダーボタン**: 「軽量ON/OFF」→「軽量」のみ表示（色でON/OFF表現）、「在庫更新」ボタンを追加（旧「在庫再取得」、2026-02 名称変更）
- **予定外リスト**: 初期リストにない商品を最下部に別表示、数量1の場合は×ボタンで削除可能
- **検索リストの数量ボタン**: -数字+形式に変更（直接数字入力可能）
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### ⑤ 在庫更新機能の改善 ✅ 完了（ボタン名称は 2026-02 に「在庫再取得」→「在庫更新」に変更）
- **問題**: 在庫更新時に商品リストが消えてしまう、在庫数が更新されない
- **修正内容**:
  - `refreshing`状態を追加（出庫リストと同じ方式）
  - `stockLoading`フラグを使用して在庫数部分だけ「…」を表示
  - キャッシュを無効化するオプション（`noCache: true`）を追加
  - 在庫更新時に数量（actualQuantity）を保持し、在庫数（currentQuantity）だけを更新
- **実装ファイル**: 
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js`

#### ⑥ 確定モーダルの改善 ✅ 完了
- **調整対象リスト**: 最大10件→1件のみ表示（「…他X件」形式）
- **空白ボタン問題**: `slot="footer"`を明示的に空にして解決
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### ⑦ 確定処理のエラーハンドリング改善 ✅ 完了
- **問題**: HTTP 400エラーが発生しても在庫調整が実行されてしまう
- **修正内容**:
  - 在庫調整（`adjustInventoryToActual`）と履歴更新（`writeInventoryCounts`）を分離
  - 在庫調整が失敗した場合は処理を中断
  - 在庫調整が成功しても履歴更新が失敗した場合は警告を表示
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### ⑧ 数量モーダルのレイアウト改善 ✅ 完了
- **問題**: 削除ボタンと戻るボタンの順序が不自然、幅が統一されていない
- **修正内容**:
  - レイアウト順序: 下線→削除ボタン→下線→戻るボタン→確定ボタン
  - 削除ボタンと戻るボタンの幅を統一（`padding="none"`を設定）
  - `slot="footer"`を明示的に空にして空白ボタンを防止
- **実装ファイル**: 
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`
  - `/extensions/stock-transfer-loss/src/screens/loss/LossProductList.jsx`

#### ⑨ 管理画面UI改善（2026-01-27）✅ 完了
- **商品グループ設定の改善**:
  - ✅ コレクション検索機能: 大量のコレクションがある場合を想定し、検索で候補を表示
  - ✅ コレクション内商品の個別選択: コレクション選択時にモーダルで商品リストを表示、デフォルトは全選択、チェックを外すと対象外
  - ✅ 選択数/合計数の表示: コレクション名の横に「選択数 / 合計数」を表示（例: `5 / 10`）
  - ✅ グループ合計数量の表示: 登録済み商品グループに「合計: 選択 X / Y」を表示
  - ✅ コレクション名をクリックすると、選択商品の確認・編集が可能
- **棚卸ID発行の改善**:
  - ✅ ロケーション検索機能: 検索で候補を表示、空白で全ロケーション表示
- **履歴画面の改善**:
  - ✅ 入出庫履歴・ロス登録履歴とUIを統一（フィルター、モーダル表示、CSV出力）
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

#### ⑫ 商品グループ設定UI改善（2026-01-27）✅ 完了
- **二分割レイアウトの実装**:
  - ✅ 左側（約300px固定幅）: グループ名入力 + 「グループを追加する」ボタン + 編集モード時のコレクション選択フォーム
  - ✅ 右側（残りの幅）: 登録済み商品グループのリスト（各グループにコレクションリストと商品数量を表示）
- **コレクション表示の改善**:
  - ✅ ボタン形式から画像カード形式に変更
  - ✅ 横並びから縦並びのカード形式に変更（画像・タイトル・数量が横並びの横長カード）
  - ✅ 画像サイズ: 40px × 40px（編集モード時と登録済みグループ内で統一）
  - ✅ 画像がない場合は、コレクション名の頭文字を表示
- **右側のコレクションリストから直接編集機能**:
  - ✅ 登録済み商品グループ内のコレクションリストをクリックするとモーダルが開く
  - ✅ モーダルで商品選択を変更して確定すると、直接その商品グループが更新される（編集モードに入る必要がない）
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

#### ⑬ 棚卸ID生成時の商品リスト保存機能（2026-01-27）✅ 完了
- **目的**: 商品グループを編集しても、既に生成済みの棚卸IDには影響しないようにする
- **実装内容**:
  - ✅ 棚卸ID生成時に、選択された商品グループの`inventoryItemIds`を`inventoryItemIdsByGroup`に保存
  - ✅ `InventoryCount`型に`inventoryItemIdsByGroup`フィールドを追加（商品グループごとの`inventoryItemIds`を保存）
  - ✅ POS UI側の`fetchProductsByGroups`関数を修正して、`inventoryItemIdsByGroup`が指定されている場合はそれを使用
  - ✅ `InventoryCountList.jsx`で`fetchProductsByGroups`を呼び出す際に、`count.inventoryItemIdsByGroup`を渡すように修正
- **動作**:
  - **生成済みの棚卸ID**: `inventoryItemIdsByGroup`に保存された生成時の商品リストを使用
  - **商品グループを編集後**: 既存の棚卸IDは生成時の商品リストを使用するため、影響なし
  - **新規生成の棚卸ID**: 編集後の商品グループの状態を使用
- **実装ファイル**: 
  - `/app/routes/app.inventory-count.tsx`
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js`
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### ⑩ 複数グループ対応・完了判定修正（2026-01-27）✅ 完了
- **問題1**: 2つ以上の商品グループを持っていて片方だけ処理済みで他が未処理のものが完了済みに振り分けられている
  - **原因**: 完了判定が`Array.isArray(groupItems[id])`のみで、空配列でも完了扱いになっていた
  - **修正内容**: `Array.isArray(items) && items.length > 0`で、配列が存在し、かつ長さが0より大きい場合のみ完了と判定
- **問題2**: 完了済みの商品リストも編集できるようになっている
  - **原因**: `readOnly`判定が`groupItems[productGroupId]`の存在のみで、`count.status === "completed"`の場合を考慮していなかった
  - **修正内容**: 
    - `readOnly`判定を`readOnlyProp || count?.status === "completed"`に変更
    - `InventoryCountProductGroupSelection`でも`count.status === "completed"`を考慮
    - 完了済みグループタップ時のフリーズ修正: `groupItems`から直接読み込み、API取得をスキップ
- **実装ファイル**: 
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountProductGroupSelection.jsx`

#### ⑪ 棚卸機能のバグ修正・データ保存改善（2026-01-27）⏸️ 修正中
- **問題1**: 管理画面で完了しているグループが未完了と表示される
  - **原因**: `groupItems[groupId]`の存在チェックが不十分
  - **修正内容**: 
    - `isGroupCompleted`ロジックを改善: `groupId && groupItemsMap[groupId] && Array.isArray(groupItemsMap[groupId])`をチェック
    - `groupItemsFromMap.length > 0`で完了判定
- **問題2**: アプリ（まとめて表示）で完了しているグループも未完了と表示され、数量も反映されていない
  - **原因**: 
    - `groupItems[groupId]`から読み込んだデータの`currentQuantity`と`actualQuantity`が正しく設定されていない可能性
    - `barcode`フィールドが保存されていない
  - **修正内容**: 
    - `barcode`フィールドを`linesSnapshot`、`entry`、`mergedEntry`に追加
    - `handleComplete`で`barcode`を保存するように修正
    - 完了済みアイテムを読み込む際に`isReadOnly: true`を明示的に設定
- **問題3**: アプリ（グループごとに表示）で処理済みをタップしても全てのグループの商品一覧が表示される
  - **原因**: `storedItemsFromItems`が使用されている（`count.items`が全グループのデータを含んでいる）
  - **修正内容**: 
    - `storedItemsFromItems`の使用条件を修正: `!isMultipleGroups && !storedItemsFromGroup`の場合のみ使用
    - `storedItemsFromGroup`が存在する場合は、必ず`storedItemsFromGroup`を優先
- **問題4**: 管理画面のモーダルに「グループ名」列が表示されない
  - **修正内容**: 
    - テーブルヘッダーに「商品グループ」列を追加
    - 列を「商品グループ、商品名、SKU、JAN、オプション1、オプション2、オプション3、在庫、実数、差分」に変更
- **問題5**: `writeInventoryCounts`の重複呼び出し
  - **原因**: `handleComplete`内で`writeInventoryCounts`が2回呼ばれていた
  - **修正内容**: 重複呼び出しを削除
- **問題6**: ビルドエラー（`Unexpected "else"`）
  - **原因**: `if (itemsToAdjust.length === 0)`のブロック内で`else`ブロックが重複していた
  - **修正内容**: 重複した`else`ブロックを削除
- **実装ファイル**: 
  - `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`
  - `/app/routes/app.inventory-count.tsx`
- **修正状況**: ✅ 修正完了（2026-01-27）

### 12.16 POS入庫・出庫のリスト戻り時バグ修正（2026-02）✅ 完了

入庫確定後や出庫送信後にリストに戻り、別IDを開いた際に「先程確定した商品リストが表示されて別IDの商品が見れない」という現象の修正。

#### 要因
- **入庫**: 入庫確定後に入庫条件画面（INBOUND_COND）に戻る際、`inbound` の `selectedTransferId` / `selectedShipmentId` 等をクリアしていなかった。このため「続ける」で再度入庫リストを開くと前回確定したIDが選ばれたままになり、前の商品リストが表示されていた。
- **下書き復元**: 入庫の下書きは transferId 別キーで保存され、確定時に `clearInboundDraft` で削除されている。表示が前のままになる主因は「選択状態が残っていたこと」であり、下書き復元そのものは副次的。

#### 修正内容（入庫）
- `onAfterReceive` 内で、全シップメント完了で INBOUND_COND に戻る直前に `setStateSlice(setAppState, "inbound", { ... })` で入庫の選択状態（`selectedTransferId`, `selectedShipmentId`, `selectedShipmentIds`, `shipmentMode`, 表示用メタ）をクリア。
- 未完了でシップメント選択画面に戻る場合は、同じ Transfer の別シップメント選択のため、`selectedTransferId` 等は維持し、`selectedShipmentId` / `selectedShipmentIds` / `shipmentMode` のみクリア。

#### 修正内容（出庫）
- **送信成功時**: 既存下書き更新・新規作成の両方で、`setStateSlice` に `lines: []`, `result: null` を追加し、appState の `outbound` をクリア。次に別IDを開いたときに前の商品リストが残らないようにした。
- **履歴詳細から戻る時**: `goBackFromOutboundHistoryDetail` を新規追加。出庫履歴詳細で「戻る」を押したときに `historySelectedTransferId` をはじめとする履歴選択用 state をクリアし、その後 `nav.pop()`。`OutboundHistoryDetail` の `onBack` をこのコールバックに変更。

#### 出庫確定後の遷移・下書きリセット（2026-02-20）✅ 完了
- **現象**: アプリタイルで出庫確定後、商品リスト画面からコンディション画面に戻らず、モーダルを閉じて開き直すとコンディション・商品リストの自動保存内容が復元されてしまう。
- **要因**: ①確定後の `onBack()`（`nav.pop()`）のみでは、描画タイミング等で画面が切り替わらない場合がある。②コンディション下書きの `storage.delete` が失敗しても `catch (_) {}` で握りつぶしており、削除が反映されないとモーダル再オープン時に下書きが復元される。
- **修正内容**: ①**遷移**: 確定後は `onConfirmSuccess` で `nav.reset(SCREENS.OUTBOUND_COND)` を実行し、コンディション画面へ強制遷移。②**下書きクリア**: `OUTBOUND_CONDITIONS_DRAFT_KEY` は `storage.delete` に加え `storage.set(KEY, {})` で空オブジェクトを上書きし、delete 失敗時も次回オープンで復元されないようにした。新規確定・編集（同ID）確定・配送追加確定の全後処理で適用。
- **実装ファイル**: `extensions/stock-transfer-tile/src/ModalOutbound.jsx`

#### ロス・棚卸について
- **ロス**: `LossScreen` で商品リストから戻る際に `handleBackFromProduct` で `setConds(null)` しており、条件は戻るたびにクリアされている。同様の「前のIDが残る」現象は起きにくい構造のため、追加修正はしていない。
- **棚卸**: React Router の別ルートで、選択状態は主にコンポーネント内の `useState`。画面を離れるとアンマウントされるため、入庫・出庫と同じパターンのリスクは低いと判断。追加修正はしていない。

- **実装ファイル**: `/extensions/stock-transfer-tile/src/Modal.jsx`

### 12.17 本番検証対応（2026-02）✅ 完了

本番環境での検証で発見された問題の修正。

#### ① 2カラムレイアウトのSP対応 ✅ 完了
- **問題**: PCで2カラムのレイアウト（入出庫履歴一覧など）がSPで見ると右カラムの領域が狭すぎてUIが悪い
- **対応**: `app.history.tsx`、`app.loss.tsx`、`app.inventory-count.tsx` の2カラムレイアウトに `flexWrap: "wrap"` を追加。右カラムを `flex: "1 1 400px"`、左カラムを `flex: "0 1 260px"` に変更し、SP時は右カラムが左カラム下部に折り返されるように修正

#### ② コレクション250件以上の全件読み込み ✅ 完了
- **問題**: 5000件以上のコレクションを持つショップで、検索しても250件以上が表示されない
- **対応**: `app.inventory-count.tsx` の loader で、collections クエリにページネーション（pageInfo.hasNextPage, endCursor）を追加し、全件取得するまでループ

#### ③ 商品SKU650件以上の全件読み込み ✅ 完了
- **問題**: 22000件以上のSKUを持つショップで、検索しても650件以上が表示されない
- **対応**: `app.inventory-count.tsx` の loader で、products クエリにページネーションを追加（products first: 250, variantsFirst: 250）。全件取得するまでループ。SKUタブの説明を「全商品・全バリアントを読み込み」に変更

#### ④ アプリ表示件数の入力検証 ✅ 完了
- **問題**: 設定のアプリ表示件数（履歴一覧リスト、商品リスト、検索リスト）に半角数字以外（全角数字・スペース等）が入力された場合の検証と対処が未対応
- **対応**: 
  - フロント: 全角→半角変換、不正入力・範囲外時に「値を確認してください。半角数字で入力をお願いします。」を入力欄下（helpText）に表示
  - バックエンド: `normalizeToHalfWidthDigits` で全角→半角変換と数字以外除去を実装。`clampInt` が文字列を受け取るよう拡張

#### ⑤ loader 読み込み中表示 ✅ 完了
- **問題**: 棚卸等の重いloader実行中、何も表示されずフリーズしたかわかりにくい
- **対応**: `app/routes/app.tsx` で `useNavigation()` を用い、`state === "loading"` の間画面上部に「読み込み中…」バナーを固定表示（Shopifyグリーン背景）

- **実装ファイル**: 
  - `/app/routes/app.tsx`（読み込み中表示）
  - `/app/routes/app.history.tsx`（2カラムSP対応）
  - `/app/routes/app.loss.tsx`（2カラムSP対応）
  - `/app/routes/app.inventory-count.tsx`（2カラムSP対応、コレクション/SKU全件読み込み）
  - `/app/routes/app.settings.tsx`（表示件数入力検証）

### 12.18 POS入庫表示と運用メモ（2026-02）✅ 完了

#### ① 入庫未処理リストで「予定 / 入庫」に差がある行を赤表示 ✅ 完了
- **要望**: 入庫未処理の商品リストで、まだ何もカウントしていない（実数0）ときの「予定 1 / 入庫 0」も赤色で表示したい。編集前でも予定と入庫に差があるものは赤にしたい。
- **対応**: `renderInboundShipmentItems_` 内の差異判定を変更。従来は「進捗がある行だけ」赤にしていた（`hasAnyProgress && received !== planned`）ため、予定 1 / 入庫 0 は赤にならなかった。**予定と入庫に差がある行はすべて赤**にするよう、`hasDiff = (planned !== received)` に変更。編集前・未カウントでも差があれば赤で表示される。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/Modal.jsx`（`renderInboundShipmentItems_`）

#### ② 修正反映のための作業メモ（ビルド・プッシュ・デプロイ）
- **ビルド**: `npm run build` で実行。GitHub にプッシュするだけならビルドは必須ではない（ソースを push すればよい）。
- **プッシュ**: `git add` → `git commit` → `git push`。認証が必要なため、手元のターミナルで実行する。上流未設定の場合は `git push --set-upstream origin main`。
- **デプロイ**: `npm run deploy:inhouse`（自社用）/ `npm run deploy:public`（公開用）。`shopify app deploy` や `npm run deploy` は直接打たない（`npm run deploy` は止めてある。2026-11 更新。`docs/DEPLOY.md` §3）。Shopify CLI が設定フォルダに書き込むため、手元のターミナルで実行する（スクリプトは `--force` も `--allow-updates` も付けない。途中の確かめの問いはその場で答える。2026-12-10 #195）。
- コードを残すだけなら「コミット＋プッシュ」、POS で実際に動かすには「デプロイ」まで実施する。

### 12.19 棚卸リストのページネーション（2026-02）✅ 完了

#### 問題
- **現象**: 棚卸タブで「SKU選択から作成」をタップした際、2万件超のSKUを持つショップでタブ切り替えに数秒かかる。コレクションから作成に切り替え、再度SKU選択に戻ると再度遅延する。
- **原因**: 全件を一度にDOMレンダリングしているため。タブ切り替え時にコンポーネントがアンマウントされ、戻るたびに再レンダリングが必要だった。

#### 対応内容
- **コレクション一覧**: 1000件/ページで表示。リスト下部に「前へ」「1-1000 / 全X件」「次へ」ボタンを配置。
- **SKU一覧**: 同様に1000件/ページで表示。トンマナを統一。
- **検索・絞り込み**: 検索結果・選択済み表示に対してもページネーション適用。検索/絞り込み変更時は1ページ目にリセット。
- **表示件数**: 1000件以下の場合はページネーション非表示（従来どおり全件表示）。

- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

### 12.21 出庫マルチシップメント挙動定義・拡張4分割検証（2026-02）✅ 完了

#### 1. 出庫マルチシップメント挙動の定義
- **ドキュメント**: `docs/OUTBOUND_MULTI_SHIPMENT_BEHAVIOR.md` を作成。
- **内容**: 出庫リストの「確定する」「下書き保存」「配送準備完了にする」の挙動を明確化。
- **API検証**: 既存 Transfer へのシップメント追加は `inventoryShipmentCreate`（下書き）または `inventoryShipmentCreateInTransit`（確定）で `movementId` に Transfer ID を渡すことで可能。`READY_TO_SHIP` な Transfer の lineItems 更新は `inventoryTransferSetItems` で可能。`READY_TO_SHIP` から `DRAFT` への戻しは API がサポートしていないことを明記。
- **UI簡素化**: 「編集」モーダルから「シップメントを確定」を削除。出庫リストの「確定する」で Transfer またはシップメント全体の確定が行われるように統一。

#### 2. 拡張4分割後の検証
- **ドキュメント**: `docs/EXTENSION_VERIFICATION_4SPLIT.md` に検証結果を記載。
- **stock-transfer-tile（出庫）**: ModalOutbound.jsx のスキャナー購読にあった SCREENS.INBOUND_LIST へのデッドコード分岐を削除。
- **stock-transfer-loss（ロス）**: 棚卸関連ファイル（StocktakeScreen.jsx、src/screens/stocktake/）を削除しデッドコードを解消。
- **stock-transfer-stocktake（棚卸）**: FixedFooterNavBar.jsx を common にコピー、fetchSettings を stocktakeApi.js に移植し、loss 拡張への参照を解消。ビルド成功を確認。

### 12.22 出庫履歴一覧・配送リストのUI修正（2026-02）✅ 完了

#### 1. 出庫履歴一覧のレイアウトを入庫リストと統一
- **対応内容**: 出庫の「未出庫/出庫済み」履歴カードを、入庫の「未入庫/入庫済み」と同じ**行単位**レイアウトに変更。
- **レイアウト**: 1行目＝出庫ID（左）｜日付（右）、2行目＝出庫元、3行目＝入庫先、4行目＝配送数、5行目＝状態（左）｜数量 received/total（右）。配送準備完了時はカード右端に「編集」ボタン。
- **ドキュメント**: 入庫リストと出庫履歴リストの差の説明は `docs/INBOUND_VS_OUTBOUND_LIST_LAYOUT.md` に記載。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`、`/extensions/stock-transfer-tile/src/screens/OutboundHistoryScreens.jsx`

#### 2. 「状態｜数量」行の改行防止
- **問題**: 履歴カードの5行目（状態と数量）で、数量だけが次の行に改行されてしまうことがあった。
- **対応内容**: 5行目の `s-stack` に `flexWrap: "nowrap"` を指定。左の「状態」に `minWidth: 0`, `flex: "1 1 0"` を付与し、右の数量を `<s-box style={{ flexShrink: 0 }}>` で囲み、数量が改行されないように修正。
- **実装ファイル**: 上記と同じ。

#### 3. 「未確定：1」の表示対応
- **問題**: 処理済みでない配送が1件だけのときに「（未確定：1）」が表示されない。2件以上のときは表示されていた。
- **原因**: API が `shipments` を配列以外（`nodes`・`edges`・単体オブジェクト）で返す場合に正規化が不足しており、`unconfirmedCount` が 0 になっていた。
- **対応内容**: `shipments` の正規化を追加。配列・`t.shipments.nodes`・`t.shipments.edges`（`edges.map(e => e.node)`）・単体オブジェクト（id または status を持つ場合は `[t.shipments]`）のいずれにも対応。
- **実装ファイル**: 上記と同じ。

#### 4. 配送リストの「キャンセル」ボタンに確認モーダルを追加
- **対応内容**: 配送リスト（OutboundShipmentSelection）のフッター「キャンセル」をタップしたとき、即実行せず確認モーダル（「この出庫（Transfer）をキャンセルします。よろしいですか？」）を表示。モーダル内の「戻る」で閉じる、「キャンセルする」で実行。商品リスト（OutboundHistoryDetail）のキャンセルと同様のフローに統一。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`（SHIPMENT_LIST_CANCEL_CONFIRM_MODAL_ID、s-modal、フッターの rightCommand/rightCommandFor）

#### 5. 履歴一覧から詳細を開いたときのフッター（戻るが表示されない問題）の修正
- **問題**: 履歴一覧で Transfer をタップして詳細（商品リスト表示）を開くと、フッターが「キャンセル」「編集」のみとなり、左に「戻る」が表示されない。商品リストが表示されずフリーズする報告もあった。
- **原因**: 履歴一覧から詳細を開く際に `historyFromShipmentSelection` を false にしていなかったため、前回の「配送リストから開いた」状態が残り、詳細画面が「配送リスト経由」用のフッター（キャンセル・編集）を表示していた。
- **対応内容**: `onTapHistoryTransfer` 内で詳細を開く直前に `historyFromShipmentSelection: false` を `setStateSlice` に含める。これにより、履歴一覧から開いた場合は詳細フッターに「戻る」「編集」「キャンセル」が表示される。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`（onTapHistoryTransfer）

### 12.26 ロス・入庫・読み込み表示のUI統一（2026-02）✅ 完了

本チャットで実施したロス・入庫・読み込み表示まわりの統一と修正。

#### 1. ロス：コンディション・商品リスト・履歴のUI
- **コンディション画面フッター**: ボタン上のサマリー行（ロケーション・スタッフ・日付/理由）を非表示。FixedFooterNavBar で summaryLeft/Center/Right がすべて空のときはサマリー行を描画しないように変更。LossConditions からは空で渡す。
- **商品リストヘッダー**: 「ロス登録」「ロケーション：」「日付：」「理由：」の形式に変更（LossProductList.jsx）。
- **履歴商品リストのフッター**: ボタン上の表示を**左：ステータス（バッジ）／右：合計：N（商品リストの数量合計）**に変更。FixedFooterNavBar で summaryLeft/summaryRight に React ノード（バッジ等）を渡せるように拡張。LossHistoryList で getStatusBadgeTone を用いてバッジ表示、合計は items の quantity 合計。
- **画像表示ON/OFFの反映**: コンディション画面で切り替えた画像表示モードが商品リストに反映されていなかった問題を修正。LossScreen から LossProductList に `liteMode` と `onToggleLiteMode` を渡す。LossProductList では親から渡された `liteMode` を優先し、ボタン押下時は `onToggleLiteMode` を呼ぶ。
- **ロス商品リストヘッダーに「画像表示」ボタン**: ヘッダー左のステータス文領域（ロス＋サマリー）の**右寄せ上下中央**に「画像表示」ボタンを設置。右端は「リセット」ボタンのみ。ラベルは「画像表示」のみ（ON/OFF表記なし、tone で状態表現）。

#### 2. 入庫：商品リストのステータスバッジ・一覧ステータス引き継ぎ
- **商品リストフッターにステータスバッジ**: フッター中央の「予定0/入庫3」の**左**にステータスバッジを表示（ボタン上ではなく中央行内）。下書き／未入庫／入庫済み等。
- **一覧のステータスを引き継ぐ**: 商品リストのステータスがトランスファー一覧の表示ステータスと一致するよう修正。一覧では `STATUS_LABEL`（DRAFT→下書き、READY_TO_SHIP→配送準備完了、IN_PROGRESS→処理中、IN_TRANSIT→進行中、RECEIVED→入庫、TRANSFERRED→入庫済み、CANCELED→キャンセル、その他）で表示。タップ時に `selectedTransferStatus` を保存しているため、InboundListScreen で `inbound.selectedTransferStatus` および `transferForShipment?.status` を同じ STATUS_LABEL で日本語化してフッターバッジに表示。inbound の getStateSlice 初期値に `selectedTransferStatus: ""` を追加。

#### 3. 読み込み表示の統一
- **画面上の表示**: 「取込中...」「読込中...」「商品を読み込み中...」「検索中...」「取得中...」「履歴を読み込み中...」「配送 読み込み中...」等を全て**「読み込み中...」**に統一。対象：ModalOutbound、InboundListScreen、Modal（入庫）、InboundUiParts、LossHistoryList、LossProductList、InventoryCountConditions、InventoryCountList、Modal_REFERENCE 等。
- **ボタン内のラベル**: 再読込・読込・入庫予定一覧等のボタンでローディング時に表示する文言は**「読込中...」**に統一（ユーザー要望で「読み込み中...」から変更）。
- **出庫の商品リスト「読み込み中...」の表示位置**: OutboundHistoryDetail の商品リストで、`detailLoading` 時に「読み込み中…」が領域左上に余白なく表示され直下に下線が出ていた問題を修正。他商品リスト（入庫・履歴等）と同様、`detailLoading` 時は早期 return で `<s-box padding="base">読み込み中...</s-box>` のみを返すようにし、下線は表示しない。

- **実装ファイル**:  
  - ロス: `/extensions/stock-transfer-loss/src/screens/LossScreen.jsx`, `/extensions/stock-transfer-loss/src/screens/loss/LossProductList.jsx`, `/extensions/stock-transfer-loss/src/screens/loss/LossConditions.jsx`, `/extensions/stock-transfer-loss/src/screens/loss/LossHistoryList.jsx`, `/extensions/stock-transfer-loss/src/screens/loss/FixedFooterNavBar.jsx`  
  - 入庫: `/extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx`  
  - 出庫: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`  
  - その他: 各拡張の Modal、InboundUiParts、InventoryCountConditions、InventoryCountList 等

### 12.27 入庫・棚卸まとめて表示UI・棚卸下書き修正（2026-02）✅ 完了

#### 1. 入庫複数シップメント・まとめて表示
- **処理済みシップメントの編集制御**: 処理済み（RECEIVED/TRANSFERRED）のシップメントの商品リストで数量ボタンをグレーアウト。`shipmentIdToReadOnly` Map で各シップメントの状態を判定し、`renderInboundShipmentItems_` に `readOnly` を渡す。編集試行時は `denyEdit_` でトースト表示。
- **ステータスバッジ・件数表示**: シップメントタイトル行（タイトル＋右寄せ）にステータスバッジ（入庫済み/未入庫）と件数（〇件）を表示。`s-stack direction="inline" justifyContent="space-between"` でレイアウト。

#### 2. 入庫複数シップメント・シップメントごと表示
- **処理済み時のグレーアウト**: 確定済み（readOnly）の InboundList で、検索枠（disabled＋opacity: 0.6）と InboundCandidateRow の数量ボタン・追加ボタン（disabled＋tone="subdued"）をグレーアウト。`readOnly` を InboundCandidateRow に渡す。

#### 3. 棚卸複数商品グループ・まとめて表示
- **ステータスバッジ化**: 商品グループタイトル右のステータスを `s-text` から `s-badge` に変更（完了済み/未完了）。
- **件数の括弧削除**: `(3/5)` → `3/5`、`(5件)` → `5件`、`(0件)` → `0件` に変更。

#### 4. 棚卸自動下書き・復元の不具合修正
- **要因**: ①Storage API が `{ [key]: value }` 形式で返す環境があり、直接オブジェクトとして扱うと countId 等が取得できなかった。②count.id / locationId が GID 形式と数値形式で揺れ、比較に失敗していた。
- **修正内容**:
  - Storage 取得時に `got?.[key] ?? got` パターンを適用（入庫と同様）。単一・複数グループ両方の draft 読み込みに適用。
  - countId / locationId の比較で `norm(id)`（GID 末尾抽出）を使った正規化比較を追加。
  - `currentGroupId` の重複宣言を削除（316行目と327行目で二重定義されていた問題）。

#### 5. 棚卸複数商品グループの下書きを商品グループIDごとに連動（2026-02）✅ 完了
- **現象**: ①複数商品グループの棚卸IDで、商品グループリストから「1つだけ選んで表示」して自動保存すると、別のグループを開いても同じ商品リストが復元されてしまう。②まとめて表示で編集した内容と、グループごとに表示して保存した内容が連動せず独立してしまう。
- **要因**: 商品グループを1つ選んで表示するとき、親は `productGroupIds: [選んだ1つ]` しか渡すため、`targetProductGroupIds.length === 1` となり、複数グループ用の per-group キーではなくレガシーキー（単一キー）で保存・復元していた。その結果、どのグループを開いても同じレガシーキーを読むため「全て同じ商品リストで復元」されていた。
- **修正内容**:
  - 下書きのキー判定を「表示中のグループ数」（`targetProductGroupIds.length > 1`）ではなく「棚卸IDが複数グループを持っているか」（`count.productGroupIds.length > 1`）に変更。変数 `countHasMultipleGroups` を追加。
  - **読み込み**: 単一グループモード時、`countHasMultipleGroups` が true の場合は常に「現在表示中の商品グループID」の per-group キーからのみ復元。これにより商品グループリストから1つだけ選んで表示している場合も、そのグループ用キーから正しく復元される。
  - **保存**: `countHasMultipleGroups` が true のときは、表示方法（グループごと／まとめて）に関係なく、常にグループIDごとのキーに分割して保存。まとめて表示とグループごと表示で同じキーを参照するため連動する。
  - **単一商品グループの棚卸ID**: `count.productGroupIds` が無い、または長さ1の場合は従来どおりレガシーキーのみを使用。既存の単一グループ棚卸の自動保存・復元には影響なし。
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### 6. ロス商品リストヘッダー・検索追加トースト
- **ロス**: ヘッダーの画像表示とリセットボタンを2つとも右寄せ（`justifyContent="end"`）。
- **トースト**: 棚卸・入庫の検索追加トーストを出庫ベースに統一（「〇〇 を追加しました（+N）」形式）。

- **実装ファイル**:  
  - 入庫: `/extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx`, `/extensions/stock-transfer-inbound/src/InboundUiParts.jsx`  
  - 棚卸: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`  
  - ロス: `/extensions/stock-transfer-loss/src/screens/loss/LossProductList.jsx`

### 12.25 商品リストヘッダー・再読込統一・配送一覧フッター（2026-02）✅ 完了

#### 1. 商品リストヘッダーの検索枠以外のボタンを上下中央配置
- **対応内容**: 商品リストのヘッダーで、検索枠以外のボタン（画像表示・全入庫・リセット等）を縦方向で中央揃えに変更。
- **実装**: 入庫 InboundListScreen.jsx のヘッダー行（左：テキストブロック、右：ボタン群）の `alignItems="flex-start"` を **`alignItems="center"`** に変更。出庫履歴商品リストのヘッダーは既に `alignItems="center"` のため変更なし。
- **実装ファイル**: `/extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx`

#### 2. ボタン「再取得」を全て「再読込」に統一
- **対応内容**: ボタンラベル「再取得」と「再読込」の混在を解消し、全拡張で**「再読込」**に統一。ローディング中の表記は「取得中...」→**「読込中...」**に統一。
- **対象ファイル**: 出庫（ModalOutbound.jsx）、入庫（InboundListScreen.jsx, InboundShipmentSelection.jsx, Modal.jsx）、ロス（LossConditions.jsx, LossHistoryList.jsx）、棚卸（InventoryCountConditions.jsx, InventoryCountProductGroupSelection.jsx）。メッセージ「再取得を試してください」→「再読込を試してください」（LossConditions.jsx）も統一。

#### 3. 配送一覧のページフッター（左：戻る、中央：再読込、右：キャンセル）
- **対応内容**: 出庫の配送一覧（OutboundShipmentSelection）のフッターを**左：戻る、中央：再読込、右：キャンセル**の3構成に変更。中央ボタンは loadTransfer（ローディング時「読込中...」）、右ボタンはキャンセル。
- **実装**: FixedFooterNavBar に leftLabel="戻る", middleLabel="再読込"（loading 時は「読込中...」）, rightLabel="キャンセル" を渡す形に変更。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`

#### 4. 配送一覧のキャンセルボタン（グレーアウト・確認モーダル）
- **キャンセル不可時**: トランスファーのステータスが TRANSFERRED または CANCELED の場合はキャンセル不可。キャンセルボタンを **rightDisabled={true}** で無効化（グレーアウト）。
- **キャンセル可時**: キャンセルボタンタップで確認モーダル（「この出庫をキャンセルします。よろしいですか？」＋戻る／キャンセルする）を表示。履歴商品リストのキャンセルモーダルと同じ文言・フロー。モーダル内「キャンセルする」で executeCancelFromShipmentList を実行（inventoryTransferCancelSafe → 在庫を出庫元に戻す detail.lineItems の processableQuantity で deltas 構築 → ensureInventoryActivatedAtLocation → adjustInventoryAtLocationWithFallback → appendInventoryTransferNote_ → トースト「キャンセルしました」→ モーダル閉じる → loadTransfer）。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`（OutboundShipmentSelection 内の canCancelFromShipmentList, CONFIRM_CANCEL_SHIPMENT_LIST_MODAL_ID, executeCancelFromShipmentList, s-modal）

### 12.23 出庫：仮想行・配送情報モーダル・確定/下書き2種・在庫更新・シップメントID（2026-02）✅ 完了

#### 1. Transfer の lineItems を仮想行として表示
- **目的**: 管理画面の「発送準備完了」ブロック（Shipment ID なし）をアプリのシップメントリストでも表示し、表示と管理画面を一致させる。
- **対応内容**: Transfer が READY_TO_SHIP かつ lineItems を持つ場合、シップメントリストの**先頭**に仮想行を追加。仮想行の ID は `__transfer__${transferId}`、ラベルは **#T0127-L**（L = Line items）。実 Shipment は **#T0127-1, #T0127-2...** とし、管理画面のシップメント ID と重複しない形式に統一。
- **参照**: `docs/OUTBOUND_TRANSFER_VS_SHIPMENT_STATUS.md`

#### 2. 仮想行タップ時の商品リスト（lineItems のみ表示）
- **問題**: 仮想行をタップすると、発送準備完了以外の下書き・処理中の Shipment の商品までまとめて表示されてしまう。
- **対応内容**: 仮想行選択時は **Transfer の lineItems のみ**を表示。`loadDetail_` で `selectedShipmentId` が `__transfer__` で始まる場合は、`fetchInventoryShipmentEnriched` をスキップし、`d.lineItems`（fetchInventoryTransferDetailForHistory の Transfer lineItems）のみで items を構築。Shipment ID が付与されていない商品リストのみ表示。

#### 3. 複数シップメント追加・編集時の確定モーダルを「確定」「下書き」の2種に
- **対応内容**: ③複数シップメント「追加」および ②④複数シップメント「編集」時は、「配送準備完了にする」を非表示とし、**「確定する」「下書き保存」の2種のみ**表示。③の下書き保存は `createInventoryShipmentDraft`、②④の下書き保存は `inventoryTransferSetItems`（仮想行/Transfer lineItems の更新）。
- **参照**: `docs/OUTBOUND_CONFIRM_FLOWS.md`

#### 4. 出庫リストに「配送情報」ボタン・モーダル
- **目的**: 複数シップメントをアプリだけで作成する際、2つ目以降の配送情報（配送業者・追跡番号・到着予定日）を入力できるようにする。
- **対応内容**: OutboundList ヘッダーに「軽量」「在庫更新」の横に**「配送情報」**ボタンを追加。タップでモーダルを開き、コンディション画面と同様の入力（配送業者・配送番号・到着予定日、1日後/2日後/クリア）が可能。モーダル内の閉じるボタンは1つのみ（標準の閉じるで統一）。

#### 5. 「在庫再取得」→「在庫更新」に名称変更
- **対応内容**: 出庫・入庫・ロス・棚卸の各リスト画面で、ヘッダーボタン表記を「在庫再取得」から**「在庫更新」**に統一。
- **対象ファイル**: ModalOutbound.jsx, OutboundListScreen.jsx, Modal.jsx, Screens.jsx, Screens_part2.jsx, Modal_tmp.jsx, InventoryCountList.jsx

- **実装ファイル**: `/extensions/stock-transfer-tile/src/ModalOutbound.jsx`

### 12.24 POS入庫リストの Jt TDZ エラー対策（2026-02）✅ 完了

#### 問題
- **現象**: 本番ビルド（minify）で「Cannot access 'Jt' before initialization」が発生。
- **原因**: 入庫リスト画面（`InboundListScreen.jsx`）内で定義した `incRow` / `setRowQty` / `setExtraQty` / `incExtra` が minify で短い変数名（Jt 等）に圧縮され、参照順で Temporal Dead Zone (TDZ) になっていた。

#### 対応内容
- **モジュールレベルへ移動**: 上記4関数を `incRow_` / `setRowQty_` / `setExtraQty_` / `incExtra_` としてモジュールレベルに定義。必要な ref・setter・toast は引数で渡す。
- **呼び出し側**: `addOrIncrementByResolved` 内では `incRow_(readOnlyRef, toastReadOnlyOnceRef, toast, rowsRef, setRows, existing.key, delta)` を直接呼び出し。JSX では `setRowQty` / `setExtraQty` をコンポーネント内の const にせず、`(key, qty) => setRowQty_(readOnlyRef, ...)` のようにインラインで渡す。
- **参照**: `docs/INBOUND_LIST_SCREEN_COMPLETE_CHECK.md` の「0. Minify 時の TDZ エラー対策」に Jt 対応を追記済み。

- **実装ファイル**: `/extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx`

### 12.20 コレクション・SKUリストの下線追加＆コレクション商品選択モーダル強化（2026-02）✅ 完了

#### 1. コレクション・SKUリストの下線追加
- **対応内容**: コレクション一覧・SKU一覧の各項目の下に `borderBottom: 1px solid #e5e7eb` の区切り線を追加
- **選択時の処理**: 選択中（緑枠）の項目は下線を非表示にし、枠線が優先されるように
- **目的**: 一覧の視認性向上

#### 2. get_collection_products APIのページネーション対応
- **問題**: 従来は `products(first: 250)` で最大250商品のみ取得。10000SKU超のコレクションでは商品が欠落
- **対応**: `products(first: 250, after: cursor)` と `pageInfo.hasNextPage / endCursor` でループし、コレクション内の全商品を取得

#### 3. コレクション商品選択モーダルの強化
- **問題**: 1コレクションに10000SKU超があると、全件をDOMレンダリングするため重くなる
- **対応内容**:
  - **検索枠**: SKU・商品名・JANで絞り込み（プレースホルダー：「SKU・商品名・JANの一部で絞り込み」）
  - **選択済みボタン**: 選択済み商品のみ表示に切り替え（メインリストと同じトンマナ）
  - **ページネーション**: 1000件/ページで表示、モーダル下部に「前へ」「1-1000 / 全X件」「次へ」
  - **下線**: 各商品の下に区切り線を追加
  - **全選択・全解除**: 既存ボタンを検索・選択済みの横に配置し、レイアウト整理
- **モーダルオープン時**: 検索・選択済み表示・ページ番号を初期化

- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

### 12.28 管理画面：入出庫モーダル棚卸UI寄せ・進捗最下部・予定外別ブロック・ステータスバッジ（2026-02）✅ 完了

#### 1. 入出庫履歴モーダルを棚卸UIに寄せた表示
- **Action**: 戻り値に `groupedLineItems`（`GroupedLineItemsEntry[]`）を追加。配送ごとに `shipmentMetadata`（id, displayId, status）と `items` をまとめ、予定外入庫は最後に「予定外入庫」ブロックとして追加。従来の `lineItems` はCSV用に維持。
- **モーダル上部**: 数量に加え**進捗状況**を情報欄の最下部に表示。各配送は「表示ID: 入庫済み/未入庫（入庫数/予定数）」を緑/黄で色分け。予定外は「予定外入庫: N件」。
- **モーダル本文**: 1テーブルではなく**配送ごとのブロック**。各ブロックはタイトル行（配送ID＋ステータス）＋その配送の明細テーブル（配送ID・配送ステータス列は省略）。商品0件の配送は「この配送には商品がありません」。背景は入庫済み `#f0f8f0`、未入庫 `#fff8f0`、予定外 `#fff5f5`。
- **実装ファイル**: `/app/routes/app.history.tsx`

#### 2. 棚卸モーダルの進捗状況・単一ブロック・予定外別ブロック
- **進捗状況の表示位置**: 情報欄内を「棚卸ID・ロケーション・商品グループ・ステータス・作成日時・完了日時」の後にし、**進捗状況**を最下部に配置。予定外がある場合は「予定外: N件」を進捗の最後に追加。
- **単一グループ時もブロック＋背景**: 単一商品グループの場合も、複数と同じブロック（padding・角丸・背景色：完了 `#f0f8f0`、未完了 `#fff8f0`）とタイトル行で表示。
- **予定外を別ブロックで表示**: 各グループのテーブルには通常商品のみ表示。全グループの予定外を集め、一覧の**最後**に「予定外（N件）」ブロック（背景 `#fff5f5`、行は `#ffe6e6`）を追加。
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

#### 3. 入出庫・ロス・棚卸のステータスをバッジ表示に統一
- **対象**: 入出庫履歴（app.history）、ロス（app.loss）、棚卸（app.inventory-count）の一覧およびモーダル内のステータス表示。
- **実装**: 各ファイルに `getStatusBadgeStyle(status)` を追加。ピル型（`padding: 2px 8px`、`borderRadius: 9999px`、`fontSize: 12px`、`fontWeight: 600`）。完了系=緑、キャンセル系=グレー/赤系、進行中・下書き=青/グレーなどステータス別に背景・文字色を設定。「状態: 〇〇」をバッジのみの表示に変更。モーダル内の「ステータス: 〇〇」もバッジ表示に変更。
- **実装ファイル**: `/app/routes/app.history.tsx`、`/app/routes/app.loss.tsx`、`/app/routes/app.inventory-count.tsx`

### 12.29 POS 棚卸アプリの読み込み速度（入庫並み対応）（2026-02）✅ 完了

**対象**: 棚卸タイル（stock-transfer-stocktake）の **POS アプリ**側のみ。管理画面（`/app/inventory-count`）は対象外。

#### 背景
- 入庫は「1クエリで配送＋明細（数量含む）」を取得するため表示が速い一方、棚卸は「商品リスト取得＋在庫を商品ごとに取得」していたため、一覧の数量表示と商品リスト表示に遅延が発生していた。
- 要因の詳細は `docs/POS_STOCKTAKE_SLOWNESS_ANALYSIS.md` に記載。

#### 対応内容（表示は省略せず、入庫並みの体感速度に）
1. **商品リストの在庫取得をバッチ並列化し currentQuantity を返す**（stocktakeApi.js）  
   - `filterByInventoryLevel: true` 時、在庫取得を「1件ずつ直列」→「15件ずつ Promise.all で並列」に変更。返すオブジェクトに `currentQuantity` を付与。
2. **商品リストの二重取得を廃止**（InventoryCountList.jsx）  
   - `fetchProductsByGroups` の返り値の `currentQuantity` をそのまま使用し、表示用の再取得（getCurrentQuantity 全件）を削除。
3. **商品グループ名のキャッシュ**（stocktakeApi.js）  
   - `getProductGroupName` 内で `readProductGroups()` を 60秒 TTL のメモリキャッシュで再利用。一覧の名前表示時の API 呼び出しを削減。
4. **一覧の未完了グループ取得を並列化**（InventoryCountConditions.jsx）  
   - 未完了グループごとの「商品リスト取得→在庫合計」を、最大 3 グループ同時実行に変更。

#### 実装ファイル
- `/extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js`
- `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`
- `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountConditions.jsx`

### 12.12 本チャット時点での棚卸不具合の整理（2026-01-27）

※この節は、ユーザーとのチャットで確認した「まだ解消していない挙動」と、その時点で特定できた要因をメモしたものです。  
コードの最終状態とは完全には一致しない可能性がありますが、「どこを見れば良いか」の道標として残しています。

- **状態A: 管理画面で完了しているはずの商品グループが未完了になっている**
  - **現象**:
    - POS側（`InventoryCountProductGroupSelection`）では「処理済み」と判定されている商品グループが、管理画面の棚卸履歴では「未完了」と表示されている。
  - **要因候補**:
    - 管理画面側（`app.inventory-count.tsx`）の完了判定は、複数グループの場合に **`groupItems` のみ** を信用しており、`items` フィールドを後方互換として参照しない設計になっている。
    - 一方、POS側のグループ判定（`InventoryCountProductGroupSelection.jsx`）は、`groupItems[groupId]` が空のときに **`items` から対象グループの商品だけをフィルタリングして完了判定** をしている。
    - そのため「`items` にはデータがあるが、`groupItems` がまだ埋まっていない（または古い形式のデータ）」という棚卸IDについては、  
      - **POS** … `items` を見て「処理済み」と判定  
      - **管理画面** … `groupItems` が空なので「未完了」と判定  
      というズレが発生している。
  - **現時点の方針メモ**:
    - 管理画面側で複数グループに対しても `items` を使った厳密なフィルタリングを行うには、GraphQLで商品リストを引き直すなどの **非同期処理** が必要になるが、Remixのloader内では重くなりやすい。
    - そのため現状は「複数グループの完了判定は `groupItems` を唯一の信頼ソースとし、`items` は単一グループの後方互換に限定する」方針になっており、**旧形式データや移行途中データでは表示のズレが残る** 可能性がある。

- **状態B: アプリ（まとめて表示）で未完了グループの商品リストが出てこない** ✅ 解決完了（2026-01-27）
  - **現象**:
    - まとめて表示モードでは、完了済みグループは正しく「完了済み（実数も正しく表示）」される。
    - しかし「未完了」側のグループは、グループ名と「商品を読み込み中…」までは表示されるものの、その下の **商品リストが最後まで描画されない**。
  - **原因**:
    - `loadProducts`関数の最初の処理ブロック（単一グループモード用）で`isReadOnly && storedItems`の条件が`true`になり、そこで`return`して終了していた。
    - まとめて表示モードの処理（`if (isMultipleMode)`）に到達していなかった。
  - **修正内容**:
    - `isReadOnly && storedItems && !isMultipleMode`の条件に変更し、まとめて表示モードの場合は最初の処理ブロックをスキップするように修正。
    - `filterByInventoryLevel: false`に変更し、在庫レベルが0でも商品を表示するように修正。
    - まとめて表示モードの処理完了後、未完了グループがある場合は`isReadOnlyState`を`false`に設定するように修正。
  - **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

- **状態C: アプリ側の完了判定と管理画面の完了判定の思想の違い**
  - **POS側**:
    - ユーザー体験優先で、「`groupItems` が無くても `items` からグループ単位に切り出せれば完了扱いにする」という柔軟な後方互換ロジック。
  - **管理画面側**:
    - データの一貫性優先で、「複数グループの場合は `groupItems` による明示的な完了記録が揃っているときだけ `completed` にする」保守的なロジック。
  - **結果**:
    - 旧データや移行途中データでは「POSでは処理済み／管理画面では未完了」というギャップが発生しうる。  
      今後この差を埋めるには、どちらの基準を正とするか（もしくは管理画面側に移行用ロジックを追加するか）の設計判断が必要。

### 12.13 まとめて表示モードの追加修正（2026-01-27）✅ 修正完了

#### 修正1: 全数量反映ボタンとリセットボタンが確定済みグループまで編集してしまう問題 ✅ 解決
- **現象**: まとめて表示モードで「全数量反映」ボタンや「リセット」ボタンを押すと、確定済みグループ（`isReadOnly: true`）の商品も編集されてしまう。
- **原因**: `setLines`内の`map`処理で、`isReadOnly: true`の商品も含めて全ての商品を更新していた。
- **修正内容**: 
  - 「全数量反映」ボタンと「リセット」ボタンの処理で、`isReadOnly: true`の商品は元のデータをそのまま返すように条件を追加。
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`（1608-1636行目）

#### 修正2: まとめて表示モードで確定ボタンを押した際、カウントしていないグループも確定されてしまう問題 ✅ 解決
- **現象**: まとめて表示モードで、グループ1（確定済み）、グループ2（未確定でカウント済み）、グループ3（まだカウントしていなくて全て0）の状態で確定ボタンを押すと、グループ3も確定されてしまう。
- **原因**: `hasCountedItems`の判定条件が`actualQty > 0 || currentQty !== actualQty`となっており、`currentQuantity = -1`、`actualQuantity = 0`（未カウント）の場合も`currentQty !== actualQty`が`true`になってしまっていた。
- **修正内容**: 
  - `hasCountedItems`の判定条件を`actualQty > 0 || (actualQty !== 0 && currentQty !== actualQty)`に変更。
  - `actualQuantity === 0`の場合は、カウントしていないと判断し、確定しないように修正。
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`（1011-1015行目、1132-1136行目、1243-1247行目、1430-1434行目）

#### 修正3: まとめて表示モードでの自動保存と復元機能の追加 ✅ 追加完了
- **現象**: まとめて表示モードでは、自動保存は機能していたが、下書きの復元が機能していなかった。
- **原因**: 下書きの復元処理が単一グループモードのセクションにのみ実装されており、まとめて表示モードのセクションには実装されていなかった。
- **修正内容**: 
  - まとめて表示モードの処理開始時に、下書きを読み込む処理を追加。
  - 下書きがあれば優先的に復元し、`productGroupId`と`isReadOnly`も正しく復元するように修正。
  - まとめて表示モードでも下書き復元時に`isReadOnlyState`を適切に設定するように修正。
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`（372-420行目）

#### 修正4: デバッグ用トーストメッセージの削除 ✅ 完了
- **内容**: まとめて表示モードのデバッグ用トーストメッセージ（`[DEBUG]`で始まるもの）と画面表示のデバッグ情報を削除。
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### 修正5: まとめて表示モードでの自動保存・復元機能の修正 ✅ 完了（2026-01-27）
- **問題**: まとめて表示モードで一度棚卸リストに戻って再度まとめて表示を表示した際、自動保存が空の`lines`で上書き保存され、下書きが0件になって復元されない。
- **原因**: 
  - `loadProducts`が呼ばれた際、下書きを読み込む前に`lines`が空の状態になり、自動保存の`useEffect`が空の`lines`で上書き保存していた。
  - 自動保存時に`isReadOnly`が保存されていなかった。
  - `draftLoadedRef.current`が一度`true`になると、`count.id`や`locationId`が変わってもリセットされず、下書き読み込みがスキップされていた。
- **修正内容**: 
  - `isLoadingProductsRef`を追加し、`loadProducts`実行中は自動保存をスキップするように修正。
  - 自動保存時に`isReadOnly`も保存するように修正。
  - まとめて表示モードでは、`draftLoadedRef`のチェックを行わず、毎回下書きを読み込むように修正。
  - `count.id`や`locationId`が変わったときに`draftLoadedRef`をリセットする処理を追加。
- **実装ファイル**: `/extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx`

#### 修正6: 入庫処理のまとめて表示モードでの自動保存・復元機能の追加 ✅ 完了（2026-01-27）
- **問題**: 入庫処理のまとめて表示モードでは、自動保存・復元機能が実装されていなかった。
- **修正内容**: 
  - `loadMultipleShipments`関数に下書き読み込み処理を追加。
  - 下書きから復元する際のマッチングロジックを修正（`shipmentId`と`shipmentLineItemId`の両方で一致）。
  - 下書きから復元した際に`extras`、`reason`、`note`、`onlyUnreceived`も復元。
  - 自動保存処理を修正（まとめて表示モードでも`transferId`があれば保存可能、`shipmentId`も保存）。
- **実装ファイル**: `/extensions/stock-transfer-tile/src/Modal.jsx`

### 12.14 棚卸履歴モーダルの改善（2026-01-27）✅ 修正完了

#### 修正1: 予定外商品の赤背景表示（単一商品グループの場合）✅ 解決
- **現象**: 入庫履歴モーダルでは予定外商品に赤背景がついているが、棚卸履歴モーダルでは予定外商品に赤背景がついていない（単一商品グループの場合）。
- **原因**: 
  - 複数商品グループの場合: `isExtra`フラグを判定し、赤背景を設定していた（2293行目）。
  - 単一商品グループの場合: `isExtra`フラグを判定していなかった（2382行目）。
- **修正内容**: 
  - 単一商品グループの場合でも、`isExtra`フラグを判定し、`true`の場合は`backgroundColor: "#ffe6e6"`を設定するように修正。
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`（2363-2382行目）

#### 修正2: 複数商品グループのモーダルで完了の商品グループが初回モーダルを開いた際に2秒ほどは完了の表示になっているが、2秒後ぐらいに未完了になってしまう問題 ✅ 解決
- **現象**: 複数商品グループのモーダルで、完了の商品グループの商品リストが初回モーダルを開いた際に2秒ほどは完了の表示になっているが、2秒後ぐらいに未完了になってしまう。モーダルを閉じて再度開いた際には完了にもどる。
- **原因**: 
  - 未完了グループ判定ロジック（834-837行目）と完了判定ロジック（2200-2212行目）でキー取得方法が異なっていた。
  - 未完了グループ判定では、`groupItemsMap[groupId]`が直接存在するかどうかしかチェックしていなかった。
  - 完了判定では、キーの型を考慮した複数のチェックを行っていた。
  - そのため、キーの型が一致しない場合、完了済みグループが誤って`incompleteGroupIds`に含まれ、`incompleteGroupProducts`が更新されると、完了判定が`false`になってしまっていた。
- **修正内容**: 
  1. 未完了グループ判定ロジックを、完了判定ロジックと同じ方法に統一（キーの型を考慮した複数のチェックを追加）。
  2. `completedGroupsMap`を追加し、`itemsByGroup`の構築時に完了済みとして設定されたグループを追跡。
  3. 完了判定ロジックで、`wasCompletedInItemsByGroup`が`true`の場合、`incompleteProductsForGroup`の値に関係なく完了済みと判定。
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`（833-851行目、2039-2240行目）

#### 修正3: CSV出力の改善 ✅ 解決
- **問題1**: 複数グループの場合、商品グループ列に全てのグループ名がカンマで繋がっている → 対象の商品の対象商品グループに変更したい。
- **問題2**: ステータス未完了の商品グループが一つでもある場合、完了の商品グループも進行中となっている → 完了している商品グループの商品は完了にしたい。
- **問題3**: 予定外の商品がCSVでわからないので、予定外の列を追加して予定外と出力されるようにしたい。
- **原因**: 
  - CSV出力ロジックとモーダル表示ロジックが異なっていた。
  - CSV出力では、全てのグループ名をカンマで結合していた。
  - CSV出力では、`modalCount.status`を使用していたため、全ての商品が同じステータスになっていた。
  - 予定外商品を識別する列がなかった。
- **修正内容**: 
  1. CSV出力ロジックをモーダル表示ロジックと同じ方法に統一（キーの型を考慮、後方互換性対応）。
  2. 各商品にグループ情報を追加: `itemsByGroup`から取得した商品に、`groupId`、`groupName`、`isGroupCompleted`を追加。
  3. 商品グループ列の修正: 各商品が属するグループの名前のみを表示。
  4. ステータス列の修正: 各商品が属するグループが完了済みか未完了かを判定し、「完了」または「進行中」を表示。
  5. 予定外列の追加: `isExtra`フラグをチェックし、「予定外」または空文字を表示。
- **実装ファイル**: `/app/routes/app.inventory-count.tsx`（2462-2618行目）

### 12.15 棚卸管理画面UI・商品グループ作成方法の拡張（2026-01）✅ 完了

#### 商品グループ作成方法の3方式対応
- **コレクションから作成**: 既存のコレクション選択に加え、「コレクションで絞り込み」「選択済み」トグルで一覧をフィルター表示。
- **SKU選択から作成**: loader でバリアント一覧を最大1000件取得し、クライアントで SKU・商品名・JAN・オプションで絞り込み。useFetcher 廃止で検索結果の表示不具合を解消。「選択済み」トグル対応。表示形式は商品名/SKU/JAN/オプションの4行。
- **CSVで一括登録**: 「グループ名,SKU」形式のCSVでコレクションに依存せずグループを定義。CSVテンプレートダウンロードボタンを「CSVでインポート」付近に配置。

#### タブ・ボタン・編集中バナーのスタイル統一
- 上部タブ（商品グループ設定 / 棚卸ID発行 / 履歴）: 選択時のみ `background: #e5e7eb`、`borderRadius: 8px`。
- 商品グループ作成ボタン（コレクションから作成 / SKU選択から作成 / CSVで一括登録）: 同様の選択時スタイルに統一。
- 編集中バナー: 背景・枠を薄グレーに変更。「（コレクションから作成）」等の接尾辞を削除し「「{グループ名}」編集中」のみ表示。長文のはみ出し防止のスタイルを追加。

#### バグ修正
- **編集中の編集が戻る**: グループ編集でコレクションを外すと数秒で元に戻る問題。編集中フォーム初期化の useEffect の依存配列を `[editingGroupId]` のみに変更し、loader 再検証時に上書きされないように修正。
- **SKU検索が表示されない**: 初回から loader でバリアント一覧を取得し、クライアント絞り込みに一本化。useFetcher による検索を廃止し表示を安定化。

- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

### 12.16 SKU/CSVグループの確認・編集・CSVエクスポート・10000行対応（2026-01）✅ 完了

#### SKU/CSV由来グループの確認・編集
- **編集時の挙動**: SKU指定のみのグループ（コレクションなし・inventoryItemIds あり）で「編集」を押すと「SKU選択から作成」タブに切り替え、選択済みSKUを復元。
- **一覧外SKUの維持**: loader の skuVariantList（最大1000件）に含まれない inventoryItemId は `editingSkuOnlyPreservedIds` で保持。保存時にマージして送信。アクション側で既存グループの skus から一覧外分を補完して保存。
- **右パネル**: SKU指定のみのグループに「SKU一覧（N件）を確認・編集」を表示。クリックで編集モード＋SKUタブに遷移。
- **SKUタブ**: 編集中は「更新」「キャンセル」を表示。選択済み＋一覧外の件数表示。キャンセルで editingGroupId / editingSkuOnlyPreservedIds をクリア。

#### CSVエクスポート・インポートモード
- **登録済みをCSVダウンロード**: SKU指定のグループのみを「グループ名,SKU」形式でCSV出力。コレクションのみのグループは含めない。
- **インポートモード**: 新規作成（既存のグループ名はスキップ）・追加（同じグループ名にSKUを足す）・上書き（同じグループ名のSKUをCSVの内容で置き換え）。選択肢の並びは新規作成・追加・上書き。
- **結果件数**: 実際に作成・更新したグループ数（importedCount）を返却・表示。

#### CSV最大10000行・バッチ処理
- **行数上限**: 1ファイル最大10000行（従来2000行から変更）。
- **SKU解決の分岐**: `resolveSkusToInventoryItemIds` で、3件以下は従来の1 SKU 1クエリ。4件以上はバッチ（25件/クエリの `sku:A OR sku:B OR ...`）＋並列10本で実行。OR クエリ失敗時はそのバッチのみ1件ずつフォールバック。
- **定数**: `SKU_BATCH_SIZE = 25`、`SKU_BATCH_CONCURRENCY = 10`（必要に応じて調整可能）。

- **実装ファイル**: `/app/routes/app.inventory-count.tsx`

### 12.30 発注機能：発注先編集・原価・販売価格取得・CSV出力拡張（2026-02-05）✅ 完了

#### 1. 発注先編集機能（商品リストモーダル内）
- **実装内容**: 管理画面の発注商品リストモーダル内で、発注先を編集できる機能を追加。
- **UI**: 
  - 発注先表示の横に「編集」ボタンを配置
  - 編集モードでは検索・入力フィールドと発注先リスト（発注先マスタから選択）を表示
  - 発注先マスタから選択、または自由入力で設定可能
  - 「保存」「キャンセル」ボタンで編集を確定または取り消し
- **動作**: 
  - 発注先を選択または保存すると、発注データに反映され、商品リストの再読み込みを防ぐ実装
  - 編集モードの状態管理と、`useEffect`の最適化により、不要な再レンダリングを防止
- **実装ファイル**: `/app/routes/app.order.tsx`（1851-2027行目）

#### 2. 原価と販売価格の取得・保存
- **実装内容**: 商品リスト取得時（`loadItems` intent）に、variantの原価（`inventoryItem.unitCost.amount`）と販売価格（`variant.price`）を取得し、発注データに保存。
- **データ構造**: 
  - `OrderRequestItem`型に`cost?: number`（原価）と`price?: number`（販売価格）フィールドを追加
  - 既存データとの互換性を保つため、オプショナルフィールドとして定義
- **取得処理**: 
  - variantIdがある商品について、GraphQLで一括取得（`nodes(ids: [...])`）
  - 取得した原価・販売価格を`items`に付与し、発注データに保存
  - 既存の値があれば保持、なければ新規取得
- **実装ファイル**: `/app/routes/app.order.tsx`（16-27行目：型定義、630-732行目：取得処理）

#### 3. CSV出力項目に販売価格を追加
- **実装内容**: CSV出力項目に「販売価格」を追加し、設定画面で選択・並び替え可能に。
- **CSV列定義**: 
  - `OrderCsvColumn`型に`"price"`を追加（`app.settings.tsx`）
  - `ALL_CSV_COLUMNS`に`"price"`を追加
  - CSV列名マッピングに`price: "販売価格"`を追加
- **CSV出力処理**: 
  - CSV出力時に`cost`と`price`を出力（保存された値を使用）
  - 値が未設定の場合は空文字を出力
- **実装ファイル**: 
  - `/app/routes/app.order.tsx`（1331行目：列名マッピング、1419-1422行目：CSV出力）
  - `/app/routes/app.settings.tsx`（57行目：型定義、249行目：validColumns、906行目：列名マッピング）

#### 4. 不具合修正
- **発注先選択時に承認モーダルが表示される問題**: 
  - `useEffect`の条件分岐を修正し、発注先更新の処理を先にチェックするように変更
  - `"destination" in fetcher.data`を先に評価することで、承認処理と混同しないように修正
- **発注先選択・保存時に商品リストが再読み込みされる問題**: 
  - `useEffect`の依存配列から`modalEntry`を削除し、`modalEntryRef`を使用して最新値を参照
  - `modalEntry`の更新を`setTimeout`で遅延実行することで、`useEffect`の再実行を防止
- **承認取り消し後のモーダル挙動**: 
  - 承認取り消し後、モーダルを閉じてページを再読み込みする処理を削除
  - `entries`の状態を直接更新することで、リロードなしで状態を反映

#### 実装ファイル
- `/app/routes/app.order.tsx`（発注先編集UI、原価・販売価格取得処理、CSV出力処理）
- `/app/routes/app.settings.tsx`（CSV出力項目設定に販売価格を追加）

#### 進捗状況
- ✅ **発注先編集機能**: 完了（商品リストモーダル内で編集可能）
- ✅ **原価・販売価格の取得・保存**: 完了（商品リスト取得時に自動取得・保存）
- ✅ **CSV出力項目拡張**: 完了（原価・販売価格を出力可能）
- ✅ **不具合修正**: 完了（発注先選択時の挙動、商品リスト再読み込み防止）
- ✅ **処理確定モーダル文言**: 完了（「仕入予定（#P0000）が作成されました。」と表示。`createPurchaseFromOrder` の `purchaseName` を使用）
- ✅ **CSVファイル名の統一**: 完了（一覧: `機能_日付`、単一: `機能_名称（#P0000等）_日付`。発注単一は `orderName`、仕入一覧/単一は `仕入履歴_日付` / `仕入履歴_${purchaseName}_日付`）
- ✅ **発注→仕入の名称引き継ぎ**: 完了（#P0000 / #P0000-1 の採番と `purchaseName` 保存。`app.order.tsx` の `createPurchaseFromOrder`）
- ✅ **発注・仕入の JAN・オプション補完**: 完了（`loadItems` で variant の `barcode` と `selectedOptions` を API 取得し items に付与。キャンセル時やCSV出力でも利用）

#### 残りのタスク
- ✅ **仕入予定一覧画面**: 発注から作成した #P0000 は既に `/app/purchase` の一覧に表示済み。#B0000 は POS 仕入アプリ実装後に同一一覧に表示される想定。
- ⏸️ **POSアプリからの仕入機能（#B0000）**: **5を進めるには仕入のPOSアプリの開発が必要。**  
  - 新規拡張 `extensions/stock-transfer-purchase` の作成（Phase C）。  
  - コンディション画面・商品リスト・確定で在庫プラス＋`purchase_entries_v1` に #B0000 で保存。  
  - 詳細は `docs/PURCHASE_IMPLEMENTATION_PLAN.md` の「Phase C: POS 拡張「仕入」」および `docs/REQUIREMENTS_PURCHASE_AND_ORDER.md` を参照。

### 12.31 api.log-inventory-change デバッグログ削除・リリース時必須対策の要件整理（2026-02-07）✅ 完了

本チャットで実装・検証・要件決定した内容を反映。

#### 1. api.log-inventory-change のデバッグログ削除 ✅ 完了
- **対象ファイル**: `app/routes/api.log-inventory-change.tsx`
- **削除したログ**:
  - トークン payload を検証せずに base64 デコードして `aud`/`iss`/`dest` 等を出力していたデバッグ用ブロック（401 切り分け用に一時追加していたもの）
  - リクエスト受信時の `[api.log-inventory-change] Called: shop=..., activity=..., item=..., ...` およびそのための変数（rawItemIdLog, rawLocIdLog, qtyAfterLog）
  - `[api.log-inventory-change] Updated admin_webhook to ...` の console.log
- **残置したログ**: 認証エラー時の `No Authorization Bearer header`・`decodeSessionToken error`・`POS auth failed` は本番での原因追跡のため残置。

#### 2. リリース時必須対策の要件整理 ✅ 完了
- **反映先**: RELEASE_REQUIREMENTS_PUBLIC_APP.md に「5. 本番で必須の2つの対策」を新設。
- **内容**:
  - **デプロイすると履歴一覧が消える**: 原因（SQLite が Render のエフェメラルディスクでデプロイごとに消える）と対処（本番では Render PostgreSQL または Supabase 等の永続DBを用意し、DATABASE_URL 設定・Prisma 本番用設定・マイグレーション実施が必須）。デプロイ当日の履歴が消えないようにするための手順と Prisma 設定例を記載。
  - **管理画面を開かないとエラーになる**: 原因（オフラインセッションは管理画面でアプリを開いたときに初めて保存される）と対処（インストール後「1回は管理画面でアプリを開く」旨を利用手順・オンボーディングで案内する運用。任意で POS 側に「管理画面でアプリを一度開いてから再度お試しください」と表示する改善も可能）。
- **参照**: 詳細・本番DBの Prisma 設定例・Render Build Command 例は RELEASE_REQUIREMENTS_PUBLIC_APP.md のセクション5 を参照。
