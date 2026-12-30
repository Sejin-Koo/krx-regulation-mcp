// 포털 목록 대조 시험(네트워크 없음). 줄 모양은 2026-12-30 포털 응답 그대로다.
import assert from "node:assert/strict";
import { isListRequest, listPortalRules, compareRules, renderRuleList } from "../lib/coverage.js";
import { RULE_LOOKUP, findRuleEntry } from "../lib/rule_krx_client.js";

const row = (id, TITLE, STATECD = "5000", STARTDT = "2025. 1. 10.") => ({ BOOKID: id, TITLE, STATECD, STARTDT, REVCHA: 1 });
const base = Object.entries(RULE_LOOKUP).map(([n, e]) => row(Number(e.bookid), n === "분쟁조정규정 시행세칙" ? "분쟁조정규정시행세칙" : e.title || n)).concat(Array.from({ length: 14 }, (_, i) => row(100 + i, `폐지된 규정 ${i}`, "6000")));
const portal = (rows, cut = 0) => { const calls = []; const post = async (path, p) => { calls.push(p.start); return JSON.stringify({ total: String(rows.length + cut), result: rows.slice(+p.start, +p.start + 20) }); }; return { post, calls }; };
let n = 0; const ok = async (name, f) => { await f(); n++; console.log("통과", name); };
const NONE = /새 규정: 없음[\s\S]*이름이 바뀐 등록 규정: 없음/; // agent-relay-monitor probes.js가 보는 문구

await ok("20건씩 끝까지 받고 달라진 것이 없으면 '없음'", async () => {
  const p = portal(base), l = await listPortalRules(p.post);
  assert.equal(l.current.length, 81); assert.deepEqual(p.calls, ["0", "20", "40", "60", "80"]);
  const t = renderRuleList(l, RULE_LOOKUP, "2026-12-30"); assert.match(t, NONE); assert.match(t, /\| 정관 \| 제1차 \| 2025-01-10 \|/); assert.doesNotMatch(t, /폐지된 규정/);
});
await ok("새 제정·폐지·이름 변경을 앞머리에 이름과 번호로 알린다", async () => {
  const rows = base.filter((x) => x.TITLE !== "소송지원 운영지침").map((x) => (x.TITLE === "KSM 운영지침" ? { ...x, STATECD: "6000" } : x)).concat(row(999, "토큰증권시장 업무규정", "5000", "2027. 2. 1."));
  const l = await listPortalRules(portal(rows).post), t = renderRuleList(l, RULE_LOOKUP, "2026-12-30");
  assert.match(t.slice(0, 220), /새 규정: 1건 — 토큰증권시장 업무규정\(bookid 999, 시행 2027-02-01\)/); assert.doesNotMatch(t, NONE);
  assert.match(t, /소송지원 운영지침\(포털 목록에 없음\)/); assert.match(t, /KSM 운영지침\(포털에 폐지로 표시\)/); assert.equal(compareRules(l, RULE_LOOKUP).gone.length, 2);
});
await ok("덜 받았거나 형식이 바뀌면 '없음'이 아니라 오류", async () => {
  await assert.rejects(listPortalRules(portal(base, 5).post), /비어 있음|다 받지 못함/);
  await assert.rejects(listPortalRules(async () => "<html>"), /JSON이 아님/);
  await assert.rejects(listPortalRules(portal([]).post), /비어 있음/);
  await assert.rejects(listPortalRules(portal(base.map((x) => ({ ...x, STATECD: "1" }))).post), /현행 표시/);
});
await ok("목록 요청과 규정 이름을 가른다", () => {
  for (const s of ["규정 목록", "현행 규정 목록", "KRX 규정목록", "거래소 현행 규정 목록"]) assert.equal(isListRequest(s), true, s);
  for (const s of ["코스닥시장 상장규정", "분쟁조정규정", "상장규정 목록", ""]) assert.equal(isListRequest(s), false, s);
  assert.equal(findRuleEntry("규정 목록"), null);
});
console.log(`\n${n}개 통과`);
