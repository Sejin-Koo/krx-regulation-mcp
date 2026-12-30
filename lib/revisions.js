// 최신 판 확인 — 규정별 연혁과 개정 예고를 읽어, 조회일에 시행 중인 판을 고르고 그 근거를 응답에 붙인다.
//
// 왜 필요한가(2026-12-26): 거래소는 규정을 개정할 때마다 새 bookid를 붙인다. bookid를 코드에 고정해 두었더니
// 개정 뒤에도 옛 판을 "실시간 조회"로 돌려줬다(등록 규정 23개 중 17개). 옛 bookid로 열어도 응답 HTML에
// 그 규정의 전체 연혁이 함께 오므로, 거기서 조회일에 시행 중인 가장 높은 차수를 찾아 다시 연다.
//
// 포털 동작(2026-12-26 확인)
//  - 연혁 항목의 날짜는 개정일이 아니라 시행일이다.
//  - 시행 전 판의 bookid로 열면 포털이 현행 판 본문을 대신 보여 준다. 화면의 '시행예정규정보기' 단추처럼 oldyn=N을
//    함께 보내야 시행 전 판의 확정 조문이 온다(lib/pending.js에서 현행과 비교).
//  - 시행일이 9999년인 항목이 섞여 있다. 현행으로 고르지 않는다. 현행보다 차수가 높으면 '의결됐지만 시행일이 아직 안 정해진 개정'이고
//    (증권시장 청산결제 업무규정 제2차 — 부칙 "세칙으로 정하는 날부터"), 낮으면 시행되지 않은 옛 기록이라 알리지 않는다(2026-12-27 전수 확인 10건 중 1건·9건).

const strip = (s) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const norm = (s) => (s || "").replace(/[\s\u3000]+/g, "");
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// 한국 날짜(서버 시간대와 무관하게)
export function todayKst(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

// regulationViewPop.do HTML → [{bookid, cha, kind, effective, no, shown}] (차수 내림차순)
export function parseRevisions(html) {
  const out = new Map();
  // 제정판은 차수 칸이 비어 있다('') — 0차로 읽는다. 한 번도 개정되지 않은 규정은 이 줄이 연혁의 전부다(신종증권시장 운영규정 시행세칙, 2026-12-30)
  const re = /<div style="([^"]*)"\s*onclick="\s*goRegulationView\('(\d+)',\s*'\w*',\s*'(?:제(\d+)차)?'\)">([\s\S]*?)<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const line = strip(m[5]); // "제60차 일부개정 2026. 09. 23. 규정 제2510호"
    const d = line.match(/^(?:제\s*\d+\s*차)?\s*([^\d]*?)\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(.*)$/);
    if (!d) continue;
    out.set(m[2], {
      bookid: m[2],
      cha: Number(m[3] || 0),
      kind: d[1].trim(),
      effective: iso(d[2], d[3], d[4]),
      no: d[5].trim(),
      shown: /background-color/.test(m[1]),
    });
  }
  return [...out.values()].sort((a, b) => b.cha - a.cha);
}

// 화면에 쓰는 판 이름 — 제정판(0차)에는 차수를 붙이지 않는다
export const chaText = (r) => (r.cha ? `제${r.cha}차 ${r.kind || ""}`.trim() : r.kind || "제정");

// 본문 머리의 "제N차 일부개정 (YYYY-MM-DD)" → {cha, promulgated}
export function parseHeader(html) {
  const m = strip(html.replace(/<script[\s\S]*?<\/script>/gi, " ")).match(
    /제\s*(\d+)\s*차\s*[가-힣]{2,8}\s*\((\d{4}-\d{2}-\d{2})\)/
  );
  return m ? { cha: Number(m[1]), promulgated: m[2] } : null;
}

export function pickCurrent(revs, today) {
  return revs.filter((r) => r.effective <= today).sort((a, b) => b.cha - a.cha)[0] || null;
}

export const undated = (e) => e >= "9000";
export const effectiveText = (e) => (undated(e) ? "시행일 미정" : `${e} 시행`);

export function pendingRevisions(revs, today, current = null) {
  return revs
    .filter((r) => r.effective > today && (!undated(r.effective) || (current && r.cha > current.cha)))
    .sort((a, b) => a.effective.localeCompare(b.effective));
}

// 예고 제목이 이 규정의 것인지. "exact" = 이 규정 자체, "related" = 짝이 되는 규정·시행세칙, null = 무관.
// 제목 예: "유가증권시장 공시규정 및 같은 규정 시행세칙 개정 예고"
export function noticeRelation(title, ruleName, market) {
  const mk = norm(market);
  const detail = /시행세칙$/.test(norm(ruleName));
  const doc = norm(ruleName).replace(mk, "").replace(/시행세칙$/, "");
  // "KRX금시장 시장감시 및 분쟁조정 규정"은 따로 있는 규정이라 「분쟁조정규정」의 예고로 세지 않는다
  const t = doc.includes("시장감시및") ? norm(title) : norm(title).split("시장감시및분쟁조정규정").join("");
  if (!t.includes(mk) || !t.includes(doc)) return null;
  const exact = detail ? t.includes("시행세칙") : t.split(`${doc}시행세칙`).join("").includes(doc);
  return exact ? "exact" : "related";
}

// pdsListData.do 결과 → [{id, title, date, relation}] — 현행 판의 개정일 뒤에 올라온 예고만(최신순)
export function selectNotices(rows, ruleName, market, since) {
  const out = [];
  for (const r of rows || []) {
    const d = String(r.MAINDT || "").match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
    const relation = noticeRelation(r.TITLE, ruleName, market);
    if (!d || !relation) continue;
    const date = iso(d[1], d[2], d[3]);
    if (since && date <= since) continue;
    out.push({ id: String(r.BBSID), title: String(r.TITLE).replace(/\s+/g, " ").trim(), date, relation });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

// pdsView.do HTML → "□ 개정 주요내용 …" 본문과 의견 제출기한. 담당자 연락처, 한글 편집기가 남긴 코드, 첨부 안내는 뺀다.
export function parseNoticeBody(html, max = 700) {
  const t = strip(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));
  const m = t.match(/\s내용\s+(.*)\s첨부\s*파일/); // 본문에도 "첨부파일 참조"가 나오므로 마지막 것까지
  if (!m) return "";
  const due = m[1].match(/제출\s*[기시]한\s*\)?\s*:?\s*(\d{4}\.\s*\d{1,2}\.\s*\d{1,2})/);
  let body = m[1]
    .split(/□\s*의견|[ㅇo○]?\s*\(?의견\s*제출/)[0]
    .split(/\*?\s*"documentPr"/)[0]
    .split(/※\s*자세한/)[0]
    .trim();
  if (body.length > max) body = `${body.slice(0, max)}… (이하 생략)`;
  return body + (due ? ` / 의견 제출기한 ${due[1].replace(/\s+/g, "")}` : "");
}

// 거래소는 '제출기한'과 '제출시한'을 섞어 쓴다(2026-12-26 예고 100건 확인: 시한 표기를 넣으면 99건이 읽힘)
export function noticeDue(html) {
  const m = strip(html).match(/제출\s*[기시]한\s*\)?\s*:?\s*(\d{4}\.\s*\d{1,2}\.\s*\d{1,2})/);
  return m ? m[1].replace(/\s+/g, "") : "";
}

// 포털이 번호를 잘못 적은 판이 있다 — 회원관리규정 제15차는 "규정 제(현행)2283호"인데 2283호는 앞 판이고 부칙은 제2355호(2026-12-26)
export const ruleNo = (no) => (!no || /^\S+\s+제\s*\d+\s*호/.test(no) ? no : `규정 번호 미확인 — 포털 연혁 표기 "${no}"가 이상하니 인용하지 말고 가장 최근 부칙의 번호를 볼 것`);

// 응답 맨 앞에 붙이는 판 확인 블록
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// settled = 시행 전 판 가운데 가장 늦은 의결일. 그날까지 올라온 예고는 그 개정으로 이미 확정된 것이다.
export function renderRevisionBlock({ today, current, header, revs, pending, notices, noticeError, warnings, settled = "" }) {
  const L = [`[판 확인 — 조회일 ${today}]`];
  if (current) {
    L.push(
      `· 현행: ${chaText(current)}(${ruleNo(current.no)}), ` +
        `${header && header.cha === current.cha ? `개정일 ${header.promulgated}, ` : ""}시행일 ${current.effective}`
    );
    const from = iso(Number(today.slice(0, 4)) - 1, today.slice(5, 7), today.slice(8, 10));
    const recent = revs.filter((r) => r.effective <= today && r.effective >= from && r.cha !== current.cha);
    L.push(
      recent.length
        ? `· 최근 1년 안에 시행된 그 앞 개정 ${recent.length}건: ${recent.map((r) => `${r.cha ? `제${r.cha}차` : "제정"} ${r.effective}`).join(", ")}` +
            " — 이보다 먼저 나온 해설서·책은 이 개정을 반영하지 못했을 수 있으니 이 조문을 기준으로 답하세요."
        : "· 최근 1년 안에 시행된 다른 개정은 없습니다."
    );
    L.push(
      pending.length
        ? `· ⚠ 의결됐지만 시행 전인 개정 ${pending.length}건: ` +
            pending.map((r) => `제${r.cha}차 ${r.kind}(${r.no}) ${effectiveText(r.effective)}`).join(", ") +
            ". 아래 현행 조문에는 들어 있지 않습니다. 현행과 달라지는 내용·시행일은 '시행 전 개정안' 칸에 있으니 현행 답과 함께 쓰세요."
        : "· 의결됐지만 시행 전인 개정: 연혁에 없음"
    );
  }
  if (noticeError) {
    L.push(`· ⚠ 개정 예고 목록을 읽지 못했습니다(${noticeError}). '예고 없음'으로 쓰지 말고 '개정 예고 미확인'으로 밝히세요.`);
  } else if (notices) {
    const exact = notices.filter((n) => n.relation === "exact");
    const related = notices.filter((n) => n.relation === "related");
    if (!exact.length) L.push("· 현행 판 개정일 뒤에 올라온 이 규정의 개정 예고: 없음(포털 예고 게시판 최근 100건 기준)");
    else {
      L.push(
        `· 현행 판 개정일 뒤에 올라온 이 규정의 개정 예고 ${exact.length}건` +
          `:`
      );
      const open = exact.filter((n) => n.state !== "applied" && (!settled || n.date > settled));
      for (const n of exact)
        L.push(open.includes(n) ? `  - ${n.date} ${n.title}${n.body ? ` — ${n.body}` : ""}`
          : n.state === "applied" ? `  - ${n.date} ${n.title} — 고치는 문구가 위 현행 조문에 이미 들어 있습니다(안의 시행일도 현행 판과 같은 ${current.effective}). '예고 중'이나 '시행 전 개정안'으로 쓰지 말고 현행 내용으로 답하세요.`
          : `  - ${n.date} ${n.title} — 위 시행 전 개정(의결일 ${settled})보다 먼저 올라온 예고입니다. 그 개정으로 이미 확정된 것으로 보이므로 따로 '예고 중'이라고 쓰지 마세요.`);
      if (open.length) L.push("  예고안은 확정 내용이 아닙니다. 단계·고치는 문장·시행일은 '시행 전 개정안' 칸에 있습니다.");
    }
    // 짝이 되는 규정의 현행 판은 여기서 열지 않으므로, 오래된 예고는 이미 시행됐을 수 있다고 알린다(예고 뒤 1~2주면 의결되는 일이 많다)
    if (related.length) L.push(`· 짝이 되는 규정의 예고: ${related.map((n) => `${n.date} ${n.title}${daysBetween(n.date, today) > 45 ? "(올라온 지 오래돼 이미 시행됐을 수 있음 — 그 규정을 조회해 [판 확인]으로 확인)" : ""}`).join(", ")}`);
  }
  for (const w of warnings || []) L.push(`· ⚠ ${w}`);
  return L.join("\n");
}
