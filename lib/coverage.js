// 포털의 현행 규정 목록과 등록표(RULE_LOOKUP) 대조. rule_name에 '규정 목록'을 넣으면 이 결과를 돌려준다.
// 등록 규정의 개정은 연혁으로 따라가지만, 새로 제정된 규정은 등록하지 않으면 조회되지 않는다(2026-12-30 대조에서 81건 중 37건이 빠져 있었다).
// 매주 월요일 agent-relay-monitor probes.js가 불러 달라진 것이 있으면 개선 목록에 올린다.
const PAGE = 20; // 포털은 limit을 크게 줘도 20건씩만 준다(2026-12-30 확인)
const IN_FORCE = "5000"; // STATECD — 5000 현행, 6000 폐지
const key = (s) => String(s || "").replace(/[\s\u3000·ㆍ・･]+/g, "");
const day = (s) => { const m = String(s || "").match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "미확인"; };

export const isListRequest = (name) => /^(?:거래소|KRX|한국거래소)?(?:현행)?규정목록$/i.test(key(name));

// post(path, params) → 글. 사전식검색(가나다) 화면의 목록을 글자 조건 없이 부르면 전체가 온다.
export async function listPortalRules(post) {
  const rows = new Map();
  let total = 0, got = 0;
  for (let start = 0; start === 0 || start < total; start += PAGE) {
    const text = await post("/web/regulation/regulationListData.do", {
      start: String(start), limit: String(PAGE), pagesize: String(PAGE), mtype: "gana", gbnid: "", gbn2: "out",
      sgbn: "", type: "", schType: "", menuType: "", Statech: "현행", key: "gana",
    });
    let j;
    try { j = JSON.parse(text); } catch { throw new Error("규정 목록 응답이 JSON이 아님"); }
    if (!Array.isArray(j.result) || !j.result.length) throw new Error(`규정 목록 ${start}번째부터가 비어 있음`);
    total = Number(j.total) || 0;
    got += j.result.length;
    for (const x of j.result) rows.set(String(x.BOOKID), x);
    if (start > 1000) break;
  }
  // 덜 받은 목록으로 대조하면 멀쩡한 규정을 '폐지'로 알리게 된다
  if (!total || got !== total || rows.size !== total) throw new Error(`규정 목록을 다 받지 못함(${rows.size}/${total}건)`);
  const all = [...rows.values()];
  const current = all.filter((x) => String(x.STATECD) === IN_FORCE);
  if (!current.length) throw new Error("규정 목록에 현행 표시(STATECD 5000)가 없음 — 포털 표기가 바뀐 것인지 확인 필요");
  return { all, current };
}

export function compareRules({ all, current }, lookup) {
  const reg = Object.entries(lookup).map(([name, e]) => ({ name, key: key(e.title || name) }));
  const mine = new Set(reg.map((r) => r.key)), now = new Set(current.map((x) => key(x.TITLE)));
  return {
    added: current.filter((x) => !mine.has(key(x.TITLE))),
    gone: reg.filter((r) => !now.has(r.key)).map((r) => ({ name: r.name, repealed: all.some((x) => key(x.TITLE) === r.key) })),
  };
}

export function renderRuleList(list, lookup, today) {
  const { added, gone } = compareRules(list, lookup);
  const names = (a) => (a.length ? `${a.length}건 — ${a.join(" / ")}` : "없음");
  const cha = (x) => (Number(x.REVCHA) ? `제${Number(x.REVCHA)}차` : "제정");
  const rows = [...list.current].sort((a, b) => String(a.TITLE).localeCompare(String(b.TITLE), "ko"));
  return [
    `[KRX 법무포털 현행 규정 목록] ${list.current.length}건, 조회일 ${today}`,
    `· 이 도구에 아직 없는 새 규정: ${names(added.map((x) => `${String(x.TITLE).trim()}(bookid ${x.BOOKID}, 시행 ${day(x.STARTDT)})`))}`,
    `· 폐지됐거나 이름이 바뀐 등록 규정: ${names(gone.map((g) => `${g.name}(${g.repealed ? "포털에 폐지로 표시" : "포털 목록에 없음"})`))}`,
    "",
    "| 규정 | 가장 최근 판 | 포털 표기 시행일 |", "| --- | --- | --- |",
    ...rows.map((x) => `| ${String(x.TITLE).trim()} | ${cha(x)} | ${day(x.STARTDT)} |`),
    "",
    "가장 최근 판은 아직 시행 전일 수 있고 포털 표기 시행일은 개정일로 잘못 적힌 것이 있습니다. 답변에 쓸 시행일은 그 규정을 조회해 [판 확인]으로 확인하세요.",
  ].join("\n");
}
