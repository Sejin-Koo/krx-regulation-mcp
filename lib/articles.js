// 조문 원문을 포털이 붙인 조문 표시(anchor)로 자른다.
//   본칙: <a name="bon153"><strong>제153조(…)</strong></a>, 제47조의2는 bon47bu2
//   부칙: <p class="buchik_title">부칙 <제2342호, 2025. 7. 9.></p> 안에 <a name="buc…"><strong>제4조(…)</strong></a>
// 글자 모양("제N조(")으로 자르면 "제51조(제59조에서 준용하는 경우를 포함한다)" 같은 인용에서 조문이 끊긴다
// (2026-12-26 확인: 등록 규정 2,410개 조문 중 11개가 중간에서 끊기고 1개는 다른 글이 나왔다).

// 부칙 제목의 날짜. 포털 표기가 흔들린다: "2025. 7. 9." · "2026-04-20" · "2024 .11. 29."
// (2026-12-26 전수 확인 — 앞의 꼴만 읽어 5개 규정의 부칙 5건이 말없이 빠졌다)
export function titleDate(title) {
  const d = title.match(/(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/);
  return d ? `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}` : null;
}

const ENT = { nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", middot: "·", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", times: "×", divide: "÷", le: "≤", ge: "≥", ndash: "–", mdash: "—", bull: "•", deg: "°", plusmn: "±", radic: "√", sum: "∑", amp: "&" };
const decode = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? ENT[n.toLowerCase()] ?? m);

const inline = (h) => decode(h.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

// 표는 한 행을 한 줄로 — 칸이 붙어 버리면 단계 적용 표(기간·금액)를 잘못 읽는다.
const tableText = (t) =>
  "\n" + [...t.matchAll(/<tr[\s\S]*?<\/tr>/gi)]
    .map((r) => "| " + [...r[0].matchAll(/<t[dh][\s\S]*?<\/t[dh]>/gi)].map((c) => inline(c[0])).join(" | ") + " |")
    .join("\n") + "\n";

export function toText(html) {
  const s = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, "")
    .replace(/<img[^>]*histIcon[^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<table[\s\S]*?<\/table>/gi, tableText)
    .replace(/<\/strong>\s*<\/a>/gi, " ")
    .replace(/<img[^>]*>/gi, " [그림 — 포털 원문에서 확인] ")
    .replace(/<(?:div|p)\b[^>]*>|<\/(?:div|p)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decode(s).split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean).join("\n");
}

const keyOf = (n, sub) => (sub ? `${n}-${sub}` : String(n));
export const labelOf = (key) => { const [n, s] = key.split("-"); return `제${n}조${s ? `의${s}` : ""}`; };

// "제47조의2", "47조", "47의2", "47-2", "제47조제1항제9호" → "47-2" 꼴. 항·호가 붙어도 조 전체를 돌려준다.
export function articleKey(s) {
  const m = String(s || "").replace(/\s+/g, "").match(/^제?(\d+)(?:조)?(?:(?:의|-)(\d+))?(?=$|제|조|항|\()/);
  return m ? keyOf(Number(m[1]), m[2] && Number(m[2])) : null;
}

// {articles:[{key,text}], addenda:[{no,date,title,clauses:[text]}]} — 구조를 못 읽으면 null
export function parseRule(html) {
  const from = html.search(/<div[^>]*(?:class|id)="innerbody"/);
  const list = html.indexOf('id="jomunList"');
  let body = html.slice(from < 0 ? 0 : from, list > from ? html.lastIndexOf("<div", list) : undefined);
  const b0 = body.indexOf('<p class="buchik_title"');
  const main = b0 < 0 ? body : body.slice(0, b0);
  const marks = [...main.matchAll(/<a name="bon(\d+)(?:bu(\d+))?"/g)];
  if (!marks.length) return null;
  const articles = marks.map((m, i) => {
    let h = main.slice(m.index, marks[i + 1]?.index);
    const cut = h.search(/<div id="\d+">\s*<img[^>]*(?:icon_print|btn_hi)|<p class="(?:pyun|jang|jeol|gwan)"/);
    if (cut > 0) h = h.slice(0, cut);
    return { key: keyOf(Number(m[1]), m[2] && Number(m[2])), text: toText(h) };
  });
  const addenda = (b0 < 0 ? "" : body.slice(b0)).split(/(?=<p class="buchik_title")/).filter(Boolean).map((h) => {
    const end = h.indexOf("</p>");
    const title = toText(h.slice(0, end)).replace(/\n/g, " ");
    const rest = h.slice(end + 4).replace(/<\/body>[\s\S]*$/, "");
    return {
      title,
      date: titleDate(title),
      clauses: rest.split(/(?=<a name="buc)/).map(toText).filter((t) => t && !/^\[(?:신설|개정)[^\]]*\]$/.test(t)),
    };
  });
  return { articles, addenda };
}

export const findArticle = (rule, key) => rule.articles.find((a) => a.key === key) || null;

export function fullText(rule) {
  return rule.articles.map((a) => a.text).join("\n\n") +
    rule.addenda.map((b) => `\n\n${b.title}\n${b.clauses.join("\n")}`).join("");
}

const num = (key) => { const [n, s] = key.split("-").map(Number); return n * 1000 + (s || 0); };

// 별표 번호로도 찾는다(2.4.5): "별표 7 제1호", "별표 제2의2", "별표 5의3제5항", "별표 6부터 별표 10까지", "별표 1, 2".
// 별표만 시행일이 다른 개정이 있는데(예: 세칙은 2025-07-10, 별표 10 제1호1)은 2027-01-01) 조문 번호로만 찾아 별표 조회에는 부칙이 빠졌다.
const ANNEX_NO = "제?\\s*(\\d+)(?:\\s*의\\s*(\\d{1,2})(?!\\d|\\s*[년월일]))?";
export const BARE_ANNEX = /별표(?!\s*제?\s*\d)/;
export function mentionsAnnex(clause, key) {
  if (key === "별표") return BARE_ANNEX.test(clause); // 별표가 하나뿐이라 번호가 없는 규정
  const want = num(key.replace("별표", "").replace("의", "-"));
  const text = clause.replace(/\s+/g, " ");
  for (const m of text.matchAll(new RegExp(`별표\\s*${ANNEX_NO}((?:\\s*[,·ㆍ]\\s*\\d+(?:의\\d+)?(?![\\d.)]|\\s*[년월일]))*)`, "g"))) {
    const from = num(keyOf(m[1], m[2]));
    if (from === want || [...m[3].matchAll(/(\d+)(?:의(\d+))?/g)].some((x) => num(keyOf(x[1], x[2])) === want)) return true;
    const to = text.slice(m.index + m[0].length).match(new RegExp(`^\\s*(?:부터|내지)\\s*(?:별표\\s*)?${ANNEX_NO}`));
    if (to && from <= want && want <= num(keyOf(to[1], to[2]))) return true;
  }
  return false;
}

export function mentions(clause, key) {
  if (key.startsWith("별표")) return mentionsAnnex(clause, key);
  const text = clause.replace(/^제\d+조(?:의\d+)?\s*\([^)]*\)/, ""); // 부칙 자신의 조 번호는 언급이 아니다
  const [n, s] = key.split("-");
  if (new RegExp(`제${n}조${s ? `의${s}(?!\\d)` : "(?!의\\s*\\d)"}`).test(text)) return true;
  for (const m of text.matchAll(/제(\d+)조(?:의(\d+))?[^,.]{0,12}부터 ?제(\d+)조(?:의(\d+))?[^,.]{0,12}까지/g)) {
    if (num(keyOf(m[1], m[2])) <= num(key) && num(key) <= num(keyOf(m[3], m[4]))) return true;
  }
  return false;
}

const YEARS = 3, MAX_CHARS = 5000;
// 날짜를 못 읽은 부칙은 '오래된 것'으로 보고 빼지 않고 최근 것으로 다룬다. "별표 및 서식" 칸은 부칙이 아니다.
const isAddendum = (b) => /^부\s*칙/.test(b.title);
const isRecent = (b, since) => (b.date ? b.date >= since : isAddendum(b));

export const clauseTitle = (c) => (c.match(/^제\d+조(?:의\d+)?\s*\([^)]*\)/) || [c.replace(/\s+/g, " ").slice(0, 40)])[0].replace(/\s+/g, " ");

// 본칙 조 번호를 하나도 적지 않은 부칙 조항(예: "제4조(매매거래정지에 관한 경과조치) … 매매거래정지에는 종전의 규정을 적용한다").
// 번호로는 어느 조문에 걸리는지 알 수 없으므로 '관계없다'고 보지 않는다. 시행일·다른 규정의 개정은 뺀다.
export function unnumbered(clause) {
  if (/^제\d+조(?:의\d+)?\s*\((?:시행일|다른 규정의 개정)/.test(clause)) return false;
  // "이 규정은 2026년 9월 23일부터 시행한다."뿐인 부칙은 [판 확인]의 시행일과 같은 내용이라 싣지 않는다. 다른 말(다만·적용 등)이 붙으면 그대로 싣는다.
  if (/^이\s*[가-힣]{2,6}\s*[은는]\s*\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일부터\s*시행한다\.?\s*(?:\[[^\]]*\]\s*)?$/.test(clause.trim())) return false;
  return !/제\d+조/.test(clause.replace(/^제\d+조(?:의\d+)?\s*(?:\([^)]*\))?/, "").replace(/부칙\s*제\d+조/g, ""));
}

// 고친 곳 전체에 걸리는 조항(예: "제2조(적용례) 개정규정은 이 세칙 시행일 이후에 규정 제47조…로 지정되는 법인부터 적용한다").
// 적힌 번호는 대상을 가리킬 뿐 고친 곳이 아니므로, 어느 조문·별표에 걸리는지 가리지 못한 것으로 알린다.
export const wholeRevision = (clause) =>
  /^제\d+조(?:의\d+)?\s*\([^)]*\)\s*(?:①\s*)?(?:이\s*[가-힣]{2,4}의\s*)?개정\s*(?:규정|세칙|지침)[은는]/.test(clause);

// 조문 제목의 낱말이 그 조항에 나오는가 — 제153조(매매거래정지 및 해제) ↔ "매매거래정지에 관한 경과조치"
export function sharesTitle(clause, articleText = "") {
  const title = (articleText.match(/^제\d+조(?:의\d+)?\s*\(([^)]*)\)/) || [])[1] || "";
  const c = clause.replace(/\s/g, "");
  return title.split(/[\s·ㆍ,]+/).some((w) => w.length >= 4 && c.includes(w));
}

// "부칙(유가증권시장 상장규정) <…>"처럼 다른 규정을 고치면서 딸려 온 부칙. 그 안의 조 번호는 다른 규정의 것이므로,
// '다른 규정의 개정' 조항이 이 규정의 이 조문을 고친 경우에만 그 조항과 시행일·특례·특례가 가리키는 조항을 싣는다.
function borrowedClauses(b, ruleName, key) {
  const name = ruleName.replace(/\s/g, "");
  const edits = b.clauses.filter((c) => {
    if (!/^제\d+조\s*\(다른 규정의 개정\)/.test(c)) return false;
    const t = c.replace(/\s/g, "");
    for (let i = t.indexOf(name); i >= 0; i = t.indexOf(name, i + 1)) {
      if (t.startsWith("시행세칙", i + name.length)) continue;
      const from = t.indexOf("다음과같이개정", i);
      if (from < 0) return false;
      const to = t.indexOf("다음과같이개정", from + 7);
      if (mentions(t.slice(from, to < 0 ? undefined : to), key)) return true;
    }
    return false;
  });
  if (!edits.length) return [];
  const special = b.clauses.filter((c) => /^제\d+조\s*\(다른 규정의 개정에 따른/.test(c) && c.replace(/\s/g, "").includes(name));
  const refs = new Set(special.flatMap((c) => [...c.replace(/^제\d+조/, "").matchAll(/부칙 ?제(\d+)조/g)].map((m) => m[1])));
  return b.clauses.filter((c) => {
    const n = c.match(/^제(\d+)조/)?.[1];
    return edits.includes(c) || special.includes(c) || n === "1" || refs.has(n);
  });
}

// 이 조문을 언급하는 부칙. 최근 3년 개정이거나, 본문에 조회일 이후 날짜가 있는(아직 진행 중인) 것만 싣고 나머지는 건수만 알린다.
export function relatedAddenda(rule, key, today, ruleName = "") {
  const since = `${Number(today.slice(0, 4)) - YEARS}${today.slice(4)}`;
  const shown = [], old = [], unsure = [];
  const annex = key.startsWith("별표");
  const body = (!annex && findArticle(rule, key)?.text) || "";
  // 별표에 걸리는지 가리지 못한 조항: 별표를 적지 않았고, 번호가 아예 없거나 개정 전체에 걸리는 것
  const vague = (c) => !(annex && /별표/.test(c)) && (unnumbered(c) || wholeRevision(c));
  for (const b of rule.addenda) {
    const borrowed = /^부칙\s*\(/.test(b.title);
    let hits = borrowed ? borrowedClauses(b, ruleName, key)
      : b.clauses.filter((c) => (mentions(c, key) && !/^제\d+조\s*\(다른 규정의 개정\)/.test(c)) || (unnumbered(c) && sharesTitle(c, body)));
    // 별표의 적용례는 "이 세칙 시행일 이후"라고만 적으므로 그 부칙의 시행일 조항을 함께 싣는다
    if (annex && hits.length && !borrowed && !hits.includes(b.clauses[0])) hits = [b.clauses[0], ...hits];
    if (annex) hits = [...hits].reverse(); // 끝에서 전체를 뒤집어 최근 부칙부터 보이므로, 한 부칙 안에서는 시행일이 먼저 오게 한다
    if (!borrowed && isRecent(b, since)) {
      for (const c of b.clauses) if (vague(c) && !hits.includes(c)) unsure.push(`${b.title} ${c.replace(/\s+/g, " ").slice(0, 90)}${c.length > 90 ? "…" : ""}`);
    }
    for (const c of hits) {
      const running = [...c.matchAll(/(\d{4})년 ?(\d{1,2})월 ?(\d{1,2})일/g)]
        .some((d) => `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}` >= today);
      (isRecent(b, since) || running ? shown : old).push({ title: b.title, text: c });
    }
  }
  return { shown: shown.reverse(), old: old.length, unsure: unsure.reverse() };
}

export function renderAddenda(rule, key, today, ruleName = "") {
  const { shown, old, unsure } = relatedAddenda(rule, key, today, ruleName);
  const annex = key.startsWith("별표"), it = annex ? "별표" : "조문";
  const rest = unsure.length ? `(고친 곳을 번호로 밝히지 않아 이 ${it}에 걸리는지 가리지 못한 최근 ${YEARS}년 부칙 ${unsure.length}건 — 앞부분만. 질문과 이어지면 article_no='부칙'으로 전문을 보세요)\n${unsure.map((u) => `· ${u}`).join("\n")}` : "";
  if (!shown.length) return rest;
  const L = [
    `── 이 ${it}의 적용 시기·단계 적용·경과조치(부칙) — 조회일 ${today} ──`,
    annex
      ? "⚠ 별표 본문의 일부가 아직 시행 전이거나 특정 시점 이후의 신청·지정부터만 적용될 수 있습니다. 아래 부칙이 이 별표(또는 그 항목)의 시행일을 따로 정했으면 그날 전에는 '시행 전'이라고 밝히고, 적용 대상·시점을 함께 답하세요. 시행 전 항목의 종전 내용은 이 본문에 없으니 모르면 '종전 내용 미확인'으로 밝히세요."
      : "⚠ 위 조문의 숫자·요건이 아직 시행 전이거나, 아래 표의 기간별 값으로 바뀌어 적용될 수 있습니다. 조회일이 들어 있는 기간의 값을 '지금 적용되는 기준'으로 답하고, 조문에 적힌 값과 다르면 둘 다 밝히세요.",
  ];
  let used = 0, skipped = 0;
  for (const s of shown) {
    if (used && used + s.text.length > MAX_CHARS) { skipped++; continue; }
    used += s.text.length;
    L.push("", s.title, s.text);
  }
  if (skipped) L.push("", `(길이 때문에 싣지 않은 관련 부칙 ${skipped}건 — article_no='부칙'으로 조회)`);
  if (old) L.push("", `(이 ${it}${annex ? "를" : "을"} 언급하는 3년 넘은 부칙 ${old}건은 생략 — 필요하면 article_no 없이 전문 조회)`);
  if (rest) L.push("", rest);
  return L.join("\n");
}

// 본문 머리의 "[일부개정 2025. 10. 13 규정 제2363호 <시행일 : 2025. 11. 24>]" → "2025-11-24". 첫 줄에만 있고, 없는 규정도 있다(코스닥 실질심사지침).
export function headerEffective(html) {
  const p = (html.match(/<p class="jang"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "";
  const m = p.replace(/&nbsp;/g, " ").match(/시행일\s*:\s*(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
}

// 포털 연혁의 시행일이 부칙과 다른 판이 있다 — 회원관리규정 제15차(연혁 2025-09-22, 부칙 2025-11-03), 코스닥 실질심사지침(2025-07-09, 07-10).
// 시행일은 부칙이 정하므로 다르면 알린다(2026-12-26 등록 26개 전수 확인). 부칙이 "세칙으로 정하는 날"로 미룬 신종증권 본규정은
// 연혁에 의결일(2025-09-22)이 적혀 있어, 부칙에 날짜가 없으면 본문 머리의 시행일(10-24)로 대조한다(2026-12-30).
// 머리에는 날짜가 하나뿐이다 — 종류형집합투자기구 운영규정은 2025-05-12 시행이지만 제4장은 세칙 부칙이 2025-10-27로 정했다.
// 마지막 부칙이 다른 규정의 개정에 딸린 "부칙(○○지침)"이어도 그것이 현행 판의 부칙이다 — 건너뛰면 앞 개정의 날짜로 답하게 된다(코스닥 소속부 운영기준 등 3건).
export function effectiveGap(rule, current, today, header = null) {
  const b = current && rule.addenda.filter(isAddendum).at(-1);
  const m = b && (b.clauses[0] || "").match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일부터\s*시행/);
  if (!current || (!m && !header)) return "";
  const d = m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : header;
  if (d === current.effective) return "";
  return `⚠ 시행일은 ${d}로 답하세요 — ${m ? `${b.title}이 정한 날이고` : "포털 본문 머리에 적힌 시행일이고(부칙에는 날짜가 없음)"}, 위 연혁의 ${current.effective}은(는) 포털 표기가 다른 것입니다.` +
    (m ? "" : " 이 날짜를 정한 시행세칙이 일부 장·조문의 시행일을 따로 늦췄을 수 있으니 그 시행세칙의 article_no='부칙'도 확인하세요.") +
    (d > today ? ` 조회일에는 아직 시행 전이므로 이 본문을 '지금 적용되는 기준'으로 쓰지 말고, 종전 내용은 미확인으로 밝히세요.` : "");
}

export function recentAddenda(rule, today) {
  const since = `${Number(today.slice(0, 4)) - YEARS}${today.slice(4)}`;
  const all = rule.addenda.filter(isAddendum), b = all.filter((x) => isRecent(x, since));
  return (b.length ? b : all.slice(-1)).reverse().map((x) => `${x.title}\n${x.clauses.join("\n")}`).join("\n\n");
}
