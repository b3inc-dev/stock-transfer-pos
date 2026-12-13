import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { outboundFailureLogLine, outboundFailureStatus } from "../app/utils/outbound-request-failure-log.ts";

test("想定外の失敗は 500・決まった失敗は今までどおりの番号", () => {
  assert.equal(outboundFailureStatus(new TypeError("fetch failed")), 500);
  assert.equal(outboundFailureStatus(Object.assign(new Error("x"), { status: 409 })), 409);
  assert.equal(outboundFailureStatus(Object.assign(new Error("x"), { code: "OUTBOUND_VALIDATION" })), 400);
});

test("ログの 1 行に名前・メッセージ・原因のコードが入る", () => {
  const error = new TypeError("fetch failed", { cause: Object.assign(new Error("connect"), { code: "ETIMEDOUT" }) });
  assert.equal(outboundFailureLogLine(error), "[outbound-requests] 500: TypeError: fetch failed cause=ETIMEDOUT");
  assert.equal(outboundFailureLogLine(Object.assign(new Error("db"), { code: "P1001" })), "[outbound-requests] 500: Error: db code=P1001");
  assert.equal(outboundFailureLogLine("oops"), "[outbound-requests] 500: Error: oops");
  assert.ok(outboundFailureLogLine(new Error("a".repeat(1000))).length < 360);
  assert.equal(outboundFailureLogLine(new Error("Shopify"), 502), "[outbound-requests] 502: Error: Shopify");
});

test("API の failure() は 500 のときだけログを書く", () => {
  const source = readFileSync(new URL("../app/routes/api.outbound-requests.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(status >= 500\) console\.error\(outboundFailureLogLine\(error, status\)\);/);
});
