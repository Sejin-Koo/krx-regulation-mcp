// 시행 전 개정안 시험 — 예고안 글 읽기, 확정 조문 비교, 첨부 고르기, 조회 흐름(네트워크 없음)
import assert from "node:assert/strict";
import { parseRule } from "../lib/articles.js";
import { annexChange, annexLines, placeOcrPages, diffText, draftBlocks, draftKeys, markWords, parseAttachments, parseDraft, pickDraftFile, renderProposals, appliedState } from "../lib/pending.js";
import { parseAnnexList, renderAnnex } from "../lib/annex.js";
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
ok("조사가 '은·는'인 문장도 나눈다(제99조의3을 고치는 문장이 제74조에 섞인 예고)", () => {
  const d = parseDraft(`세칙 일부를 다음과 같이 개정한다.\n제74조제1항 중 “가”를 “나"로\n한다.\n제99조의3제2항 단서 및 제4항은 다음과 같이 한다.\n② 거래소는 제1항에 따라 지정한다. 제74조제1항은 제2항을 준용한다.\n제5조는 이 경우에 적용한다.\n제99조의3제5항 중 “가”를 “나”로 한다.\n별표 4는 별지와 같이 한다.\n부 칙\n이 세칙은 2026년 12월 28일부터 시행한다.`);
  assert.deepEqual(d.blocks.map((b) => b.text.split("\n")[0].slice(0, 9)), ["제74조제1항 중", "제99조의3제2항", "제99조의3제5항", "별표 4는 별지와"]);
  assert.equal(draftBlocks(d, "99-3").length, 2); assert.equal(draftBlocks(d, "74").length, 1);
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

// 이미 시행된 예고안(KRX금시장 운영규정 시행세칙 2026-11-11 예고의 문장과 포털 제30차·제31차 조문)
ok("예고안이 현행 조문에 들어갔는지 문구로 가린다", () => {
  const d = { effective: ["2026-12-14"], blocks: [
    { head: "제44조의2제1항", text: "제44조의2제1항 중 “제78조의2제3항에서”를 “제78조의2제4항에서”로 하고, 같은 조 제2항 중 “제78조의2제7항”을 “제78조의2제8항”으로 한다." },
    { head: "제44조의3", text: "제44조의3 중 “제78조의2제6항에서”를 “제78조의2제7항에서”로 한다.\n[별표 2] 제2호 표 중 ‘Istanbul Gold Refinery’ 란 다음에 신설한다." }] };
  const rule = (a, b, c) => ({ articles: [{ key: "44-2", text: `제44조의2(신청시간) ① 규정 제78조의2 제${a}항에서 "세칙이 정하는 시간"은 ② 규정 제78조의2 제${b}항에 따른 신청시한은` }, { key: "44-3", text: `제44조의3(가격범위) 규정 제78조의2 제${c}항에서 "세칙이 정하는 가격"이란` }] });
  const cur = { effective: "2026-12-14" };
  assert.equal(appliedState(d, rule(4, 8, 7), cur), "applied");
  assert.equal(appliedState(d, rule(3, 7, 6), cur), "maybe"); // 같은 날 시행됐지만 이 안이 없는 제30차
  assert.equal(appliedState(d, rule(4, 8, 7), { effective: "2026-04-18" }), ""); // 시행일이 다르면 판단하지 않는다
  assert.equal(appliedState({ effective: ["2026-12-14"], blocks: [{ head: "제5조", text: "제5조를 삭제한다." }] }, rule(4, 8, 7), cur), "maybe");
  assert.equal(appliedState(null, rule(4, 8, 7), cur), "");
});

// 조회 흐름: 의결된 시행 전 판(61차)과 그 뒤에 올라온 예고 하나
const HIST = [["900", 61, "2027. 01. 01."], ["800", 60, "2026. 09. 23."]];
const art = (k, t) => `<a name="bon${k}"><strong>제${k}조(제목)</strong></a><p>${t}</p>`;
const page = (id, body, buc, date) => HIST.map(([b, c, dt]) => `<div style="${b === id ? "background-color:#efefef;" : ""}" onclick=" goRegulationView('${b}','N', '제${c}차')"><div>코스닥시장 공시규정</div><div>제${c}차 일부개정 ${dt} 규정  제25${c}호</div></div>`).join("") +
  `<p>제${HIST.find((h) => h[0] === id)[1]}차 일부개정 (${date})</p><div class="innerbody">${body}${buc}</div>`;
const BUC0 = `<p class="buchik_title">부칙 &lt;제10호, 2026. 9. 22.&gt;</p><a name="buc1"><strong>제1조(시행일)</strong></a><p>바로 시행한다.</p>`;
const CUR = page("800", art(6, "1. 90일") + art(7, "그대로"), BUC0, "2026-09-22");
const NEXT = page("900", art(6, "1. 120일") + art(7, "그대로") + art(8, "새 조문"), `<p class="buchik_title">부칙 &lt;제11호, 2026. 12. 16.&gt;</p><a name="buc1"><strong>제1조(시행일)</strong></a><p>이 규정은 2027년 1월 1일부터 시행한다.</p><a name="buc2"><strong>제2조(경과조치)</strong></a><p>제6조의 일수는 다시 센다.</p><a name="buc3"><strong>제3조(다른 것)</strong></a><p>제7조는 그대로 둔다.</p><a name="buc4"><strong>제4조(매매거래정지에 관한 경과조치)</strong></a><p>시행 전에 확인된 사유에는 종전의 규정을 적용한다.</p>` + BUC0, "2026-12-16");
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
  if (url.endsWith("pdsView.do")) return res((opt.noDue ? VIEW.replace(/제출기한 : [\d. ]+/, "") : VIEW).replace("SRV", opt.server || "a.pdf"));
  throw new Error(url);
};
const go = async (o, target, today = "2026-12-26") => {
  opt = o; calls = [];
  const r = await fetchCurrentRule({ name: "코스닥시장 공시규정", market: "코스닥시장", bookid: "800" }, today, "gate");
  return { r, t: renderProposals(r, parseRule(r.html), target, "코스닥시장 공시규정"), head: renderRevisionBlock(r) };
};
let x = await go({ server: "a.pdf" }, { key: "6" });
ok("의결된 개정: 달라지는 내용·시행일·이 조문의 경과조치만", () => {
  assert.match(x.t, /\[의결됨 · 시행 전\] 제61차.*개정일 2026-12-16 — 시행일 2027-01-01/);
  assert.match(x.t, /현행: 1\. 【90】일\n\s+개정: 1\. 【120】일/);
  assert.match(x.t, /제6조의 일수는 다시 센다/); assert.doesNotMatch(x.t, /제7조는 그대로 둔다/); assert.match(x.t, /고치는 조문 전체: 제6조, 제8조/);
  assert.match(x.t, /① 지금 적용되는 현행 기준의 답/);
});
ok("조 번호 없는 새 부칙은 싣고, 뺀 부칙은 제목을 남기며 '관계없다'고 하지 않는다", () => {
  assert.match(x.t, /제4조\(매매거래정지에 관한 경과조치\)\s*시행 전에 확인된 사유에는 종전의 규정을 적용한다/);
  assert.match(x.t, /다른 조문 번호만 적힌 부칙 1개 조는 제목만: 제3조\(다른 것\)/); assert.doesNotMatch(x.t, /관계없는/);
});
ok("의결 뒤에 올라온 예고만 안을 읽고, 시행일·고치는 문장을 준다", () => {
  assert.deepEqual(x.r.drafts.map((v) => v.id), ["5"]);
  assert.match(x.t, /\[예고 · 확정 전\(의견수렴 중\)\] 2026-12-22/); assert.match(x.t, /안에 적힌 시행일: 2027-01-27/); assert.match(x.t, /수사기관\n에 대한/);
});
x = await go({ server: "a.pdf" }, {});
ok("전문·부칙 조회: 바뀌는 조문이 있으면 '바뀌지 않는다'고 하지 않는다(2026-12-26 답변 시험)", () => { assert.match(x.t, /이 규정에 바뀌는 조문이 있습니다/); assert.doesNotMatch(x.t, /자체는 바뀌지 않는다/); });
ok("의결일보다 먼저 올라온 예고는 확정된 것으로 표시", () => { assert.match(x.head, /2026-11-30 .*먼저 올라온 예고.*이미 확정된 것으로/); assert.doesNotMatch(x.head, /2026-12-22 .*먼저 올라온/); });
x = await go({ server: "a.pdf" }, { key: "7" }, "2026-12-30");
ok("의견수렴 기한이 지난 예고: 이 조문과 무관하면 확인 지시를 붙이지 않는다", () => { assert.match(x.t, /의견수렴 기한 지남 — 이미 의결됐을 수 있음/); assert.doesNotMatch(x.t, /일부개정규정"으로 개정문/); });
x = await go({ server: "a.pdf" }, {}, "2026-12-30");
ok("의견수렴 기한이 지난 예고: 확정 여부를 웹에서 찾게 한다", () => assert.match(x.t, /"코스닥시장 공시규정 일부개정규정"으로 개정문/));
x = await go({ server: "a.pdf", noDue: true }, { key: "6" }); const late = await go({ server: "a.pdf", noDue: true }, { key: "6" }, "2026-12-30");
ok("의견 제출기한을 못 읽으면 '의견수렴 중'으로 단정하지 않는다", () => { assert.match(x.t, /확정 전\(의견 제출기한 미확인\)/); assert.match(late.t, /기한 미확인\(올라온 지 7일 넘음\) — 이미 의결됐을 수 있음/); });
x = await go({ server: "a.pdf" }, { key: "7" });
ok("바뀌지 않는 조문은 그렇다고 말한다", () => { assert.match(x.t, /제7조의 본문은 이 개정으로 바뀌지 않습니다/); assert.match(x.t, /\[제7조\] 고치는 문장은 이 안에 없습니다/); assert.ok(!calls.some((c) => c.includes("Download"))); });
x = await go({ server: "a.pdf" }, { key: "8" });
ok("새로 생기는 조문", () => assert.match(x.t, /제8조는 이 개정으로 새로 생깁니다:\n제8조\(제목\)/));
x = await go({ server: "b.pdf", convertFail: true, pendingFail: true }, { key: "6" });
ok("읽지 못하면 '미확인'으로 알리고 '바뀌지 않음'이라고 하지 않는다", () => { assert.equal((x.t.match(/미확인/g) || []).length, 3); assert.match(x.t, /고장/); assert.doesNotMatch(x.t, /바뀌지 않/); });
// ── 별표: 원본 파일끼리 비교 ──
const AX = (rev, sv) => parseAnnexList(`<p class="byulText"><span onclick="downFile('시행세칙'+'_'+'99차'+'_'+'관리종목 지정.hwp','${sv}','ATTACH');">[별표 10] 관리종목 지정 시기 <개정 ${rev}></span></p>`);
const sheet = (days, extra = "") => `[문서 정보 — 파일 정보]\n제목: x\n\n관리종목 지정 시기 / 1. 보통주식 / \\| 지정 사유 \\| 해제 시기 \\| / \\| --- \\| --- \\| / \\| 1) 시가총액 미달 / (규정 제53조) \\| ${days}일 이상 계속된 날 \\| / \\| 2) 매출액 미달 \\| 다음 날 \\|${extra}`;
ok("별표 목록에서 원본 파일 주소를 뽑는다", () => {
  const [a] = AX("2026.3.16", "111.hwp");
  assert.deepEqual(a.file, { name: "시행세칙_99차_관리종목 지정.hwp", server: "111.hwp", folder: "ATTACH" });
});
ok("별표 표의 칸을 줄로 풀어 달라진 칸만 준다", () => {
  const h = diffText(annexLines(sheet(10)), annexLines(sheet(45, " / \\| 3) 주가 미달 \\| 45일 \\|")));
  assert.deepEqual(h.map((v) => v.type), ["change", "add"]);
  assert.match(h[0].before, /【10】일/); assert.match(h[0].after, /【45】일/); assert.match(h[1].after, /3\) 주가 미달/);
});
ok("같은 별표는 후보가 아니고, 파일이 바뀌면 후보", () => {
  assert.equal(annexChange(AX("2026.3.16", "1"), AX("2026.3.16", "1"), "별표10"), null);
  assert.ok(annexChange(AX("2026.3.16", "1"), AX("2026.3.16", "2"), "별표10"));
});
const shown = (annexText) => renderProposals({ today: "2026-12-26", annexes: AX("2026.3.16", "1"), drafts: [], notices: [], pending: [], decided: [{ rev: { cha: 61, effective: "2027-01-01", no: "" }, rule: parseRule(NEXT), header: null, annexes: AX("2026.3.16, 2027.1.1", "2"), annexText }] }, parseRule(CUR), { annex: "별표10" }, "코스닥시장 상장규정 시행세칙");
ok("의결된 별표 개정: 달라지는 칸을 보여 준다", () => { const t = shown({ 별표10: { before: sheet(10), after: sheet(45) } }); assert.match(t, /\[별표10\] 바뀝니다/); assert.match(t, /【10】일[\s\S]*【45】일/); assert.doesNotMatch(t, /미확인/); });
ok("별표 원본을 못 읽으면 '내용 미확인'", () => assert.match(shown({ 별표10: { error: "시간 초과" } }), /별표 원본을 읽지 못했습니다\(시간 초과\)[\s\S]*내용 미확인/));
const [ax1] = AX("2026.7.1", "1");
const orig = await renderAnnex(null, "규정", ax1, async () => sheet(45), true);
ok("현행 별표 본문은 원본에서", () => { assert.match(orig, /현행 별표 원본 파일/); assert.match(orig, /\n\| 1\) 시가총액 미달 \/ \(규정 제53조\) \| 45일 이상 계속된 날 \|\n/); assert.doesNotMatch(orig, /문서 정보|⚠/); });
const withBu = await renderAnnex(null, "규정", ax1, async () => sheet(45), true, "── 이 별표의 적용 시기 ──\n시행일");
ok("별표의 부칙은 본문 앞에 붙는다", () => assert.ok(withBu.indexOf("이 별표의 적용 시기") > 0 && withBu.indexOf("이 별표의 적용 시기") < withBu.indexOf("시가총액 미달")));
const fetch0 = globalThis.fetch; globalThis.fetch = async () => { throw new Error("닫힘"); };
const fall = await renderAnnex(null, "규정", ax1, async () => { throw new Error("고장"); }, true); globalThis.fetch = fetch0;
ok("원본을 못 읽으면 사본으로 대신하고 알린다", () => { assert.match(fall, /원본을 읽지 못해\(고장\)/); assert.match(fall, /PDF Vector DB/); });
const long = await renderAnnex(null, "규정", ax1, async () => "가".repeat(25000));
ok("조문 뒤 별표가 길면 전부 보는 방법을 알린다", () => assert.match(long, /25000자 중 20000자까지[\s\S]*article_no="별표10"/));
const MIX = `[쪽 3 — 글자 인식(구글), 신뢰도 93]\n<별지>\n[별표 9의2] 이론가격\nF = 100 - 금리\n\n[쪽 4 — 글자 인식(구글), 신뢰도 98]\n인식본 대비표\n\n[문서 정보 — 파일 정보(본문 아님)]\n제목: x\n\n[쪽 1]\n세칙 일부를 다음과 같이 개정한다.\n별표 9의2를 별지와 같이 한다.\n\n[쪽 2]\n부 칙\n제1조(시행일) 이 세칙은 2027년 1월 4일부터 시행한다.\n\n[쪽 3]\n[이 쪽에 그림·차트가 있어 보인다 — x]\n[글자 코드가 깨진 쪽 — x]\n\n[쪽 4]\n신·구조문 대비표\n제대로 나온 글은 그대로 두어야 한다 길게`;
ok("'<별 지>'처럼 띄어 쓴 별지 제목도 찾고, 글로 읽은 별지에는 글자 인식 경고를 붙이지 않는다", () => {
  const x = parseDraft("[쪽 1]\n일부를 다음과 같이 개정한다.\n별표 9의2를 별지와 같이 한다.\n\n부 칙\n제1조(시행일) 이 세칙은 2027년 1월 4일부터 시행한다.\n\n[쪽 2]\n<별 지>\n[별표 9의2] 이론가격\n[수식: F = 1 − a/b]\n\n[쪽 3]\n신구조문대비표\n현 행");
  assert.equal(x.sheets["0"].text, "[별표 9의2] 이론가격\n[수식: F = 1 − a/b]"); assert.equal(x.sheets["0"].ocr, false);
  assert.equal(x.addenda.join("").includes("이론가격"), false);
});
ok("글자 인식한 쪽을 제자리에 넣어 별지를 찾고, 부칙에 섞지 않는다", () => {
  const m = parseDraft(MIX);
  assert.deepEqual(m.blocks.length, 1); assert.deepEqual(m.effective, ["2027-01-04"]);
  assert.equal(m.sheets[0].ocr, true); assert.match(m.sheets[0].text, /^\[별표 9의2\] 이론가격\nF = 100 - 금리$/);
  assert.equal(m.addenda.length, 1); assert.doesNotMatch(m.addenda.join(), /별표|깨진|\u0001/);
  assert.doesNotMatch(placeOcrPages(MIX), /인식본 대비표/);
});
ok("인식한 글이 없으면 그대로", () => assert.equal(placeOcrPages("[쪽 1]\n가"), "[쪽 1]\n가"));
console.log(`${n}개 통과`);
