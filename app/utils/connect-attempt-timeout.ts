import net from "node:net";

/**
 * Shopify へつなぐときの「1 つの宛先（IPv4/IPv6）を何ミリ秒で見切るか」。
 *
 * Node 20 の既定は 250ms。Webhook がまとめて届いて処理の列が詰まると、
 * つながっていても 250ms の時計に間に合わず `fetch failed`（ETIMEDOUT・internalConnectMultiple）になる
 * （2026-12-01・12-03・12-04 の本番ログ。連絡帳 #79）。数秒に延ばして、詰まりで落ちないようにする。
 * 本当につながらない時の待ちが少し延びるだけで、送り直しや二重書き込みの挙動は変えない。
 */
export const CONNECT_ATTEMPT_TIMEOUT_MS = 3000;

type NetLike = {
  setDefaultAutoSelectFamilyAttemptTimeout?: (ms: number) => void;
};

/** 起動時に 1 回呼ぶ。設定できたら true（古い Node で関数が無いときは何もしない）。 */
export function applyConnectAttemptTimeout(
  netModule: NetLike = net,
  ms: number = CONNECT_ATTEMPT_TIMEOUT_MS,
): boolean {
  if (typeof netModule.setDefaultAutoSelectFamilyAttemptTimeout !== "function") return false;
  netModule.setDefaultAutoSelectFamilyAttemptTimeout(ms);
  return true;
}

applyConnectAttemptTimeout();
