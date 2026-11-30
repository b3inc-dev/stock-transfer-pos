# CI — PR の自動の試験

追加: 2026-11-30（連絡帳 #79・T さん 11/30 の答え「PR の自動の試験を @idempotent の P2 より先に」）

## 何をするか

`.github/workflows/pr-checks.yml`。PR を開く・push するたびに（どの base でも）走る。手で走らせる（`workflow_dispatch`）こともできる。

1. `npm ci` と `npx prisma generate`
2. **ビルド**（`npm run build`）。失敗したら落とす
3. PR の先頭で **lint の error の数・型の error の数・失敗した試験の名前** をとる（`scripts/ci/quality-metrics.mjs`）
4. PR の base（ふつう main）との分かれ目でも同じものをとる
5. 比べて、**PR で増えたら落とす**（`scripts/ci/compare-metrics.mjs`）。表は Actions の Summary に出る

試験は `node --experimental-strip-types --test tests/*.test.mjs`（Node 22）。`# TODO`・`# SKIP` の試験は失敗に数えない。

## なぜ「増えたら落とす」か

2026-11-30 の main（`e8df30a`）は、そのままでは全部は通らない:

| 見るもの | main の数 |
|---|---|
| lint の error（`eslint .`） | 3120 |
| 型の error（`tsc --noEmit`） | 458 |
| 試験の失敗 | 3（`tests/inventory-webhook-history-read.test.mjs` の 3 つ。2026-11-18 から） |

「全部通る」を条件にすると、どの PR も赤になって見分けがつかない。なので main の数を元にして、PR で**新しく**増えた誤り・失敗だけで落とす。main の数が減れば、そのまま元が下がる（決まった数をファイルに持たない）。

## 変えていないもの

- アプリの動き・Render の配備（Render は `.github` を読まない）・`shopify app deploy`・拡張の配布。
- 秘密の値は使わない（`permissions: contents: read` だけ）。
- main の保護（必須のチェック）は設定していない。必須にするかは T さんが決める（`docs/DEPLOY.md` の「存在しない CI check を required に追加しない」）。

## 見ていないもの（推測・未確認）

- POS 拡張のビルド（`shopify app build` はログインが要る）。拡張のコードは `tests/` の試験で見ている所だけ。
- Render の本番は `Dockerfile` の Node 20。CI は試験のため Node 22（`--experimental-strip-types` が要る）。
