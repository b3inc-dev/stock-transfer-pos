// 履歴の一覧で「次を読む」とき、もう出ている ID は足さない。
// 読んでいる間に別の端末が確定して目次の先頭にチャンクが足されると、次のページが 1 つずれて同じ記録が二重に出るため
// （12/31 #224 の見直し P3）。
export function appendUniqueById(prev, next) {
  const seen = new Set((prev ?? []).map((e) => String(e?.id ?? "")));
  const out = (prev ?? []).slice();
  for (const e of next ?? []) {
    const id = String(e?.id ?? "");
    if (id && seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}
