// 시행 전 개정안 시험 — 예고안 글 읽기, 확정 조문 비교, 첨부 고르기, 조회 흐름(네트워크 없음)
import assert from "node:assert/strict";
import { parseRule } from "../lib/articles.js";
import { diffText, draftBlocks, draftKeys, markWords, parseAttachments, parseDraft, pickDraftFile, renderProposals } from "../lib/pending.js";
import { fetchCurrentRule } from "../lib/rule_krx_client.js";
import { renderRevisionBlock } from "../lib/revisions.js";

let n = 0; const ok = (name, f) => { f(); n++; console.log("통과", name); };

// 2026-12-22 코스닥 공시규정 예고안과 같은 모양(쪽 표시, 낱말 가운데 줄바꿈, 인용문 속 조 번호)
const DRAFT = `[문서 정보 — 파일 정보(본문 아님)]
- 작성자: KRX

[쪽 1]
코스닥시장 공시규정 일부개정규정안
2. 주요내용
□ 상법 개정에 따른 정비(안 제6조 및 제49조)

[쪽 3]
코스닥시장 공시규정 일부를 다음과 같이 개정한다.
제6조제1항제2호마목(6)(가) 중 “검찰고발 또는 검찰통보”를 “수사기관
에 대한 고발 또는 통보”로 하고, 같은 항 제3호라목 중 “사외이사”를 “독립이
사”로 한다.
제9조의2제3항을 다음과 같이 신설한다.
③ 제1항에도 불구하고 세칙에서 정하는 바에 따라
제6조제
1항에 따른 공시의무를 달리 정할 수 있다.

[쪽 4]
제58조제1항 중 “제53조제8항”을 “제53조제9항”으로 한다.
제19조제1항제2호에 라목을 다음과 같이 신설한다.
라. 규정
제55조제1항제7호의2에 따른 이의신청에 따라 개선기간을 부여하는 경우
제45조의2 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.
② 단서를 적용한다.
별표 10 제1호 표 중 5)의 해제 시기를 다음과 같이 한다.
(1) 규정 제53조제1항제5호에 따라 지정된 경우
규정 제2342호 상장규정 일부개정규정 부칙(규정 제2442호를 포함한다) 제4조제1항의 표 외의 부분 중 “2027년 6월 30일”을 “2027년 12월 31일”로 한다.
부 칙
제1조(시행일) 이 규정은 2027년 1월 27일부터 시행한다.
제2조(경과조치) 제6조제1항의 개정규정은 시행 뒤 발생한 사유부터 적용한다.
제3조(다른 조치) 제49조의 개정규정은 따로 정한다.
<별지 1>
제77조 중 “가”를 “나”로 한다.

신·구조문대비표
제99조 중 “가”를 “나”로 한다.`;
const d = parseDraft(DRAFT);
ok("고치는 곳만 뽑는다(인용·신설 내용·별지·대비표 속 조 번호는 아님)", () => assert.deepEqual(draftKeys(d), ["제6조", "제9조의2", "제58조", "제19조", "제45조의2", "별표10", "부칙"]));
ok("조문별 문장", () => {
  assert.equal(draftBlocks(d, "6").length, 1); assert.match(draftBlocks(d, "6")[0].text, /독립이\n사”로 한다\.$/);
  assert.match(draftBlocks(d, "9-2")[0].text, /③ 제1항[\s\S]*달리 정할 수 있다\.$/);
  assert.equal(draftBlocks(d, "9").length, 0); assert.equal(draftBlocks(d, "53").length, 0); assert.equal(draftBlocks(d, "55").length, 0);
});
ok("시행일과 부칙 조항", () => { assert.deepEqual(d.effective, ["2027-01-27"]); assert.equal(d.addenda.length, 3); });
ok("개정문이 없는 글(스캔 등)은 null", () => assert.equal(parseDraft("[쪽 1]\n[글자 없는 쪽 — 스캔 그림]\nㅇ"), null));

ok("글자 인식 글: 곧은 따옴표, 부칙 뒤 쪽번호·대비표 머리", () => {
  const o = parseDraft(`[쪽 3 — 글자 인식(구글), 신뢰도 98]\n공시규정 일부를 다음과 같이 개정한다.\n제7조제1항 중 "가"를 "나"로 한다.\n제9조 중 “다"를 "라”로 한다.\n부 칙\n이 규정은 2027년 1월 27일부터 시행한다. 다만, 제48조는 2027년 3월 1일부터 시행한다.\n5-\n현\n행\n제7조`);
  assert.equal(o.ocr, true); assert.deepEqual(draftKeys(o), ["제7조", "제9조"]); assert.deepEqual(o.effective, ["2027-01-27", "2027-03-01"]); assert.match(o.addenda[0], /시행한다\.$/);
});
ok("바뀐 글자 표시는 지우면 원문과 같다", () => {
  const a = "관리종목으로 지정된 후 90일 이내에 45일 이상", b = "관리종목으로 지정된 후 120일 동안 10일 이상";
  const [x, y] = markWords(a, b);
  assert.equal(x.replace(/[【】]/g, ""), a); assert.equal(y.replace(/[【】]/g, ""), b); assert.match(y, /【120/);
});
ok("개정일 표시만 다른 줄은 바뀐 것으로 보지 않는다", () => assert.deepEqual(diffText("1. 가 <개정 2020. 1. 1.>\n2. 나", "1. 가 <개정 2026. 12. 16.>\n2. 나\n3. 다").map((h) => h.type), ["add"]));

const F = (name) => ({ name, server: name });
ok("첨부 고르기", () => {
  const p = (names, r = "유가증권시장 공시규정", m = "유가증권시장") => pickDraftFile(names.map(F), r, m)?.name;
  const three = ["1. 유가증권시장 공시규정 및 같은 규정 시행세칙 일부개정안_의견수렴 공고문.pdf", "2. 유가증권시장 공시규정 일부개정규정안_예고.pdf", "3. 유가증권시장 공시규정 시행세칙 일부개정세칙안_예고.pdf"];
  assert.equal(p(three), three[1]); assert.equal(p(three, "유가증권시장 공시규정 시행세칙"), three[2]);
  assert.equal(p(["유가증권시장 공시규정 개정에 관한 예고.pdf"]), undefined);
  assert.equal(p(["파생상품시장 업무규정 시행세칙 일부개정에 관한 예고.pdf", "파생상품시장 업무규정 일부개정세칙안.pdf"], "파생상품시장 업무규정 시행세칙", "파생상품시장"), "파생상품시장 업무규정 일부개정세칙안.pdf");
  assert.deepEqual(parseAttachments(`<li onclick="downFile('안.pdf','1.pdf','BBS')">`), [{ name: "안.pdf", server: "1.pdf", folder: "BBS" }]);
});

// 조회 흐름: 의결된 시행 전 판(61차)과 그 뒤에 올라온 예고 하나
const HIST = [["900", 61, "2027. 01. 01."], ["800", 60, "2026. 09. 23."]];
const art = (k, t) => `<a name="bon${k}"><strong>제${k}조(제목)</strong></a><p>${t}</p>`;
const page = (id, body, buc, date) => HIST.map(([b, c, dt]) => `<div style="${b === id ? "background-color:#efefef;" : ""}" onclick=" goRegulationView('${b}','N', '제${c}차')"><div>코스닥시장 공시규정</div><div>제${c}차 일부개정 ${dt} 규정  제25${c}호</div></div>`).join("") +
  `<p>제${HIST.find((h) => h[0] === id)[1]}차 일부개정 (${date})</p><div class="innerbody">${body}${buc}</div>`;
const BUC0 = `<p class="buchik_title">부칙 &lt;제10호, 2026. 9. 22.&gt;</p><a name="buc1"><strong>제1조(시행일)</strong></a><p>바로 시행한다.</p>`;
const CUR = page("800", art(6, "1. 90일") + art(7, "그대로"), BUC0, "2026-09-22");
const NEXT = page("900", art(6, "1. 120일") + art(7, "그대로") + art(8, "새 조문"), `<p class="buchik_title">부칙 &lt;제11호, 2026. 12. 16.&gt;</p><a name="buc1"><strong>제1조(시행일)</strong></a><p>이 규정은 2027년 1월 1일부터 시행한다.</p><a name="buc2"><strong>제2조(경과조치)</strong></a><p>제6조의 일수는 다시 센다.</p><a name="buc3"><strong>제3조(다른 것)</strong></a><p>제7조는 그대로 둔다.</p>` + BUC0, "2026-12-16");
const VIEW = `<div>제목 내용 <p>□ 요지 ㅇ 제출기한 : 2026. 12. 29.</p> 첨부 파일</div><li class="filename" onclick="downFile('코스닥시장 공시규정 일부개정규정안.pdf','SRV','BBS')">`;
let opt = {}, calls = [];
globalThis.fetch = async (url, init = {}) => {
  const res = (body, status = 200) => ({ ok: status < 400, status, url, text: async () => body, json: async () => JSON.parse(body), arrayBuffer: async () => new TextEncoder().encode(body).buffer, headers: { getSetCookie: () => ["J=x; Path=/"] } });
  calls.push(url);
  if (init.method !== "POST") return res(`<meta name="_csrf" content="tok">`);
  if (url.includes("/api/convert")) { assert.equal(init.headers["X-Gate-Key"], "gate"); assert.doesNotMatch(url, /gate/); return opt.convertFail ? res(`{"ok":false,"error":"고장"}`) : res(JSON.stringify({ ok: true, text: DRAFT })); }
  const p = new URLSearchParams(init.body);
  if (url.endsWith("getData.do")) return res(`{"data":{"_csrf":"new"}}`);
  if (url.endsWith("Download.do")) { assert.equal(p.get("_csrf"), "new"); return res(`%PDF-1.7 ${opt.server || ""}${"x".repeat(600)}`); }
  if (url.endsWith("regulationViewPop.do")) return res(p.get("bookid") === "900" && p.get("oldyn") === "N" && !opt.pendingFail ? NEXT : CUR);
  if (url.endsWith("pdsListData.do")) return res(JSON.stringify({ result: [{ BBSID: 5, TITLE: "코스닥시장 공시규정 개정 예고", MAINDT: "2026. 12. 22." }, { BBSID: 4, TITLE: "코스닥시장 공시규정 개정 예고", MAINDT: "2026. 11. 30." }] }));
  if (url.endsWith("pdsView.do")) return res(VIEW.replace("SRV", opt.server || "a.pdf"));
  throw new Error(url);
};
const go = async (o, target) => {
  opt = o; calls = [];
  const r = await fetchCurrentRule({ name: "코스닥시장 공시규정", market: "코스닥시장", bookid: "800" }, "2026-12-26", "gate");
  return { r, t: renderProposals(r, parseRule(r.html), target, "코스닥시장 공시규정"), head: renderRevisionBlock(r) };
};
let x = await go({ server: "a.pdf" }, { key: "6" });
ok("의결된 개정: 달라지는 내용·시행일·이 조문의 경과조치만", () => {
  assert.match(x.t, /\[의결됨 · 시행 전\] 제61차.*개정일 2026-12-16 — 시행일 2027-01-01/);
  assert.match(x.t, /현행: 1\. 【90】일\n\s+개정: 1\. 【120】일/);
  assert.match(x.t, /제6조의 일수는 다시 센다/); assert.doesNotMatch(x.t, /제7조는 그대로 둔다/); assert.match(x.t, /고치는 조문 전체: 제6조, 제8조/);
  assert.match(x.t, /① 지금 적용되는 현행 기준의 답/);
});
ok("의결 뒤에 올라온 예고만 안을 읽고, 시행일·고치는 문장을 준다", () => {
  assert.deepEqual(x.r.drafts.map((v) => v.id), ["5"]);
  assert.match(x.t, /\[예고 · 확정 전\(의견수렴 중\)\] 2026-12-22/); assert.match(x.t, /안에 적힌 시행일: 2027-01-27/); assert.match(x.t, /수사기관\n에 대한/);
});
x = await go({ server: "a.pdf" }, { key: "7" });
ok("바뀌지 않는 조문은 그렇다고 말한다", () => { assert.match(x.t, /제7조의 본문은 이 개정으로 바뀌지 않습니다/); assert.match(x.t, /\[제7조\] 고치는 문장은 이 안에 없습니다/); assert.ok(!calls.some((c) => c.includes("Download"))); });
x = await go({ server: "a.pdf" }, { key: "8" });
ok("새로 생기는 조문", () => assert.match(x.t, /제8조는 이 개정으로 새로 생깁니다:\n제8조\(제목\)/));
x = await go({ server: "b.pdf", convertFail: true, pendingFail: true }, { key: "6" });
ok("읽지 못하면 '미확인'으로 알리고 '바뀌지 않음'이라고 하지 않는다", () => { assert.equal((x.t.match(/미확인/g) || []).length, 3); assert.match(x.t, /고장/); assert.doesNotMatch(x.t, /바뀌지 않/); });
console.log(`${n}개 통과`);
