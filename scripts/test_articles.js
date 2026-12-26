// 조문 자르기·관련 부칙 시험(네트워크 없음). 포털 응답과 같은 모양의 HTML을 쓴다.
import assert from "node:assert/strict";
import { articleKey, parseRule, findArticle, relatedAddenda, renderAddenda, recentAddenda, toText, unnumbered } from "../lib/articles.js";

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
ok("구조가 바뀌면 null", () => assert.equal(parseRule("<p>제1조(목적) 본문</p>"), null));
ok("그림은 표시를 남긴다", () => assert.match(toText(`가 <img src="a.gif"> 나${icon}`), /^가 \[그림 — 포털 원문에서 확인\] 나$/));
console.log(`\n${n}개 통과`);
