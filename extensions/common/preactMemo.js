// preact/compat の memo と同じ働き（props を浅く比べ、同じなら描き直さない）を、
// compat 全体（バンドルで約 6 KB）を入れずに持つ。
// POS のスクリプトは圧縮して 64 KB までという Shopify の上限があるため（docs/POS_BUNDLE_SIZE.md）。
import { Component } from "preact";

export function propsDiffer(a, b) {
  for (const key in a) if (key !== "__source" && !(key in b)) return true;
  for (const key in b) if (key !== "__source" && a[key] !== b[key]) return true;
  return false;
}

export function memo(render) {
  class Memoed extends Component {
    shouldComponentUpdate(nextProps) {
      return propsDiffer(this.props, nextProps);
    }
    render(props) {
      return render(props);
    }
  }
  Memoed.displayName = `Memo(${render.displayName || render.name})`;
  return Memoed;
}
