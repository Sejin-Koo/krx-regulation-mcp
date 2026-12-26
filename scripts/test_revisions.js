// 최신 판 선택·예고 표시 시험(네트워크 없음). 포털 응답과 같은 모양의 HTML로 fetch를 대신한다.
import assert from "node:assert/strict";
import { fetchCurrentRule, RULE_LOOKUP, UNAVAILABLE } from "../lib/rule_krx_client.js";
import { findRuleEntry, fetchRetry } from "../lib/rule_krx_client.js";
import { effectiveText, pendingRevisions, ruleNo, noticeDue, noticeRelation, parseNoticeBody, renderRevisionBlock, todayKst } from "../lib/revisions.js";

const HIST = [
  ["900", 61, "2027. 01. 01."], ["800", 60, "2026. 09. 23."], ["700", 59, "2026. 09. 10."],
  ["600", 57, "2026. 07. 02."], ["500", 50, "2024. 01. 02."], ["400", 10, "9999. 01. 01."],
];
const page = (shownId, hist = HIST) => {
  const s = hist.find((h) => h[0] === shownId);
  return hist.map(([id, cha, d]) =>
    `<div style="border:1px dotted #CCC;padding:3px;cursor:pointer;${id === shownId ? "background-color:#efefef;" : ""}" onclick=" goRegulationView('${id}','N', '제${cha}차')">\r\n\t\r\n<div style="color:black;"><b style="font-size:14px;">코스닥시장 상장규정</b></div>\r\n<div style="color:rgba(139, 184, 243, 1);font-size:13px;">제${cha}차 일부개정 ${d} 규정  제25${cha}호</div>\r\n</div>`
  ).join("\n") + `<p>[일부개정 2026. 9. 23 규정 제2510호 &lt;시행일 : 2026. 9. 23&gt;] 제${s ? s[1] : 0}차 일부개정 (2026-09-22)</p><p>제1조(목적) 본문 ${shownId}</p>`;
};
const ROWS = [
  { BBSID: 1, TITLE: "코스닥시장 상장규정 시행세칙 개정 예고", MAINDT: "2026. 12. 21." },
  { BBSID: 2, TITLE: "코스닥시장 상장규정 및 같은 규정 시행세칙 개정 예고", MAINDT: "2026. 11. 30." },
  { BBSID: 3, TITLE: "유가증권시장 상장규정 개정 예고", MAINDT: "2026. 11. 30." },
  { BBSID: 4, TITLE: "코스닥시장 상장규정 개정 예고", MAINDT: "2026. 9. 4." },
];
const NOTICE = `<div>제목 코스닥 내용 <p>□ 개정 주요내용 ㅇ 용어 정비 □ 의견제출 관련 사항 ㅇ 제출기한 : 2026. 12. 29.(화) ㅇ 문의 : 02-0000-0000/ a@krx.co.kr</p> 첨부 파일 안.pdf</div>`;
let opened, opts;
globalThis.fetch = async (url, init = {}) => {
  const res = (body, status = 200) => ({ ok: status < 400, status, url, text: async () => body, headers: { getSetCookie: () => ["JSESSIONID=x; Path=/"] } });
  if (init.method !== "POST") return res(`<meta name="_csrf" content="tok">`);
  const p = new URLSearchParams(init.body);
  assert.equal(p.get("_csrf"), "tok");
  if (url.endsWith("regulationViewPop.do")) {
    const id = p.get("bookid"); opened.push(id);
    if (opts.noHistory) return res("<p>제1조(목적) 본문</p>");
    if (opts.stuck) return res(page("600"));
    if (p.get("oldyn") === "N" && !opts.noPending) return res(page(id)); // 화면의 '시행예정규정보기'와 같은 호출
    return res(page(id === "900" ? "800" : id)); // 그냥 시행 전 판을 열면 포털이 현행을 보여 준다
  }
  if (url.endsWith("pdsListData.do")) return opts.noList ? res("err", 500) : res(JSON.stringify({ total: 4, result: ROWS }));
  if (url.endsWith("pdsView.do")) return res(NOTICE);
  throw new Error("예상 밖 주소 " + url);
};
const run = async (bookid, today = "2026-12-26", o = {}) => {
  opened = []; opts = o;
  const r = await fetchCurrentRule({ name: "코스닥시장 상장규정", market: "코스닥시장", bookid }, today);
  return { r, text: renderRevisionBlock(r) };
};
let n = 0; const ok = (name, f) => { f(); n++; console.log("통과", name); };

let x = await run("600");
ok("옛 번호로 열어도 현행 판을 다시 연다", () => { assert.equal(x.r.bookid, "800"); assert.deepEqual(opened, ["600", "800", "900"]); assert.match(x.r.html, /본문 800/); });
ok("시행 전 개정을 알리고 9999년 항목은 뺀다", () => { assert.deepEqual(x.r.pending.map((p) => p.cha), [61]); assert.match(x.text, /제61차.*2027-01-01 시행/); assert.doesNotMatch(x.text, /9999/); });
ok("최근 1년 개정만 센다", () => assert.match(x.text, /앞 개정 2건: 제59차 2026-09-10, 제57차 2026-07-02/));
ok("개정일 뒤 예고만, 이 규정 것만", () => { assert.deepEqual(x.r.notices.map((v) => v.id + v.relation), ["1related", "2exact"]); assert.match(x.text, /용어 정비 \/ 의견 제출기한 2026\.12\.29/); assert.doesNotMatch(x.text, /krx\.co\.kr/); });
x = await run("800"); ok("현행 번호면 한 번만 연다", () => assert.deepEqual(opened, ["800", "900"]));
x = await run("900"); ok("시행 전 번호로 열려도 현행", () => { assert.equal(x.r.bookid, "800"); assert.deepEqual(opened, ["900", "900"]); });
x = await run("600", "2027-01-01"); ok("시행일이 되면 새 판으로 바뀐다(본문이 아직 옛 판이면 경고)", () => { assert.equal(x.r.current.cha, 61); assert.equal(x.r.pending.length, 0); assert.match(x.text, /⚠ 연혁상 현행은 제61차인데 받은 본문은 제60차/); });
x = await run("600", "2026-12-26", { noHistory: true }); ok("연혁을 못 읽으면 경고", () => assert.match(x.text, /최신 판 여부 미확인/));
x = await run("600", "2026-12-26", { stuck: true }); ok("옛 본문이 오면 경고", () => assert.match(x.text, /받은 본문은 제57차/));
x = await run("800", "2026-12-26", { noList: true }); ok("예고 목록 실패를 '없음'으로 쓰지 않는다", () => { assert.match(x.text, /개정 예고 미확인/); assert.doesNotMatch(x.text, /개정 예고: 없음/); });
ok("예고 제목 대조", () => {
  const f = (t, r, m) => noticeRelation(t, r, m);
  assert.equal(f("유가증권시장 공시규정 및 같은 규정 시행세칙 개정 예고", "유가증권시장 공시규정", "유가증권시장"), "exact");
  assert.equal(f("유가증권시장 공시규정 및 같은 규정 시행세칙 개정 예고", "유가증권시장 공시규정 시행세칙", "유가증권시장"), "exact");
  assert.equal(f("코스닥시장 공시규정 시행세칙 개정 예고", "코스닥시장 공시규정", "코스닥시장"), "related");
  assert.equal(f("증권시장 청산결제 업무규정 개정 예고", "유가증권시장 업무규정", "유가증권시장"), null);
  assert.equal(f("파생상품시장 업무규정  개정 예고", "파생상품시장 업무규정 시행세칙", "파생상품시장"), "related");
});
ok("의견 제출기한: 기한·시한 표기", () => { assert.equal(noticeDue("<p>ㅇ 제출시한 : 2026. 9.10 (목)</p>"), "2026.9.10"); assert.equal(noticeDue("<p>(제출기한) 2026.12.16</p>"), "2026.12.16"); assert.equal(noticeDue("<p>사업보고서 법정 제출기한이 도래하여</p>"), ""); });
ok("한국 날짜", () => assert.equal(todayKst(new Date("2026-12-31T15:00:00Z")), "2027-01-01"));
ok("시장 구분이 없는 규정·증권시장 규정의 예고 짝짓기", () => {
  assert.equal(noticeRelation("회원관리규정 개정 예고", "회원관리규정", ""), "exact"); assert.equal(noticeRelation("회원관리규정 시행세칙 개정 예고", "회원관리규정", ""), "related"); assert.equal(noticeRelation("시장감시규정 개정 예고", "회원관리규정", ""), null);
  const c = "증권시장 청산결제 업무규정 시행세칙"; assert.equal(noticeRelation("증권시장 청산결제 업무규정 시행세칙 개정 예고", c, "증권시장"), "exact"); assert.equal(noticeRelation("증권시장 청산결제 업무규정 개정 예고", c, "증권시장"), "related");
  assert.equal(noticeRelation("유가증권시장 업무규정 시행세칙 개정 예고", c, "증권시장"), null); assert.equal(findRuleEntry("회원관리규정").asked, undefined); assert.equal(findRuleEntry("증권시장 청산결제 업무규정").asked, undefined);
});
ok("포털이 잘못 적은 규정 번호는 옮기지 않게 한다", () => { assert.match(ruleNo("규정 제(현행)2283호"), /미확인/); for (const n of ["규정 제2510호", "세칙 제2521호", "세칙  제2273호", "지침 제12호", ""]) assert.equal(ruleNo(n), n); });
ok("의결됐지만 시행일 미정(9999년)인 개정: 현행보다 차수가 높을 때만 알린다", () => {
  const cur = { cha: 1, effective: "2026-04-27" }, revs = [{ cha: 2, effective: "9999-12-31", kind: "일부개정", no: "규정 제2522호" }, cur];
  assert.deepEqual(pendingRevisions(revs, "2026-12-27", cur).map((r) => r.cha), [2]); assert.deepEqual(pendingRevisions([{ cha: 10, effective: "9999-01-01" }, { cha: 60, effective: "2026-09-23" }], "2026-12-27", { cha: 60 }), []);
  assert.equal(effectiveText("9999-12-31"), "시행일 미정"); assert.equal(effectiveText("2027-01-01"), "2027-01-01 시행");
});
ok("폐지·비공개 규정은 이유와 대신 볼 곳을 알린다", () => {
  assert.match(findRuleEntry("유가증권시장 상장심사지침").unavailable, /폐지[\s\S]*별표2의2/); assert.match(findRuleEntry("코스닥시장 상장위원회 운영세칙").unavailable, /비공개/); assert.equal(findRuleEntry("코넥스시장 상장심사지침").unavailable, undefined);
  for (const k of Object.keys(UNAVAILABLE)) assert.equal(RULE_LOOKUP[k], undefined);
  assert.equal(noticeRelation("시장감시규정 시행세칙 개정 예고", "시장감시규정", ""), "related"); assert.equal(noticeRelation("KRX금시장 시장감시 및 분쟁조정 규정 개정 예고", "시장감시규정", ""), null);
});
ok("매핑표 번호 중복 없음", () => { const ids = Object.values(RULE_LOOKUP).map((v) => v.bookid); assert.equal(new Set(ids).size, ids.length); });
ok("예고 본문 형식이 바뀌면 빈 글", () => assert.equal(parseNoticeBody("<p>다른 화면</p>"), ""));
ok("실제 예고 본문의 연락처·편집기 코드·첨부 안내를 뺀다", () => {
  const b = (x) => parseNoticeBody(`<p>제목 가 작성자 나 내용 ${x} 첨부 파일 안.pdf</p>`);
  assert.equal(b("□ 주요 내용 ㅇ 용어 정비 ※ 자세한 내용은 첨부파일을 참조 □ 의견제출 관련 사항 ㅇ 제출기한 : 2026. 12. 29.(화) ㅇ 문의 : 02-1/ a@krx.co.kr"), "□ 주요 내용 ㅇ 용어 정비 / 의견 제출기한 2026.12.29");
  assert.equal(b('□ 주요 내용 o 가격 개선 □ 의견 제출 o (제출기한) 2026.12.16 o (문의/제출처) 051-1/ 이메일 f@krx.co.kr'), "□ 주요 내용 o 가격 개선 / 의견 제출기한 2026.12.16");
  assert.equal(b('ㅇ 상장규정 개정에 따른 정비 * "documentPr": { "di": "" }'), "ㅇ 상장규정 개정에 따른 정비");
});
ok("이름이 정확히 같지 않으면 물은 이름을 남긴다", () => {
  assert.equal(findRuleEntry("코스닥시장 상장규정").asked, undefined); assert.equal(findRuleEntry("코스닥시장상장규정").asked, undefined);
  const e = findRuleEntry("코넥스시장 상장심사"); assert.equal(e.name, "코넥스시장 상장심사지침"); assert.equal(e.asked, "코넥스시장 상장심사");
  // 본규정과 시행세칙이 모두 등록된 경우 각각 제 이름으로 열린다(2.6.1 등록)
  const d = findRuleEntry("파생상품시장 업무규정"), d2 = findRuleEntry("파생상품시장 업무규정 시행세칙");
  assert.equal(d.name, "파생상품시장 업무규정"); assert.equal(d.asked, undefined); assert.notEqual(d.bookid, d2.bookid);
});
{
  let c = 0; const keep = globalThis.fetch;
  globalThis.fetch = async () => ({ status: ++c < 3 ? 403 : 200, arrayBuffer: async () => new ArrayBuffer(0) });
  const a = (await fetchRetry("u", {}, [1, 1])).status; c = -9; const b = (await fetchRetry("u", {}, [1, 1])).status; globalThis.fetch = keep;
  ok("포털이 잠시 403을 주면 다시 부르고, 계속이면 그 상태를 돌려준다", () => { assert.equal(a, 200); assert.equal(b, 403); });
}
console.log(`\n${n}개 통과`);
