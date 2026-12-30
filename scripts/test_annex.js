// 별표 이어 읽기·번호 없는 별표·제정판 연혁 시험(네트워크 없음). 연혁·별표 줄은 2026-12-30 포털 응답의 모양 그대로다.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "../lib/server.js";
import { annexKey } from "../lib/annex.js";
import { mentionsAnnex } from "../lib/articles.js";
import { noticeRelation } from "../lib/revisions.js";
import { findRuleEntry, RULE_LOOKUP } from "../lib/rule_krx_client.js";

const hist = (id, cha, line) => `<div style="border:1px dotted #CCC;padding:3px;cursor:pointer;background-color:#efefef;" onclick=" goRegulationView('${id}','N', '${cha}')">\r\n\t<div style="color:black;"><b style="font-size:14px;">이름</b></div>\r\n<div style="color:rgba(139, 184, 243, 1);font-size:13px;">${line}</div>\r\n</div>`;
const jo = (n, t, b) => `<div class="Mjo" id="jo"><a name="bon${n}" style="x"><strong>제${n}조(${t})</strong></a>${b}</div>`;
const annex = (kind, title, file) => `<p class="byulText"><span onclick="downFile('규정'+'_'+'21차'+'_'+'${file}','${file}','ATTACH');" style="cursor:pointer;">[${kind}] ${title}</span></p>`;
const buc = (no, date, t) => `<p class="buchik_title"><a name="1">부칙 &lt;${no}, ${date}&gt;</a></p><div><a name="buc1"><strong>제1조(시행일)</strong></a>${t}</div>`;
const page = (h, head, body) => `${h}<p class="selBox" style="display:none;">${head} </p><div class="innerbody" id="innerbody">${body}</div>`;
const PAGES = {
  210204739: page(hist("210204739", "제21차", "제21차 일부개정 2026. 05. 04. 세칙  제2437호"), "제21차 일부개정 (2026-04-28)",
    jo(1, "목적", "이 세칙은 목적으로 한다.") + jo(12, "재무요건 미달시 조치", "조치기준 등은 별표에서 정하는 바에 따른다.") +
    buc("제2437호", "2026. 4. 28", "이 세칙은 2026년 5월 4일부터 시행한다. 다만, 별표의 개정규정은 2027년 7월 1일부터 시행한다.") + annex("별표", "재무요건 미달시 조치기준 등&lt;개정 2016.3.3, 2020.5.6&gt;", "one.hwp")),
  210136803: page(hist("210136803", "", " 제정 2025. 10. 23. 세칙  제2369호"), "제0차 제정 (2025-10-23)",
    jo(1, "목적", "이 세칙은 목적으로 한다.") + buc("제2369호", "2025. 10. 23.", "이 세칙은 2025년 10월 24일부터 시행한다.") + annex("별표2", "신종증권 상장심사기준&lt;신설 2025. 10. 23.&gt;", "big.hwp") + annex("별표3", "신규상장 예비심사 신청 서류", "new.hwp")),
};
const row = (i) => `| ${i} | ${"가".repeat(70)} |`;
const BIG = Array.from({ length: 1900 }, (_, i) => row(i)).join("\n"); // 60,000자 상한의 두 배 남짓
let fail = false;
globalThis.fetch = async (url, init = {}) => {
  const res = (b, status = 200) => ({ ok: status < 400, status, url, text: async () => b, json: async () => JSON.parse(b), arrayBuffer: async () => new TextEncoder().encode(b).buffer, headers: { getSetCookie: () => ["J=x"], get: () => null } });
  if (init.method !== "POST") return res(`<meta name="_csrf" content="tok">`);
  if (url.includes("/api/convert")) return res(fail ? `{"ok":false,"error":"고장"}` : JSON.stringify({ ok: true, text: url.includes("one") || decodeURIComponent(url).includes("one") ? "재무요건 조치기준 본문입니다. 충분히 긴 글입니다." : BIG }));
  const p = new URLSearchParams(init.body);
  if (url.endsWith("getData.do")) return res(`{"data":{"_csrf":"n"}}`);
  if (url.endsWith("Download.do")) return res("%PDF-1.7 " + "x".repeat(600));
  if (url.endsWith("regulationViewPop.do")) return res(PAGES[p.get("bookid")]);
  if (url.endsWith("pdsListData.do")) return res(JSON.stringify({ result: [{ BBSID: 1, TITLE: "코스닥시장 상장규정 개정 예고", MAINDT: "2026. 9. 1." }] }));
  return res("err", 500);
};
const [a, b] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: "t", version: "1" });
await Promise.all([buildServer({ gateKey: "gate" }).connect(a), client.connect(b)]);
const call = async (args) => (await client.callTool({ name: "get_krx_rule_fulltext", arguments: args })).content[0].text;
let n = 0; const ok = (name, f) => { f(); n++; console.log("통과", name); };

// ① 이어 읽기 — 안내한 위치로 끝까지 부르면 빠짐·겹침 없이 원문이 된다
const N = "신종증권시장 운영규정 시행세칙";
const parts = []; let start = 0, first = "", second = "";
for (let i = 0; i < 6; i++) {
  const t = await call({ rule_name: N, article_no: "별표2", ...(start ? { start: i === 1 ? String(start) : start } : {}) }); // 문자열로 와도 받는다
  if (i === 0) first = t; if (i === 1) second = t;
  const from = t.indexOf("\n| "); const next = t.match(/…\(전체 \d+자 중 (\d+)자까지/);
  parts.push(t.slice(from + 1, next ? next.index : undefined).replace(/\n+$/, "")); if (!next) break; start = Number(next[1]);
}
ok("긴 별표를 start로 끝까지 이어 읽는다", () => { assert.equal(parts.length, 3); assert.equal(parts.join("\n"), BIG); });
ok("첫 응답은 끝까지 읽기 전 '없음'으로 쓰지 말라고 알린다", () => { assert.match(first, /start=\d+으로 이어 읽으세요/); assert.match(first, /'별표에 없음'으로 쓰지 마세요/); });
ok("이어 읽기에는 현행 판만 밝히고 예고·부칙은 되풀이하지 않는다", () => { assert.match(second, /현행: 제정/); assert.match(second, /자부터입니다/); assert.doesNotMatch(second, /개정 예고|이 별표의 적용 시기/); });
const over = await call({ rule_name: N, article_no: "별표2", start: 9999999 });
ok("끝을 넘은 위치는 전체 글자 수를 알린다", () => assert.match(over, new RegExp(`전체 ${BIG.length}자`)));

// ② 제정 뒤 개정이 없는 규정
ok("제정판만 있는 연혁을 현행으로 읽는다", () => { assert.match(first, /현행: 제정\(세칙 제2369호\), 개정일 2025-10-23, 시행일 2025-10-23/); assert.match(first, /시행일은 2025-10-24로 답하세요/); assert.doesNotMatch(first, /최신 판 여부 미확인|제0차/); });

// ③ 번호 없는 별표
const M = "회원관리규정 시행세칙";
const bare = await call({ rule_name: M, article_no: "별표" }), byArt = await call({ rule_name: M, article_no: "제12조" }), all = await call({ rule_name: M });
ok("번호 없는 별표를 조회하고, 그 별표의 부칙을 붙인다", () => { assert.match(bare, /재무요건 조치기준 본문/); assert.match(bare, /별표의 개정규정은 2027년 7월 1일/); });
ok("조문이 '별표에서 정하는'이라고만 해도 별표를 붙인다", () => assert.match(byArt, /이 조문이 인용하는 별표[\s\S]*재무요건 조치기준 본문/));
ok("별표 목록에 나온다", () => { assert.match(all, /- \[별표\] 재무요건/); assert.match(all, /article_no에 "별표"을/); });
ok("번호 있는 별표와 섞이지 않는다", () => {
  assert.equal(annexKey("별표"), "별표"); assert.equal(annexKey("[별표]"), "별표"); assert.equal(annexKey("별표 2의2"), "별표2의2"); assert.equal(annexKey("별지 제1호 서식"), null);
  assert.equal(mentionsAnnex("별표 3의 개정규정은", "별표"), false); assert.equal(mentionsAnnex("별표 제3호의 개정규정은", "별표"), false); assert.equal(mentionsAnnex("별표의 개정규정은", "별표"), true); assert.equal(mentionsAnnex("별표의 개정규정은", "별표3"), false);
});
fail = true;
const broken = await call({ rule_name: "신종증권시장 운영규정 시행세칙", article_no: "별표3", start: 100 });
ok("원본을 못 읽으면 저장본을 이어 붙이지 않고 미확인으로 알린다", () => { assert.match(broken, /이어 읽지 못했습니다/); assert.match(broken, /100자 이후 미확인/); assert.doesNotMatch(broken, /PDF Vector DB/); });

// ④ 새로 등록한 시행세칙과 예고 짝짓기
ok("등록 이름", () => {
  for (const r of [N, M, "배출권 거래시장 운영규정 시행세칙", "KRX금시장 운영규정 시행세칙", "KRX석유시장 운영규정 시행세칙", "장외파생상품 청산업무규정 시행세칙", "거래정보저장업무규정 시행세칙", "분쟁조정규정시행세칙"]) { const e = findRuleEntry(r); assert.ok(e.bookid, r); assert.equal(e.asked, undefined, r); }
  assert.equal(findRuleEntry("회원관리규정").bookid, "210073008");
  // 본규정(2.9.0) — 시행세칙이 아니라 제 이름으로 열린다
  for (const [r, id] of [["신종증권시장 운영규정", "210124215"], ["배출권 거래시장 운영규정", "210132254"], ["KRX금시장 운영규정", "330022486"], ["KRX석유시장 운영규정", "204847392"], ["장외파생상품 청산업무규정", "210124485"], ["거래정보저장업무규정", "204847960"], ["분쟁조정규정", "210015705"]]) { const e = findRuleEntry(r); assert.equal(e.bookid, id, r); assert.equal(e.asked, undefined, r); }
  assert.equal(Object.keys(RULE_LOOKUP).length, 81, "포털 현행 81건");
  const opens = (q) => { const e = findRuleEntry(q); return e && (e.multiple ? e.multiple.length : [e.name, !!e.asked].join("|")); };
  assert.equal(opens("KRX금시장 시장감시 및 분쟁조정 규정"), "KRX금시장 시장감시 및 분쟁조정 규정|false"); assert.equal(opens("금시장 시장감시 및 분쟁조정 규정"), "KRX금시장 시장감시 및 분쟁조정 규정|true");
  assert.equal(opens("배출권 거래시장 시장감시 및 분쟁조정 규정 시행세칙"), "배출권 거래시장 시장감시 및 분쟁조정 규정 시행세칙|false"); assert.equal(opens("시장감시 및 분쟁조정 규정"), 4);
  assert.equal(opens("증권ㆍ파생상품시장 증거금 관리지침"), "증권·파생상품시장 증거금 관리지침|false"); assert.equal(opens("공정공시 운영기준"), 2);
  assert.equal(opens("한국거래소 정관"), "한국거래소 정관|false"); assert.equal(opens("퓨처링크 정관"), null); assert.equal(opens("파생상품시장 업무규정"), "파생상품시장 업무규정|false");
});
ok("다른 규정의 예고를 짝으로 세지 않는다", () => {
  assert.equal(noticeRelation("KRX금시장 시장감시 및 분쟁조정 규정 개정 예고", "분쟁조정규정 시행세칙", ""), null);
  assert.equal(noticeRelation("시장감시규정 및 분쟁조정규정 시행세칙 개정 예고", "분쟁조정규정 시행세칙", ""), "exact");
  assert.equal(noticeRelation("KRX금시장 운영규정 시행세칙 개정 예고", "KRX금시장 운영규정 시행세칙", ""), "exact"); assert.equal(noticeRelation("KRX금시장 참가계약서 개정 예고", "KRX금시장 운영규정 시행세칙", ""), null);
});
console.log(`\n${n}개 통과`);
await client.close();
