export function outboundFailureStatus(error: unknown) {
  return error instanceof Error && "status" in error ? Number(error.status) : error instanceof Error && "code" in error && error.code === "OUTBOUND_VALIDATION" ? 400 : 500;
}
/** 想定外の 500 の原因をログに残す。依頼の中身・お客様の情報は書かない（名前・メッセージ・コード・原因のコードだけ）。 */
export function outboundFailureLogLine(error: unknown, status = 500) {
  const err = error instanceof Error ? error : new Error(String(error));
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const cause = err.cause instanceof Error && "code" in err.cause ? String((err.cause as { code?: unknown }).code ?? "") : "";
  return `[outbound-requests] ${status}: ${err.name}: ${err.message.slice(0, 300)}${code ? ` code=${code}` : ""}${cause ? ` cause=${cause}` : ""}`;
}
