// 시행 전 개정안에서 '이 조문이 어떻게 바뀌고 언제부터인가'를 뽑는다(2026-12-26 사용자 결정 — 현행 답과 늘 함께 준다).
//   의결된 개정: 포털이 시행 전 판의 확정 조문을 준다(oldyn=N) → 현행 조문과 줄 단위로 비교한다.
//   의결 전 예고: 예고 첨부의 개정안(PDF·HWP)을 글로 바꿔, 이 조문을 고치는 문장과 부칙만 뽑는다.
import { annexBody } from "./annex.js";
import { clauseTitle, labelOf, mentions, relatedAddenda, unnumbered } from "./articles.js";
import { daysBetween, noticeRelation, undated } from "./revisions.js";

const squash = (s) => s.replace(/\s+/g, "");
const loose = (s) => [...s].join("\\s*"); // PDF 줄바꿈이 낱말 가운데에 들어와도 찾는다

// ── 의결된 개정: 확정 조문 비교 ────────────────────────────────────────────
const TAG = /<(?:개정|신설|삭제|단서|전문|제목|본조|종전)[^>]*>|<\d{4}[^>]*>|\[(?:본조|전문|제목|종전)[^\]]*\]/g;
const plain = (s) => s.replace(TAG, "").replace(/\s+/g, " ").trim();

function lcs(a, b) {
  const w = b.length + 1, t = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { ops.push(["=", a[i]]); i++; j++; }
    else if (j >= b.length || (i < a.length && t[(i + 1) * w + j] >= t[i * w + j + 1])) ops.push(["-", a[i++]]);
    else ops.push(["+", b[j++]]);
  }
  return ops;
}

// 바뀐 글자를 【 】로 감싼다. 너무 길면 표시 없이 그대로.
export function markWords(before, after) {
  const tok = (s) => s.match(/[가-힣]+|\d[\d,.]*\d|\s+|./gu) || [];
  const a = tok(before), b = tok(after);
  if (a.length * b.length > 2_000_000) return [before, after];
  const ops = lcs(a, b);
  const side = (sign) => {
    const seg = [];
    for (const [op, t] of ops) {
      if (op !== "=" && op !== sign) { if (seg.length) seg.at(-1).cut = true; continue; }
      const on = op === sign;
      if (seg.length && seg.at(-1).on === on) seg.at(-1).t += t; else seg.push({ on, t });
    }
    for (let i = 1; i < seg.length - 1; i++) if (!seg[i].on && seg[i].t.trim().length <= 1) seg[i].on = true; // 한 글자 사이는 이어서
    return seg.reduce((o, s) => { const l = o.at(-1); if (l && l.on === s.on) l.t += s.t; else o.push({ ...s }); return o; }, [])
      .map((s) => (s.on && s.t.trim() ? s.t.replace(/^(\s*)([\s\S]*?)(\s*)$/, "$1【$2】$3") : s.t)).join("");
  };
  return [side("-"), side("+")];
}

const tagOf = (l) => (l.match(/^(?:제\d+조(?:의\d+)?|[①-⑳㉑-㉟]|\d+(?:의\d+)?\.|[가-하]\.|\(\d+\)|\([가-하]\)|\|\s*\d+(?:의\d+)?\)|\|[^|]*\|)/) || [""])[0];

// 두 본문을 줄 단위로 비교 → [{type:"change"|"add"|"del", before, after}]. 개정일 표시만 다른 줄은 같은 줄로 본다.
export function diffText(before, after) {
  const a = before.split("\n").map(plain).filter(Boolean), b = after.split("\n").map(plain).filter(Boolean);
  const out = [];
  let del = [], add = [];
  const flush = () => {
    const rest = [...add];
    for (const d of del) {
      let k = rest.findIndex((x) => tagOf(x) && tagOf(x) === tagOf(d));
      if (k < 0 && !tagOf(d)) k = rest.findIndex((x) => !tagOf(x));
      if (k < 0) { out.push({ type: "del", before: d }); continue; }
      for (const x of rest.splice(0, k)) out.push({ type: "add", after: x });
      const [m1, m2] = markWords(d, rest.shift());
      out.push({ type: "change", before: m1, after: m2 });
    }
    for (const x of rest) out.push({ type: "add", after: x });
    del = []; add = [];
  };
  for (const [op, l] of lcs(a, b)) { if (op === "=") flush(); else (op === "-" ? del : add).push(l); }
  flush();
  return out;
}

// 별표 원본(한글)을 바꾼 글 → 비교할 줄. 표 구분선만 있는 줄은 뺀다.
export function annexLines(text) {
  return annexBody(text).split("\n").map((l) => l.trim()).filter((l) => l && !/^[|\s:-]+$/.test(l)).join("\n");
}

// 바뀌는 별표인가 — 원본 파일이 다르거나 제목·개정일 표기가 다르면 후보
const annexOf = (list, annex) => (list || []).find((y) => y.kind.replace(/\s/g, "") === annex) || null;
export function annexChange(cur, next, annex) {
  const x = annexOf(cur, annex), y = annexOf(next, annex);
  const same = x && y && x.title === y.title && x.revisions === y.revisions && (x.file?.server || "") === (y.file?.server || "");
  return same || (!x && !y) ? null : { before: x, after: y };
}

const changedKeys = (cur, next) => {
  const m = new Map(cur.articles.map((x) => [x.key, plain(x.text)]));
  const seen = new Set(next.articles.map((x) => x.key));
  return next.articles.filter((x) => m.get(x.key) !== plain(x.text)).map((x) => x.key)
    .concat(cur.articles.filter((x) => !seen.has(x.key)).map((x) => x.key));
};

const clip = (s, max) => (s.length > max ? `${s.slice(0, max)}… (이하 생략 ${s.length - max}자)` : s);
const renderDiff = (hunks) => hunks.map((h) =>
  h.type === "change" ? `  · 현행: ${h.before}\n    개정: ${h.after}` : h.type === "add" ? `  · 신설: ${h.after}` : `  · 삭제: ${h.before}`).join("\n");

const clauseNo = (c) => (c.match(/^제(\d+)조/) || [])[1] || "";

// 새 부칙에서 싣는 조항: 첫 조(시행일), 이 조문 번호가 적힌 조항, 조 번호를 하나도 적지 않은 조항(걸리는지 알 수 없으므로 싣는다).
// 나머지는 다른 조문 번호만 적힌 것이고, 제목을 남긴다 — 말없이 빼거나 '관계없다'고 단정하지 않는다.
const pickClauses = (clauses, key) => clauses.filter((c, i) => i === 0 || !key || mentions(c, key) || unnumbered(c));
const leftOut = (clauses, pick) => {
  const rest = clauses.filter((c) => !pick.includes(c));
  return rest.length ? `\n(다른 조문 번호만 적힌 부칙 ${rest.length}개 조는 제목만: ${rest.map(clauseTitle).join(" / ")} — 질문과 이어지면 article_no="부칙"으로 전문을 보세요)` : "";
};

// 이번 개정의 새 부칙(시행일 + 이 조문을 언급하는 조항)과, 예전 부칙 가운데 이 조문에 걸린 조항이 바뀐 것
function decidedAddenda(cur, next, key, today, ruleName) {
  const old = new Map(cur.addenda.map((b) => [b.title, b]));
  const fresh = [], edited = [];
  const shown = key ? new Set(relatedAddenda(cur, key, today, ruleName).shown.map((s) => `${s.title}|${clauseNo(s.text)}`)) : new Set();
  for (const b of next.addenda) {
    const was = old.get(b.title);
    if (!was) {
      const pick = pickClauses(b.clauses, key);
      fresh.push(`${b.title}\n${pick.join("\n")}${leftOut(b.clauses, pick)}`);
      continue;
    }
    b.clauses.forEach((c, i) => {
      const w = was.clauses.find((x) => clauseNo(x) === clauseNo(c)) || was.clauses[i] || "";
      if (plain(w) === plain(c)) return;
      if (key && !mentions(c, key) && !shown.has(`${b.title}|${clauseNo(c)}`)) return;
      edited.push(`${b.title} 제${clauseNo(c) || i + 1}조\n${renderDiff(diffText(w, c))}`);
    });
  }
  return { fresh, edited };
}

// ── 의결 전 예고: 개정안 첨부 ───────────────────────────────────────────────
// 첨부 가운데 이 규정의 개정안 하나를 고른다. 공고문(예고 안내)은 뺀다.
export function pickDraftFile(files, ruleName, market) {
  const c = files.filter((f) => /개정|제정/.test(f.name) && /안/.test(f.name) && !/공고문|에\s*관한\s*예고|개정\s*예고\s*\.\w+$/.test(f.name));
  const exact = c.filter((f) => noticeRelation(f.name.replace(/_/g, " "), ruleName, market) === "exact");
  if (exact.length) return exact[0];
  const detail = /시행세칙$/.test(ruleName);
  const word = c.filter((f) => (detail ? /세칙/.test(f.name) : !/세칙/.test(f.name)));
  return word.length === 1 ? word[0] : null;
}

export function parseAttachments(html) {
  return [...html.matchAll(/downFile\('([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\)/g)].map((m) => ({ name: m[1], server: m[2], folder: m[3] }));
}

const ART = "제\\d+조(?:의\\d+)?";
const PART = `(?:제\\d+항|제\\d+호(?:의\\d+)?|[가-하]목|\\d+\\)|[가-하]\\)|\\(\\d+\\)|\\([가-하]\\)|본문|단서|전단|후단|각[호목]외의부분|각[호목]|제목외의부분|외의부분|제목|같은[조항호목]|부터|까지|및|또는|의|표|와|과|,|·|ㆍ|${ART})*`;
const DO = "(?:각각|모두)?(?:삭제|다음과같이|별지|제\\d+[조항호]|[가-하]목으로|“)";
const STARTS = [
  new RegExp(`^${ART}${PART}(?:중(?:“|"|각|다음)|제목“|[을를]${DO}|에(?:각각)?${PART}[을를]?(?:각각)?(?:다음과같이|별지))`),
  // "제99조의3제2항 단서 및 제4항은 다음과 같이 한다"처럼 조사가 은·는인 문장(2026-11-24 예고) — 놓치면 앞 조문의 문장에 섞인다
  new RegExp(`^(?:${ART}|(?:별표|별지)제?\\d+(?:의\\d+)?)${PART}[가-힣]{0,2}(?:각각|모두)?(?:다음과같이(?:한다|하고|하며|신설|개정)|별지제?\\d*[과와]같이|삭제한다)`),
  /^(?:별표|별지)제?\d+[^.]{0,80}?(?:중“|[을를](?:각각)?(?:별지|다음과같이|삭제|제\d))/,
  /^제\d+(?:편|장|절)(?:의\d+)?[^.]{0,40}?(?:중“|[을를](?:각각)?(?:다음과같이|삭제|제\d))/,
  /^(?:규정|세칙)?제\d+호[^“]{0,220}부칙[^“]{0,160}(?:중“|[을를](?:각각)?(?:다음과같이|삭제))/,
  /^부칙[^“]{0,120}(?:중“|[을를](?:각각)?(?:다음과같이|삭제))/,
];

// 개정안 글 → {blocks:[{head, text}], addenda:[조항], effective} / 개정문을 못 찾으면 null
// 변환 입구는 글자를 못 꺼낸 쪽의 글자 인식 글을 문서 맨 앞에 몰아 붙인다 → 제 쪽 자리에 넣는다(글이 제대로 나온 쪽은 그대로).
const OCR_MARK = "\u0001"; // 글자 인식으로 채운 쪽의 첫 줄과 별지 제목 뒤 — 별지가 그런 쪽인지 가린다
export function placeOcrPages(raw) {
  const found = new Map(), re = /(^|\n)\[쪽 (\d+) — 글자 인식[^\n]*\n([\s\S]*?)(?=\n\[쪽 \d+|\n\[문서 정보|$)/g;
  let rest = raw.replace(re, (_, a, n, t) => { found.set(n, t.trim()); return a; });
  if (!found.size || !/(^|\n)\[쪽 \d+\]/.test(rest)) return raw;
  rest = rest.replace(/(^|\n)\[쪽 (\d+)\]\n?([\s\S]*?)(?=\n\[쪽 \d+\]|$)/g, (all, a, n, t) => {
    if (!found.has(n)) return all;
    const body = t.replace(/^\[(?:이 쪽에 그림|글자 없는 쪽|글자 코드가 깨진 쪽)[^\n]*$/gm, "").trim();
    const o = found.get(n); found.delete(n);
    return body.length >= 20 ? all : `${a}[쪽 ${n}]\n${OCR_MARK}\n${o.replace(/^[<\[]\s*별\s*지\s*\d*\s*[>\]]\s*$/gm, (h) => `${h}\n${OCR_MARK}`)}\n`;
  });
  const left = [...found].filter(([n]) => !rest.includes(`[쪽 ${n}]`)); // 자리 표시가 없는 쪽은 앞에 남긴다
  return left.map(([n, t]) => `[쪽 ${n}]\n${t}`).concat(rest).join("\n");
}

export function parseDraft(raw) {
  const ocr = /글자 인식/.test(raw);
  let t = placeOcrPages(raw).replace(/^\[문서 정보[\s\S]*?(?=\n\[쪽 1|\n\n)/, "")
    .replace(/^\[(?:쪽 \d+|이 쪽에 그림|글자 없는 쪽|글자 코드가 깨진 쪽|표 확인 필요|표 끝)[^\n]*$/gm, "").replace(/^\s*-\s*\d+\s*-\s*$/gm, "")
    .split("\n").map((l) => l.trim()).filter(Boolean).join("\n")
    .replace(/(제|\d)\n(?=\d|[조항호목](?![가-힣]))/g, "$1");
  const s = t.match(new RegExp(`${loose("다음과같이개정한다")}\\s*\\.?`));
  if (!s) return null;
  t = t.slice(s.index + s[0].length);
  const cmp = t.search(/\n[<「\[]?\s*신\s*\S?\s*구\s*조문\s*대비표/);
  if (cmp >= 0) t = t.slice(0, cmp);
  const sheets = {}; // 개정문이 '별지 1과 같이 한다'로 넘긴 내용 — 부칙 뒤 <별지 1>에 있다
  for (const m of t.matchAll(/\n[<\[]\s*별\s*지\s*(\d*)\s*[>\]]\s*\n([\s\S]*?)(?=\n[<\[]\s*별\s*지\s*\d*\s*[>\]]\s*\n|$)/g)) sheets[m[1] || "0"] = { ocr: m[2].includes(OCR_MARK) || (ocr && !raw.includes("[쪽 1]")), text: m[2].replaceAll(OCR_MARK, "").trim() };
  t = t.replaceAll(`${OCR_MARK}\n`, "").replaceAll(OCR_MARK, "");
  const b = t.match(/\n부\s*칙[^\n]{0,30}\n/);
  let add = b ? t.slice(b.index + b[0].length).split(/\n[<\[]\s*별\s*지\s*\d*\s*[>\]]\s*(?:\n|$)/)[0] : "";
  const body = b ? t.slice(0, b.index) : t;
  add = add.split(/\n(?=[<\[]\s*별[지표])/)[0].split(/\n(?=\s*(?:현|현\s*행[^\n]{0,12}|신\s*\S?\s*구[^\n]{0,12})\s*(?:\n|$))/)[0].replace(/\n\s*-?\s*\d{1,2}\s*-?\s*$/, "").trim(); // 글자 인식에서 남은 쪽번호·대비표 머리

  const lines = body.split("\n").filter(Boolean);
  const blocks = [];
  lines.forEach((l, i) => {
    const ahead = squash(lines.slice(i, i + 12).join("")).replace(/"/g, "“"); // 글자 인식은 따옴표를 곧은 것으로 읽기도 한다
    if (STARTS.some((r) => r.test(ahead)) || !blocks.length) blocks.push([l]); else blocks.at(-1).push(l);
  });
  const clauses = add.split(/\n(?=제\d+조\s*\()/).filter(Boolean);
  return {
    ocr,
    blocks: blocks.map((x) => {
      const text = x.join("\n");
      const first = text.match(new RegExp(`^[\\s\\S]*?${loose("한다")}\\s*\\.`));
      return { text, head: squash((first ? first[0] : text).replace(/“[^”]*”/g, " ")) };
    }),
    addenda: clauses,
    sheets,
    effective: [...new Set([...(clauses[0] || "").matchAll(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g)]
      .map((d) => `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}`))],
  };
}

const isAddendaEdit = (b) => /^(?:(?:규정|세칙)?제\d+호.*)?부칙/.test(b.head) || /^(?:규정|세칙)?제\d+호[^“]*부칙/.test(b.head);
export const draftBlocks = (d, key) => d.blocks.filter((b) => (key ? mentions(b.head, key) && !isAddendaEdit(b) : false));
export function draftKeys(d) {
  const out = new Set();
  for (const b of d.blocks) {
    if (isAddendaEdit(b)) { out.add("부칙"); continue; }
    const m = b.head.match(/^제(\d+)조(?:의(\d+))?/);
    if (m) out.add(labelOf(m[2] ? `${m[1]}-${m[2]}` : m[1]));
    else { const x = b.head.match(/^(별표|별지)제?(\d+)(?:의(\d+))?/); if (x) out.add(`${x[1]}${x[2]}${x[3] ? `의${x[3]}` : ""}`); }
  }
  return [...out];
}

// 예고안이 이미 현행 판에 들어갔는가 — "applied" 들어감 / "maybe" 시행일은 같지만 문구로 확인 못 함 / "" 아님
// 포털이 현행 판의 개정일을 예고일보다 앞선 날짜로 적으면, 이미 시행된 안이 '예고 중'으로 나온다
// (KRX금시장 운영규정 시행세칙 제31차 — 개정일 표기 2026-10-26, 예고 11-11, 시행 12-14. 2026-12-30).
// 시행일이 같아도 아직 안 들어간 안이 있으므로(같은 날 시행된 제30차에는 없었음) 바꾸는 문구 “A”를 “B”로 를 현행 조문과 대조한다.
export function appliedState(draft, cur, current) {
  if (!draft || !cur || !current || !draft.effective.includes(current.effective)) return "";
  const q = (s) => squash(s).replace(/[“”"「」]/g, "");
  let seen = 0;
  for (const b of draft.blocks) {
    const h = squash(b.head).match(/^제(\d+)조(?:의(\d+))?/);
    const pairs = [...b.text.matchAll(/[“"]([^”"]+)[”"]\s*[을를]\s*(?:각각\s*)?[“"]([^”"]+)[”"]\s*(?:으로|로)/g)];
    if (!h || !pairs.length) continue;
    const art = cur.articles.find((x) => x.key === (h[2] ? `${h[1]}-${h[2]}` : h[1]));
    if (!art) return "maybe";
    const t = q(art.text);
    for (const [, from, to] of pairs) {
      if (!t.includes(q(to)) || (!q(to).includes(q(from)) && t.includes(q(from)))) return "maybe";
      seen++;
    }
  }
  return seen ? "applied" : "maybe";
}

// ── 응답 블록 ──────────────────────────────────────────────────────────────
const MAX = 7000;

// target: {key} 조문 / {annex:"별표10"} 별표 / {} 전문
export function renderProposals(rule, cur, target, ruleName) {
  const { decided = [], drafts = [], noticeError, today } = rule;
  const { key, annex } = target;
  const what = key ? labelOf(key) : annex || "이 규정";
  const L = [];
  let prev = cur, prevAnnexes = rule.annexes, hit = false, unread = false;

  for (const d of decided) {
    const r = d.rev;
    L.push("", `[의결됨 · 시행 전] 제${r.cha}차 ${r.kind}(${r.no})${d.header ? `, 개정일 ${d.header.promulgated}` : ""} — 시행일 ${undated(r.effective) ? "미정" : r.effective} (근거: 거래소 법무포털의 확정 조문)`);
    if (undated(r.effective)) L.push(`시행일은 아직 포털에 정해지지 않았습니다(보통 부칙이 "세칙으로 정하는 날"로 미뤄 두고, 짝이 되는 시행세칙의 부칙이 날짜를 정함). 답변에 '의결됨 · 시행일 미정'으로 밝히고, 언제부터인지 묻는 질문이면 그 시행세칙의 부칙과 예고를 조회하세요.`);
    if (!d.rule || !prev) { unread = true; L.push(`⚠ 이 개정의 조문을 읽지 못했습니다${d.error ? `(${d.error})` : ""}. ${what}가 바뀌는지 '미확인'으로 밝히고 KIND 공지(규정명 + 일부개정규정)로 확인하세요.`); continue; }
    const keys = changedKeys(prev, d.rule);
    if (key) {
      const a = prev.articles.find((x) => x.key === key), b = d.rule.articles.find((x) => x.key === key);
      if (keys.includes(key)) {
        hit = true;
        L.push(a && b ? `${what}에서 달라지는 내용(【 】는 바뀐 글자 표시):` : a ? `${what}는 이 개정으로 없어집니다.` : `${what}는 이 개정으로 새로 생깁니다:`);
        if (b) L.push(clip(a ? renderDiff(diffText(a.text, b.text)) : b.text, MAX));
      } else L.push(`${what}의 본문은 이 개정으로 바뀌지 않습니다.`);
    } else if (annex) {
      const c = annexChange(prevAnnexes, d.annexes, annex), t = d.annexText?.[annex];
      const sign = (x) => (x ? x.revisions || "없음" : "목록에 없음");
      if (!c) L.push(`[${annex}] 이 개정으로 바뀌지 않습니다(원본 파일과 개정일 표기가 현행과 같음).`);
      else {
        hit = true;
        const same = t && t.before !== undefined && t.after !== undefined && !(t.hunks = diffText(annexLines(t.before), annexLines(t.after))).length;
        L.push(!c.before ? `[${annex}] 이 개정으로 새로 생깁니다.` : !c.after || c.after.deleted ? `[${annex}] 이 개정으로 없어집니다.`
          : same ? `[${annex}] 원본 파일은 새로 올라왔지만 글 내용은 현행과 같습니다.` : `[${annex}] 바뀝니다 — 개정일 표기 현행 ${sign(c.before)} → 시행 전 판 ${sign(c.after)}`);
        if (t?.error) { unread = true; L.push(`⚠ 별표 원본을 읽지 못했습니다(${t.error}). 무엇이 바뀌는지는 '내용 미확인'으로 밝히세요.`); }
        else if (t?.hunks?.length) L.push("현행과 달라지는 내용(별표 원본 파일끼리 비교, 【 】는 바뀐 글자 표시):", clip(renderDiff(t.hunks), 12000));
        else if (t && t.before === undefined && t.after !== undefined) L.push(clip(annexLines(t.after), 12000));
      }
    }
    const was = new Map((prevAnnexes || []).map((x) => [x.kind, `${x.title}|${x.revisions}|${x.file?.server}`]));
    const ax = d.annexes && prevAnnexes ? d.annexes.filter((x) => was.get(x.kind) !== `${x.title}|${x.revisions}|${x.file?.server}`).map((x) => x.kind) : [];
    L.push(`이 개정이 고치는 조문 전체: ${keys.length ? keys.map(labelOf).join(", ") : "본칙 변경 없음"}${ax.length ? ` / 별표·서식: ${ax.join(", ")}` : ""}`);
    if (!key && !annex && (keys.length || ax.length)) hit = true;
    const ad = decidedAddenda(prev, d.rule, key, today, ruleName);
    if (ad.fresh.length) L.push("시행일·경과조치:", clip(ad.fresh.join("\n"), MAX));
    if (ad.edited.length) { hit = true; L.push("함께 바뀌는 예전 부칙(단계 적용 일정 등):", clip(ad.edited.join("\n"), MAX)); }
    prev = d.rule;
    prevAnnexes = d.annexes || prevAnnexes;
  }

  for (const n of drafts) {
    const dl = (n.due || "").match(/(\d{4})\.(\d{1,2})\.(\d{1,2})/);
    // 기한을 본문에서 못 읽으면 '의견수렴 중'으로 단정하지 않는다. 올라온 지 7일이 지났으면 의결됐을 수 있는 것으로 본다(가장 짧은 의견수렴이 7일이었음)
    const over = dl ? `${dl[1]}-${dl[2].padStart(2, "0")}-${dl[3].padStart(2, "0")}` < today : daysBetween(n.date, today) > 7;
    L.push("", `[${over ? `예고 · 의견수렴 기한 ${dl ? "지남" : "미확인(올라온 지 7일 넘음)"} — 이미 의결됐을 수 있음(${n.state === "maybe" ? "안의 시행일이 현행 판의 시행일과 같음" : "포털에는 확정 조문이 아직 없음"})` : `예고 · 확정 전(${dl ? "의견수렴 중" : "의견 제출기한 미확인"})`}] ${n.date} ${n.title}${n.due ? `, 의견 제출기한 ${n.due}` : ""}`);
    // 포털 게시가 의결보다 늦을 때가 있다 — 파생 시행세칙 제2525호는 확정 개정문이 회원사에 돌았는데 포털 연혁에는 없었다(2026-12-26 답변 시험)
    const mine = !n.draft ? [] : key ? draftBlocks(n.draft, key) : annex ? n.draft.blocks.filter((b) => new RegExp(`${annex.replace(/(별표|별지)/, "$1제?")}(?!\\d|의\\d)`).test(b.head)) : [];
    if (over && (mine.length || !n.draft || (!key && !annex))) L.push(`⚠ 답하기 전에 웹 검색으로 확정 여부를 확인하세요: "${ruleName} ${/시행세칙$/.test(ruleName) ? "일부개정세칙" : /지침$/.test(ruleName) ? "일부개정지침" : "일부개정규정"}"으로 개정문(규정 제○○호)이나 의결 보도(증권사 공지·KIND 공지·뉴스)를 찾습니다. 찾으면 '의결됨 · 시행 전'으로 쓰고 아래 안과 같은지 대조하며, 못 찾으면 '의결 여부 미확인'으로 밝히세요. 찾지 않은 채 '아직 확정 전'이라고 쓰지 않습니다.`);
    if (!n.draft) {
      unread = true;
      L.push(`⚠ 예고 첨부의 개정안을 읽지 못했습니다(${n.error || "사유 모름"}). ${what}가 바뀌는지, 언제 시행되는지는 '미확인'으로 밝히고, 위 [판 확인]의 예고 요지까지만 알리세요.`);
      continue;
    }
    const d = n.draft;
    L.push(`안에 적힌 시행일: ${d.effective.length ? d.effective.join(", ") : "부칙에서 날짜를 찾지 못함 — 아래 부칙 글을 볼 것"} (근거: 예고 첨부 「${n.file}」)`);
    if (n.state === "maybe") L.push("⚠ 안에 적힌 시행일이 현행 판의 시행일과 같습니다. 이미 현행 조문에 들어 있을 수 있으니 아래 고치는 문장을 현행 조문과 대조하고, 들어 있으면 개정안이 아니라 현행 내용으로 답하세요.");
    else if (d.effective.length && d.effective.every((x) => x <= today)) L.push("⚠ 안에 적힌 시행일이 지났는데 포털 연혁에는 새 판이 없습니다. 이미 시행됐을 수 있으니 '시행 여부 미확인'으로 밝히고 KIND 공지로 확인하세요.");
    if (d.ocr) L.push("⚠ 이 첨부는 글자 정보가 없어 글자 인식으로 읽었습니다. 숫자·이름이 틀릴 수 있으니 '원문 대조 필요'로 밝히세요.");
    if (mine.length) { hit = true; L.push(`[${what}] 고치는 문장(개정안 원문, 줄바꿈 자리의 띄어쓰기는 원문과 다를 수 있음):`, clip(mine.map((b) => b.text).join("\n"), MAX)); }
    else if (key || annex) L.push(`[${what}] 고치는 문장은 이 안에 없습니다.`);
    // 문장을 잘못 나눴을 때의 안전망: 다른 조문의 문장 뒤에 이 조문으로 시작하는 줄이 있으면 '없음'으로 끝내지 않는다
    const stray = !(key || annex) ? [] : d.blocks.filter((b) => !mine.includes(b)).flatMap((b) => {
      const ls = b.text.split("\n"), at = ls.findIndex((l, i) => i > 0 && squash(l).startsWith(what) && !/^의?\d/.test(squash(l).slice(what.length)));
      return at > 0 ? [ls.slice(at).join("\n")] : [];
    });
    if (stray.length) { hit = true; L.push(`⚠ 다른 조문을 고치는 문장 뒤에 ${what}(으)로 시작하는 글이 이어져 있습니다. ${what}를 고치는 문장일 수 있으니 읽고 판단하세요:`, clip(stray.join("\n"), 3000)); }
    const refs = [...new Set(mine.flatMap((b) => [...b.head.matchAll(/별지(\d*)(?:과|와)같이/g)].map((m) => m[1] || "0")))];
    for (const r of refs) {
      const name = `별지${r === "0" ? "" : ` ${r}`}`;
      if (d.sheets[r]) L.push(`위 문장이 가리키는 <${name}>의 내용${d.sheets[r].ocr ? "(⚠ 글자 인식으로 읽음 — 수식·표 배치·숫자가 틀릴 수 있으니 근거로 쓰기 전에 예고 첨부 원문과 대조하고, 못 했으면 답변에 밝히세요)" : ""}:`, clip(annexLines(d.sheets[r].text), 9000));
      else L.push(`⚠ 위 문장이 가리키는 <${name}>의 내용은 찾지 못했습니다 — '내용 미확인'으로 밝히세요.`);
    }
    L.push(`이 안이 고치는 곳 전체: ${draftKeys(d).join(", ") || "읽지 못함"}`);
    if (!key && !annex && draftKeys(d).length) hit = true;
    const extra = d.blocks.filter(isAddendaEdit);
    if (extra.length) L.push("예전 부칙을 고치는 문장:", clip(extra.map((b) => b.text).join("\n"), 2500));
    const ad = pickClauses(d.addenda, key);
    if (ad.length) L.push("안의 부칙(시행일·경과조치):", clip(ad.join("\n"), 4000) + leftOut(d.addenda, ad));
  }

  if (!L.length) return noticeError ? `── 시행 전 개정안 ──\n의결된 시행 전 개정은 연혁에 없습니다. ⚠ 예고 목록은 읽지 못했습니다 — '예고 미확인'으로 밝히세요.` : "";
  const top = [
    `── 시행 전 개정안과 ${what} — ${key || annex ? "위 현행" : "현행"} ${key ? "조문" : "내용"}에는 들어 있지 않음 ──`,
    hit && !key && !annex
      ? "이 규정에 바뀌는 조문이 있습니다. 여기에는 바뀌는 조문의 번호와 부칙만 싣습니다 — 아래 '고치는 조문 전체'·'고치는 곳 전체'에 질문과 이어지는 조문·별표가 있으면 article_no로 그 조문을 다시 조회해 달라지는 내용을 받으세요. 답변에는 현행 기준의 답, 달라지는 내용, 시행일, 시행 전과 후에 각각 적용되는 것을 함께 쓰세요."
      : hit
      ? "답변에 꼭 담을 것: ① 지금 적용되는 현행 기준의 답 ② 개정안이 있다는 사실과 단계(의결됨/예고 중) ③ 현행과 달라지는 내용 ④ 시행일, 그리고 시행 전과 후에 각각 무엇이 적용되는지(경과조치 포함). 예고 중인 안은 확정 과정에서 문구·시행일이 바뀔 수 있다고 밝히세요."
      : unread
        ? "답변에 꼭 담을 것: 현행 기준의 답, 개정안이 있다는 사실, 그리고 아래 ⚠대로 확인하지 못한 것."
        : `답변에 꼭 담을 것: 현행 기준의 답, 그리고 개정안이 있지만 ${what} 자체는 바뀌지 않는다는 사실과 시행일. 아래 '고치는 조문'에 질문과 이어지는 조문이 있으면 그 조문도 조회하세요.`,
  ];
  if (noticeError) L.push("", "⚠ 예고 목록은 읽지 못했습니다 — '예고 미확인'으로 밝히세요.");
  return top.concat(L).join("\n");
}
