import assert from "node:assert/strict";
import net from "node:net";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CONNECT_ATTEMPT_TIMEOUT_MS, applyConnectAttemptTimeout } from "../app/utils/connect-attempt-timeout.ts";

test("読み込んだだけで、接続の見切りが 250ms から数秒に延びている", () => {
  assert.equal(CONNECT_ATTEMPT_TIMEOUT_MS, 3000);
  assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), CONNECT_ATTEMPT_TIMEOUT_MS);
});

test("渡した net に値を入れる／関数が無い Node では何もしない", () => {
  const calls = [];
  assert.equal(applyConnectAttemptTimeout({ setDefaultAutoSelectFamilyAttemptTimeout: (ms) => calls.push(ms) }), true);
  assert.deepEqual(calls, [3000]);
  assert.equal(applyConnectAttemptTimeout({}), false);
});

test("サーバーの入口（entry.server）が最初にこの設定を読み込む", () => {
  const source = readFileSync(new URL("../app/entry.server.tsx", import.meta.url), "utf8");
  const firstImport = source.split("\n").find((line) => line.startsWith("import "));
  assert.equal(firstImport, 'import "./utils/connect-attempt-timeout";');
});
