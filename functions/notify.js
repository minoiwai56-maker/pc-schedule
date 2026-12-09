/* 予定表の変更内容を文章にする（Firebaseに依存しない部分。テストしやすいよう分けている） */
const zp = n => String(n).padStart(2, '0');
function md(s) { // '2026-11-25' -> '11/25'
  const m = String(s || '').match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/);
  return m ? `${+m[2]}/${+m[3]}` : String(s || '');
}
function list(v) { if (!v) return []; return Array.isArray(v) ? v.filter(Boolean) : Object.values(v).filter(Boolean); }
function pcs(p) { return list(p.pcdates).length ? list(p.pcdates).map(String).sort() : (p.pcdate ? [String(p.pcdate)] : []); }
function raws(p) { return list(p.rawdates).map(String).sort(); }
function props(data) { const m = new Map(); list(data && data.properties).forEach(p => { if (p && p.id != null) m.set(String(p.id), p); }); return m; }
/* Discordの書式記号（* _ ~ ` | > など）を文字として表示する */
function dc(s) { return String(s || '').replace(/[\\*_~`|>]/g, m => '\\' + m).replace(/\s+/g, ' ').trim(); }
/* 通知のきっかけにする項目（日程だけ：PC着・土台・上棟） */
/* 日付は書き方（2026/12/1 と 2026-12-01 など）の違いを無視して比べる */
function nd(s) { const m = String(s || '').match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/); return m ? `${m[1]}-${zp(m[2])}-${zp(m[3])}` : String(s || '').trim(); }
const pcKey = p => pcs(p).map(nd).sort().join(',');
const KEYS = p => JSON.stringify([pcKey(p), nd(p.dodai), nd(p.joto)]);
const hasDate = p => !!(p && (pcs(p).length || p.dodai || p.joto));
/* 1項目：変わっていれば前の日付を「（←前）」で添える */
function item(label, now, old, changed) { return label + ' ' + (now || '未定') + (changed ? `（←${old || '未定'}）` : ''); }
/* 物件1件分の通知（数行）
   **【変更】工務店・物件名**
   PC着 12/15（←12/14）
   土台 12/12　上棟 12/17
   備考：…
   変更者：… */
function blockText(kind, o, p, names) {
  const head = [p.makerName, p.name || '(名称なし)'].filter(Boolean).map(dc).join('・');
  const showOld = kind === '変更' && o;
  const pcNow = pcs(p).map(md).join('、'), pcOld = o ? pcs(o).map(md).join('、') : '';
  const lines = [`**【${kind}】${head}**`];
  lines.push(item('PC着', pcNow, pcOld, showOld && pcKey(o) !== pcKey(p)));
  lines.push(item('土台', p.dodai ? md(p.dodai) : '', o && o.dodai ? md(o.dodai) : '', showOld && nd(o.dodai) !== nd(p.dodai)) + '　' +
             item('上棟', p.joto ? md(p.joto) : '', o && o.joto ? md(o.joto) : '', showOld && nd(o.joto) !== nd(p.joto)));
  if (String(p.note || '').trim()) lines.push('備考：' + dc(p.note));
  const ns = (names || []).map(n => String(n || '').trim());
  lines.push('変更者：' + (ns.length ? [...new Set(ns.map(n => n ? dc(n) : '（名前未設定）'))].join('、') : '（名前未設定）'));
  return lines.join('\n');
}
/* before/after から通知するかと種類を決める（削除・日程以外の変更は通知しない） */
function kindOf(o, p) {
  if (!p) return null;
  if (!o || !hasDate(o)) return hasDate(p) ? '新規' : null; /* 日程のない新規登録は通知しない。初めて日程が入ったら「新規」 */
  return KEYS(o) !== KEYS(p) ? '変更' : null;
}
/* before/after の schedule データから、通知する物件の一覧を作る */
function diffLines(before, after, by) {
  const b = props(before), a = props(after), lines = [];
  for (const [id, p] of a) {
    const o = b.get(id) || null, kind = kindOf(o, p);
    if (kind) lines.push({ id, kind, text: blockText(kind, o, p, [by]) });
  }
  return lines;
}
/* 同じ物件の変更が複数たまったら、最初の状態と最後の状態から1件にまとめる（変更者はその間に保存した人全員） */
function summarize(items) {
  const byId = new Map();
  for (const it of items) {
    const cur = byId.get(it.id);
    if (!cur) byId.set(it.id, { first: it.before, last: it.after, names: [it.by || ''] });
    else { cur.last = it.after; cur.names.push(it.by || ''); }
  }
  const out = [];
  for (const [, { first, last, names }] of byId) {
    const kind = kindOf(first, last);
    if (kind) out.push(blockText(kind, first, last, names));
  }
  return out;
}
/* Discordの1投稿（2,000文字まで）に収まるように分ける。物件の途中では切らない */
function chunks(header, blocks, max = 1900) {
  const posts = [];
  let cur = header;
  for (let b of blocks) {
    if (b.length > max - header.length - 2) b = b.slice(0, max - header.length - 4) + '…';
    if (cur.length + 2 + b.length > max) { posts.push(cur); cur = header + '（つづき）'; }
    cur += '\n\n' + b;
  }
  if (cur !== header) posts.push(cur);
  return posts;
}
module.exports = { diffLines, summarize, chunks, md, props };
