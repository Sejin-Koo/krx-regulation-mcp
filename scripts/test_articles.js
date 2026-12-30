// 조문 자르기·관련 부칙 시험(네트워크 없음). 포털 응답과 같은 모양의 HTML을 쓴다.
import assert from "node:assert/strict";
import { articleKey, parseRule, findArticle, relatedAddenda, renderAddenda, recentAddenda, toText, unnumbered, mentionsAnnex, wholeRevision, titleDate, effectiveGap, headerEffective } from "../lib/articles.js";

const icon = `<img src="../../resources/images/common/icon_print.gif" class="histIcon" alt="조항 인쇄"/>`;
const jo = (a, t, b) => `<div id="1${a.length}">${icon}<div class="Mjo" id="jo"><a name="${a}" style="x"><strong>${t}</strong></a>${b} <br/></div><br/></div>\n`;
const buc = (t, b) => `<div id="jo"><a name="buc1"><strong>${t}</strong></a>${b}</div>`;
const html = `<p class="textLink"><a href="#bon1">제1조 목적</a></p><div class="innerbody" id="innerbody"><p class="jang"><a name="9">제1장&nbsp;총칙</a></p>
${jo("bon1", "제1조(목적)", "목적이다.")}
${jo("bon47", "제47조(관리종목지정)", `① 다음과 같다.<div id="ho">1. 폐지. 다만, 제51조(제59조에서 준용하는 경우를 포함한다)에 따라 유예하는 경우는 뺀다.</div><div id="ho">9. 시가총액이 500억원 미달 &middot; 30일</div>`)}
<p class="jeol"><a name="8">제2절 특례</a></p>
${jo("bon47bu2", "제47조의2(특례)", "특례다.")}${jo("bon51", "제51조", "삭제 &lt;2020. 1. 1.&gt;")}
<p class="buchik_title"><a name="7">부칙 &lt;제7호, 2010. 1. 21.&gt;</a></p><div id="jo">① 제47조는 옛것을 따른다.</div>
<p class="buchik_title"><a name="6">부칙 &lt;제8호, 2012. 1. 21.&gt;</a></p>${buc("제2조(적용례)", "제47조는 2027년 1월 1일부터 적용한다.")}
<p class="buchik_title"><a name="5">부칙 &lt;제2342호, 2025. 7. 9.&gt;</a></p>${buc("제1조(시행일)", "2025년 7월 10일부터 시행한다.")}
${buc("제4조(특례)", `제47조제1항제9호는 표에 따른다.<TABLE><TR><TD>적용기간</TD><TD>시가총액</TD></TR><TR><TD>2027년 6월 30일까지</TD><TD>300억원</TD></TR></TABLE>`)}
${buc("제5조(의2 적용례)", "제47조의2는 새 법인부터 적용한다.")}${buc("제6조(다른 규정의 개정)", "공시규정 중 제47조를 고친다.")}
${buc("제7조(범위)", "제45조부터 제48조까지의 개정규정은 새 법인부터 적용한다.")}
<p class="buchik_title"><a name="4">부칙(가나 상장규정) &lt;제2400호, 2025. 9. 9.&gt;</a></p>${buc("제1조(시행일)", "부칙 제3조는 2027년 1월 1일부터 시행한다.")}${buc("제2조(특례)", "제47조제1항의 매출액은 100억원으로 한다.")}
${buc("제3조(다른 규정의 개정)", "가나 공시규정 시행세칙 일부를 다음과 같이 개정한다. 제51조를 뺀다. 가나 공시규정 일부를 다음과 같이 개정한다. 제47조의2 중 50억원을 300억원으로 한다.")}${buc("제4조(다른 규정의 개정에 따른 특례)", "가나 공시규정의 매출액은 부칙 제2조의 값으로 적용한다.")}</div></body></html>
<div class="lawV_listW" id="jomunList">제47조(목록)</div>`;
let n = 0; const ok = (name, f) => { f(); n++; console.log("통과", name); };
const r = parseRule(html), T = "2026-12-26";

ok("본문 인용에서 조문이 끊기지 않는다", () => { const t = findArticle(r, "47").text; assert.match(t, /유예하는 경우는 뺀다\.\n9\. 시가총액이 500억원 미달 · 30일$/); assert.doesNotMatch(t, /특례/); });
ok("조문 수와 조의2·삭제 조문", () => { assert.deepEqual(r.articles.map((a) => a.key), ["1", "47", "47-2", "51"]); assert.equal(findArticle(r, "51").text, "제51조 삭제 <2020. 1. 1.>"); });
ok("조문 번호 읽기", () => { for (const [s, k] of [["제47조", "47"], ["47", "47"], ["제 47 조", "47"], ["제47조의2", "47-2"], ["47조의2", "47-2"], ["47의2", "47-2"], ["제47조제1항제9호", "47"], ["제47조의2제1항", "47-2"], ["제47조 제1항", "47"], ["부칙", null], ["별표10", null]]) assert.equal(articleKey(s), k, s); });
ok("관련 부칙: 최근 3년 또는 진행 중인 것만, 조의2와 다른 규정 개정은 뺀다", () => { const x = relatedAddenda(r, "47", T); assert.deepEqual(x.shown.map((c) => c.text.slice(0, 3)), ["제7조", "제4조", "제2조"]); assert.equal(x.old, 1); });
ok("딸려 온 부칙은 이 규정의 이 조문을 고친 경우만, 시행일·특례와 함께", () => {
  const f = (k) => relatedAddenda(r, k, T, "가나 공시규정").shown.filter((c) => /2400/.test(c.title)).map((c) => c.text.slice(0, 3)).sort();
  assert.deepEqual(f("47-2"), ["제1조", "제2조", "제3조", "제4조"]); assert.deepEqual(f("47"), []); assert.deepEqual(f("51"), []);
});
ok("부칙 표는 행마다 한 줄", () => assert.match(renderAddenda(r, "47", T), /\| 적용기간 \| 시가총액 \|\n\| 2027년 6월 30일까지 \| 300억원 \|/));
ok("관련 부칙이 없으면 붙이지 않는다", () => assert.equal(renderAddenda(r, "1", T), ""));
ok("최근 부칙만 조회", () => { const t = recentAddenda(r, T); assert.match(t, /제2342호/); assert.doesNotMatch(t, /제8호/); });
ok("조 번호 없는 부칙: 조문 제목의 낱말이 있으면 싣고, 가리지 못하면 제목을 알린다", () => {
  const x = parseRule(html.replace(/제7조\(범위\)<\/strong><\/a>[^<]*/, "제7조(매매거래정지에 관한 경과조치)</strong></a>이 규정 시행 전에 확인된 사유에 따른 매매거래정지에는 종전의 규정을 적용한다. ").replace("제47조의2(특례)", "제47조의2(매매거래정지 및 해제)"));
  assert.match(renderAddenda(x, "47-2", T), /매매거래정지에는 종전의 규정을 적용한다/);
  const other = renderAddenda(x, "47", T);
  assert.doesNotMatch(other.split("앞부분만")[0], /매매거래정지에는/); assert.match(other, /1건 — 앞부분만[^\n]*\n· 부칙 <제2342호, 2025\. 7\. 9\.> 제7조\(매매거래정지에 관한 경과조치\)/);
  assert.doesNotMatch(other, /앞부분만[\s\S]*시행일/);
});
ok("시행일뿐인 부칙은 싣지 않고, 다른 말이 붙으면 싣는다", () => { assert.equal(unnumbered("이 규정은 2026년 9월 23일부터 시행한다."), false); assert.equal(unnumbered("이 세칙은 2026년 10월 2일부터 시행한다."), false); assert.equal(unnumbered("이 규정은 2026년 9월 23일부터 시행한다. 다만, 이미 정지된 종목은 종전에 따른다."), true); });
ok("다른 법의 조 번호·자기 조 번호 구분", () => { assert.equal(unnumbered("제4조(정지에 관한 경과조치) 종전의 규정을 적용한다."), true); assert.equal(unnumbered("제5조(적용례) 제47조는 새 법인부터 적용한다."), false); assert.equal(unnumbered("제1조(시행일) 이 규정은 시행한다."), false); });
ok("별표 번호 읽기(실제 부칙 표기)", () => {
  const f = (t) => ["1", "2", "2의2", "5", "5의3", "6", "7", "8", "9", "10", "12", "13", "24"].filter((k) => mentionsAnnex(t, `별표${k}`));
  assert.deepEqual(f("다만, 제51조 및 별표 7, 별표 10의 개정규정은 2026년 7월 1일부터 시행하고, 별표 12, 별표 13의 개정규정은 2026년 7월 23일부터 시행한다."), ["7", "10", "12", "13"]);
  assert.deepEqual(f("제12조의15제2항제4호, 별표 5제1항 및 제2항, 별표 5의3제5항의 개정규정은"), ["5", "5의3"]);
  assert.deepEqual(f("별표 6부터 별표 10까지, 업무서식 17부터 18까지와 20부터 22까지를 각각 삭제한다."), ["6", "7", "8", "9", "10"]);
  assert.deepEqual(f("별표 제2의2의 개정규정은"), ["2의2"]); assert.deepEqual(f("별표 2의\n개정규정은 2027년 3월 1일부터"), ["2"]);
  assert.deepEqual(f("별표 1, 2 및 별표 24를 고친다. 별표 2의 2026년 값"), ["1", "2", "24"]); assert.deepEqual(f("별표 1, 2026. 9. 1."), ["1"]); assert.deepEqual(f("별지 제10호 서식"), []);
});
ok("별표의 부칙: 시행일을 따로 정한 단서·적용례와 그 부칙의 시행일을 함께, 다른 별표 것은 뺀다", () => {
  const x = parseRule(html.replace("</div></body>", `<p class="buchik_title"><a name="3">부칙 &lt;제2345호, 2025. 7. 9.&gt;</a></p>${buc("제1조(시행일)", "이 세칙은 2025년 7월 10일부터 시행한다. 다만, 별표 10 제1호1)의 개정규정은 2027년 1월 1일부터 시행한다.")}
<p class="buchik_title"><a name="2">부칙 &lt;제2478호, 2026. 7. 31.&gt;</a></p>${buc("제1조(시행일)", "이 세칙은 2026년 8월 3일부터 시행한다.")}${buc("제2조(적용례)", "별표 6 제3호의2의 개정규정은 이 세칙 시행일 이후 신청하는 법인부터 적용한다.")}
<p class="buchik_title"><a name="1">부칙 &lt;제2486호, 2026. 8. 27.&gt;</a></p>${buc("제2조(적용례)", "개정규정은 이 세칙 시행일 이후에 규정 제59조에 따라 지정되는 법인부터 적용한다.")}</div></body>`));
  const t = renderAddenda(x, "별표10", T); assert.match(t, /이 별표의 적용 시기/); assert.match(t, /별표 10 제1호1\)의 개정규정은 2027년 1월 1일/); assert.doesNotMatch(t, /별표 6/);
  const six = renderAddenda(x, "별표6", T); assert.ok(six.indexOf("2026년 8월 3일부터") > 0 && six.indexOf("2026년 8월 3일부터") < six.indexOf("별표 6 제3호의2")); assert.doesNotMatch(six, /별표 10/);
  for (const k of ["별표10", "별표3", "47"]) assert.match(renderAddenda(x, k, T), /번호로 밝히지 않아[\s\S]*제2486호/, k);
  assert.doesNotMatch(renderAddenda(x, "47", T), /이 별표/);
});
ok("개정 전체에 걸리는 조항", () => { assert.equal(wholeRevision("제2조(적용례) 개정규정은 이 세칙 시행일 이후에 규정 제47조에 따라"), true); assert.equal(wholeRevision("제2조(적용례) 제48조의 개정규정은 이 세칙"), false); });
ok("구조가 바뀌면 null", () => assert.equal(parseRule("<p>제1조(목적) 본문</p>"), null));
ok("부칙 날짜 표기가 흔들려도 빠뜨리지 않는다(실제 포털 표기)", () => {
  for (const [t, d] of [["부칙 <제2432호, 2026-04-20>", "2026-04-20"], ["부칙 <제2273호, 2024 .11. 29.>", "2024-11-29"], ["부칙 <제2342호, 2025. 7. 9.>", "2025-07-09"], ["부칙 <제2432호>", null]]) assert.equal(titleDate(t), d, t);
  const add = (title, name, body) => parseRule(html.replace("</div></body>", `<p class="buchik_title"><a name="9">${title}</a></p>${buc(name, body)}<p class="buchik_title">별표 및 서식</p></div></body>`));
  for (const title of ["부칙 &lt;제2432호, 2026-04-20&gt;", "부칙 &lt;제2432호, 날짜 표기 깨짐&gt;"]) {
    const x = add(title, "제3조(적용례)", "제47조의 개정규정은 이 규정 시행일 이후부터 적용한다.");
    assert.match(recentAddenda(x, T), /제2432호/, title); assert.match(renderAddenda(x, "47", T), /제2432호[\s\S]*제47조의 개정규정은/, title);
    assert.doesNotMatch(recentAddenda(x, T), /별표 및 서식/);
  }
  const old = { addenda: [{ title: "부칙 <제1호, 2010. 1. 1.>", date: "2010-01-01", clauses: ["가"] }, { title: "별표 및 서식", date: null, clauses: ["나"] }] };
  assert.equal(recentAddenda(old, T), "부칙 <제1호, 2010. 1. 1.>\n가");
});
ok("연혁과 부칙의 시행일이 다르면 부칙을 따르게 한다", () => {
  const r = (title, c) => ({ addenda: [{ title: "부칙 <제1호, 2020. 1. 1.>", clauses: ["이 규정은 2020년 1월 1일부터 시행한다."] }, { title, clauses: [c] }, { title: "별표 및 서식", clauses: [""] }] });
  const cur = { effective: "2025-09-22" }, x = r("부칙 <제2355호, 2025. 09. 22.>", "이 규정은 2025년 11월 3일부터 시행한다.");
  assert.match(effectiveGap(x, cur, T), /시행일은 2025-11-03로/); assert.doesNotMatch(effectiveGap(x, cur, T), /시행 전/); assert.match(effectiveGap(x, cur, "2025-10-01"), /아직 시행 전/);
  assert.equal(effectiveGap(x, { effective: "2025-11-03" }, T), ""); assert.equal(effectiveGap(r("부칙 <제2432호, 2026-04-20>", "세칙으로 정하는 날부터 시행한다."), cur, T), ""); assert.equal(effectiveGap(x, null, T), "");
});
ok("부칙이 시행일을 세칙에 맡기면 본문 머리의 시행일로 대조한다(신종증권 본규정)", () => {
  const r = { addenda: [{ title: "부칙 <제2363호, 2025-10-13>", clauses: ["이 규정은 세칙으로 정하는 날부터 시행한다."] }] }, cur = { effective: "2025-10-13" };
  const h = (d) => headerEffective(`<p class="jang" style="color:#000">[일부개정 2025. 10. 13 규정 제2363호 &lt;시행일 : ${d}&gt;]</p><p class="jang">제1장</p>`);
  assert.equal(h("2025. 11. 24"), "2025-11-24"); assert.equal(h("2025. 1. 3."), "2025-01-03"); assert.equal(headerEffective('<p class="jang">제1장 총칙</p><p class="jang">&lt;시행일 : 2020. 1. 1&gt;</p>'), null);
  const g = effectiveGap(r, cur, T, h("2025. 11. 24")); assert.match(g, /시행일은 2025-11-24로/); assert.match(g, /본문 머리/); assert.match(g, /시행세칙의 article_no='부칙'도/); assert.doesNotMatch(effectiveGap({ addenda: [{ title: "부칙 <제1호, 2025. 10. 13.>", clauses: ["이 규정은 2025년 11월 24일부터 시행한다."] }] }, cur, T), /article_no/); assert.doesNotMatch(g, /시행 전/);
  assert.match(effectiveGap(r, cur, "2025-11-01", h("2025. 11. 24")), /아직 시행 전/);
  assert.equal(effectiveGap(r, cur, T, h("2025. 10. 13")), ""); assert.equal(effectiveGap(r, cur, T, null), "");
  const dated = { addenda: [{ title: "부칙 <제1호, 2025. 10. 13.>", clauses: ["이 규정은 2025년 10월 13일부터 시행한다."] }] }; assert.equal(effectiveGap(dated, cur, T, h("2025. 11. 24")), "", "부칙에 날짜가 있으면 부칙이 기준");
});
ok("마지막 부칙이 다른 규정의 개정에 딸린 것이어도 앞 개정의 날짜로 알리지 않는다(코스닥 소속부 운영기준)", () => {
  const r = (title, c) => ({ addenda: [{ title: "부칙 <제281호, 2012. 4. 20.>", clauses: ["이 기준은 2012년 4월 23일부터 시행한다."] }, { title, clauses: [c] }] });
  const x = r("부칙(코스닥시장 상장심사지침) <제751호, 2021. 10. 29.>", "제1조(시행일) 이 지침은 2021년 11월 1일부터 시행한다.");
  assert.equal(effectiveGap(x, { effective: "2021-11-01" }, T, "2021-11-01"), ""); assert.match(effectiveGap(x, { effective: "2021-10-29" }, T), /2021-11-01로/);
  const y = r("부칙(심의·자문위원회설치및운영규정) <제2247호, 2024. 9. 10.>", "제1조(시행일) 이 규정은 규정 제2246호 조직관리규정(2024. 9. 10. 개정)의 시행일부터 시행한다.");
  assert.equal(effectiveGap(y, { effective: "2024-09-10" }, T, "2024-09-10"), "");
});
ok("그림은 표시를 남긴다", () => assert.match(toText(`가 <img src="a.gif"> 나${icon}`), /^가 \[그림 — 포털 원문에서 확인\] 나$/));
console.log(`\n${n}개 통과`);
