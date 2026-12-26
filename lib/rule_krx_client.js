// rule.krx.co.kr (KRX 법무포털) 실시간 조문 원문 조회 클라이언트
//
// 이 사이트는 검색(outsearch.do)과 트리 브라우징(getTreeNode.do)이 세션/JS 상태에
// 의존적이라 순수 HTTP 재현이 되지 않는다(2026.7 확인, 여러 방식 시도 후 결론).
// 반면 "bookid를 이미 아는 특정 문서"를 regulationViewPop.do로 직접 조회하는 것은
// 매 요청마다 새 세션(GET / → 쿠키+CSRF 토큰 획득)만 거치면 안정적으로 동작한다.
//
// 따라서 이 모듈은:
//  1) RULE_LOOKUP: 규정명 -> bookid 매핑표. 거래소가 개정마다 새 bookid를 붙이므로 이 값은 '그 규정의 아무 판'을
//     여는 출발점일 뿐이다. 현행 판은 fetchCurrentRule이 응답 속 연혁에서 찾는다(lib/revisions.js).
//  2) fetchCurrentRule(entry): 매 호출마다 신규 세션으로 현행 판 전문, 시행 전 개정, 개정 예고를 함께 가져온다.
// 매핑표에 없는 규정은 지원 불가로 명시적으로 안내한다.

import {
  parseHeader, parseNoticeBody, parseRevisions, pendingRevisions, pickCurrent, selectNotices, todayKst,
} from "./revisions.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// 2026-12-26 기준 현행 판의 bookid. 낡아도 조회 결과는 현행이다(요청이 한 번 늘 뿐이라 고칠 필요 없음).
// rule.krx.co.kr의 검색/트리 API가 막혀 있어 이 목록은 수동으로만 확장 가능하다.
// 새 규정이 필요하면: rule.krx.co.kr 접속 -> KRX규정 메뉴 -> 해당 규정 클릭 ->
// F12 개발자도구 Network 탭에서 regulationViewPop.do 요청의 bookid 파라미터 확인.
export const RULE_LOOKUP = {
  "코스닥시장 상장규정": { bookid: "330015704", market: "코스닥시장" },
  "코스닥시장 상장규정 시행세칙": { bookid: "330020393", market: "코스닥시장" },
  "유가증권시장 상장규정": { bookid: "330014540", market: "유가증권시장" },
  "유가증권시장 상장규정 시행세칙": { bookid: "330020420", market: "유가증권시장" },
  "코넥스시장 상장규정": { bookid: "330015845", market: "코넥스시장" },
  "코넥스시장 상장규정 시행세칙": { bookid: "330016397", market: "코넥스시장" },
  "코스닥시장 공시규정": { bookid: "210235314", market: "코스닥시장" },
  "코스닥시장 공시규정 시행세칙": { bookid: "330013193", market: "코스닥시장" },
  "유가증권시장 공시규정": { bookid: "210235646", market: "유가증권시장" },
  "유가증권시장 공시규정 시행세칙": { bookid: "330012844", market: "유가증권시장" },
  "코넥스시장 공시규정": { bookid: "210223621", market: "코넥스시장" },
  "코넥스시장 공시규정 시행세칙": { bookid: "210224312", market: "코넥스시장" },
  "유가증권시장 업무규정": { bookid: "330007789", market: "유가증권시장" },
  "유가증권시장 업무규정 시행세칙": { bookid: "330011206", market: "유가증권시장" },
  "코스닥시장 업무규정": { bookid: "210228704", market: "코스닥시장" },
  "코스닥시장 업무규정 시행세칙": { bookid: "230001398", market: "코스닥시장" },
  "코넥스시장 업무규정": { bookid: "210223624", market: "코넥스시장" },
  "코넥스시장 업무규정 시행세칙": { bookid: "330015229", market: "코넥스시장" },
  "코스닥시장 상장적격성 실질심사지침": { bookid: "210088759", market: "코스닥시장" },
  "유가증권시장 상장적격성 실질심사지침": { bookid: "210128148", market: "유가증권시장" },
  "코넥스시장 상장적격성 실질심사지침": { bookid: "210212163", market: "코넥스시장" },
  "코넥스시장 상장심사지침": { bookid: "330015278", market: "코넥스시장" },
  "파생상품시장 업무규정 시행세칙": { bookid: "330027786", market: "파생상품시장" },
};

// 정규화(공백 제거) 후 매핑표에서 가장 잘 맞는 항목을 찾는다.
const normalize = (s) => (s ? s.replace(/\s+/g, "").replace(/\u3000/g, "") : "");

export function findRuleEntry(ruleName) {
  const nameNorm = normalize(ruleName);
  // 완전 일치 우선
  for (const [name, entry] of Object.entries(RULE_LOOKUP)) {
    if (normalize(name) === nameNorm) return { name, ...entry };
  }
  // 부분 일치(포함 관계) 차선
  const partial = Object.entries(RULE_LOOKUP).filter(
    ([name]) => normalize(name).includes(nameNorm) || nameNorm.includes(normalize(name))
  );
  if (partial.length === 1) return { name: partial[0][0], ...partial[0][1] };
  if (partial.length > 1) return { multiple: partial.map(([name, v]) => ({ name, ...v })) };
  return null;
}

// 세션(쿠키 + CSRF) 얻기. 2026-12-02 서버 접속에서만 '세션/CSRF 토큰 획득 실패'가 계속 나 원인을 볼 수 없었다
// (브라우저로 연 /out/index.do에는 같은 _csrf meta가 있음). 그래서 ① 브라우저가 실제로 머무는 /out/index.do를 먼저 열고
// ② 브라우저와 같은 Accept·언어 헤더를 보내며 ③ 자바스크립트로 다른 주소로 보내는 짧은 화면이면 그 주소를 한 번 따라가고
// ④ 그래도 못 얻으면 상태 코드·마지막 주소·받은 화면 앞부분을 오류에 담아 원인을 바로 볼 수 있게 한다.
const BROWSER_HEADERS = {
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
};

function readCookies(res) {
  const cookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [res.headers.get("set-cookie")].filter(Boolean);
  return cookies.map((c) => c.split(";")[0]).filter(Boolean);
}

function findCsrf(html) {
  const metas = html.match(/<meta[^>]*>/gi) || [];
  for (const m of metas) {
    if (/name\s*=\s*["']_csrf["']/i.test(m) || /id\s*=\s*["']_csrf["']/i.test(m)) {
      const c = m.match(/content\s*=\s*["']([^"']+)["']/i);
      if (c) return c[1];
    }
  }
  const hidden = html.match(/name\s*=\s*["']_csrf["'][^>]*value\s*=\s*["']([^"']+)["']/i);
  return hidden ? hidden[1] : null;
}

function jsRedirect(html, base) {
  const m = html.match(/location(?:\.href)?\s*(?:=|\.replace\(|\.assign\()\s*["']([^"']+)["']/i);
  if (!m) return null;
  try { return new URL(m[1], base).toString(); } catch (e) { return null; }
}

async function getSession() {
  const jar = new Map();
  const tried = [];
  const queue = ["https://rule.krx.co.kr/out/index.do", "https://rule.krx.co.kr/"];
  const seen = new Set();
  while (queue.length && tried.length < 4) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(url, { redirect: "follow", headers: Object.assign({}, BROWSER_HEADERS, cookie ? { Cookie: cookie } : {}) });
    for (const c of readCookies(res)) { const i = c.indexOf("="); if (i > 0) jar.set(c.slice(0, i), c.slice(i + 1)); }
    const html = await res.text();
    const csrf = findCsrf(html);
    const cookieHeader = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    if (csrf && cookieHeader) return { csrf, cookieHeader };
    const head = html.replace(/<script[\s\S]*?<\/script>/gi, " [script] ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
    tried.push(`${url} → HTTP ${res.status}${res.url && res.url !== url ? ` (${res.url})` : ""}, ${html.length}자, 쿠키 ${jar.size}개, csrf ${csrf ? "있음" : "없음"}, 앞부분: ${head}`);
    const next = jsRedirect(html, res.url || url);
    if (next && !seen.has(next)) queue.unshift(next);
  }
  throw new Error("rule.krx.co.kr 세션/CSRF 토큰 획득 실패 — " + tried.join(" | "));
}

// HTML에서 사람이 읽을 본문 텍스트만 뽑아낸다 (ExtJS/스크립트 태그 등 잡음 제거).
function extractReadableText(html) {
  let cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  cleaned = cleaned.replace(/<[^>]+>/g, " ");
  cleaned = cleaned
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  cleaned = cleaned.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
  return cleaned;
}

async function post(session, path, params) {
  const res = await fetch(`https://rule.krx.co.kr${path}`, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Accept-Language": BROWSER_HEADERS["Accept-Language"],
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: "https://rule.krx.co.kr/out/index.do",
      Cookie: session.cookieHeader,
    },
    body: new URLSearchParams({ ...params, _csrf: session.csrf }).toString(),
  });
  if (!res.ok) throw new Error(`rule.krx.co.kr 응답 오류: HTTP ${res.status} (${path})`);
  return await res.text();
}

const viewRule = (session, bookid) =>
  post(session, "/out/regulation/regulationViewPop.do", { bookid, noformyn: "N" });

// 개정 예고 게시판(Menuid 10000016) 최근 100건 — 2026-12-26 기준 약 1년치. pagesize 100까지 확인.
async function listNotices(session) {
  const text = await post(session, "/web/pds/pdsListData.do", {
    Menuid: "10000016", Schtxt: "", stitle: "N", scontent: "N", swriter: "N",
    gbn2: "out", start: "0", limit: "100", pagesize: "100", pageno: "1",
  });
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error("예고 목록 응답이 JSON이 아님"); }
  if (!Array.isArray(json.result) || !json.result.length) throw new Error("예고 목록이 비어 있음");
  return json.result;
}

const NOTICE_BODIES = 2; // 본문까지 읽는 예고 수(응답 시간·길이 제한)

// 현행 판을 찾아 {html, bookid, today, current, header, revs, pending, notices, noticeError, warnings}를 돌려준다.
export async function fetchCurrentRule(entry, today = todayKst()) {
  const session = await getSession();
  const warnings = [];
  const listed = listNotices(session).then((rows) => ({ rows }), (e) => ({ error: e.message }));

  let bookid = entry.bookid;
  let html = await viewRule(session, bookid);
  const revs = parseRevisions(html);
  const current = pickCurrent(revs, today);
  if (!current) {
    warnings.push("연혁을 읽지 못해 이 본문이 최신 판인지 확인하지 못했습니다. 답변에 '최신 판 여부 미확인'으로 밝히세요.");
  } else {
    const shown = revs.find((r) => r.shown);
    if (!shown || shown.bookid !== current.bookid) html = await viewRule(session, current.bookid);
    bookid = current.bookid;
  }
  const header = parseHeader(html);
  if (current && (!header || header.cha !== current.cha)) {
    warnings.push(
      `연혁상 현행은 제${current.cha}차인데 받은 본문은 ${header ? `제${header.cha}차` : "차수를 읽지 못한 판"}입니다. ` +
        "최신 판이 아닐 수 있으니 답변에 밝히고 rule.krx.co.kr에서 확인하세요."
    );
  }

  const { rows, error } = await listed;
  let notices = null;
  if (rows) {
    notices = selectNotices(rows, entry.name, entry.market, header ? header.promulgated : current && current.effective);
    const targets = notices.filter((n) => n.relation === "exact").slice(0, NOTICE_BODIES);
    await Promise.all(
      targets.map(async (n) => {
        try {
          n.body = parseNoticeBody(await post(session, "/out/pds/pdsView.do", { BBSID: n.id, Menuid: "10000016" }));
        } catch (e) {
          n.body = ""; // 제목·날짜만으로도 예고가 있다는 사실은 전달된다
        }
      })
    );
  }
  return {
    html, bookid, today, current, header, revs, pending: pendingRevisions(revs, today),
    notices, noticeError: error || null, warnings,
  };
}

// regulationViewPop.do HTML에서 본칙 제1조부터의 본문 텍스트를 뽑는다.
export function htmlToRuleText(html) {
  const text = extractReadableText(html);
  // ExtJS 부트스트랩 스크립트 + 개정연혁 목록이 앞에 섞여 들어오므로,
  // 실제 본칙이 시작되는 "제1조(...)" 지점부터 반환한다. 단, 부칙 블록 안에서
  // "제1조"가 인용되는 경우(예: "제1조부터 제N조까지")는 건너뛴다.
  const re = /제\s*1\s*조\s*\([^)]*\)/g;
  let m;
  let startIdx = -1;
  while ((m = re.exec(text)) !== null) {
    const precedingWindow = text.slice(Math.max(0, m.index - 60), m.index);
    if (precedingWindow.includes("부칙")) continue;
    startIdx = m.index;
    break;
  }
  return startIdx > 0 ? text.slice(startIdx - 200 > 0 ? startIdx - 200 : 0) : text;
}

// 특정 조번호만 추출 (예: "제28조"). 못 찾으면 null.
//
// 주의: KRX 규정 원문에는 각 개정 이력마다 "부칙 <제OOOO호, ...>" 블록이 반복적으로
// 등장하고, 그 안에 "제10조(다른 규정의 개정)"처럼 "다른 규정의 특정 조문을 이렇게
// 고친다"는 식의 문구가 들어있어 본문 조번호와 겹칠 수 있다. 이런 부칙 내 인용은
// 실제 해당 조문 본문이 아니므로, 매치 직전 텍스트에 "부칙"이 가깝게 나오면 건너뛴다.
export function extractArticle(fullText, articleNo) {
  if (!articleNo) return null;
  const escaped = articleNo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(escaped + "\\s*\\([^)]*\\)", "g");
  const nextRe = /제\s*\d+\s*조(?:의\s*\d+)?\s*\(/g;

  const candidates = [];
  let m;
  while ((m = re.exec(fullText)) !== null) {
    const precedingWindow = fullText.slice(Math.max(0, m.index - 150), m.index);
    const isInBuchik = precedingWindow.includes("부칙");
    const start = m.index;
    nextRe.lastIndex = start + m[0].length;
    const nextMatch = nextRe.exec(fullText);
    const end = nextMatch ? nextMatch.index : Math.min(fullText.length, start + 4000);
    const content = fullText.slice(start, end).trim();
    const isDeleted = /^\s*제\s*\d+\s*조(?:의\s*\d+)?\s*\(?\s*삭제\s*\)?/.test(content);
    candidates.push({ isInBuchik, isDeleted, content });
  }

  // 우선순위: 부칙도 아니고 삭제도 아닌 것 > 삭제된 것(그 사실을 알려줌) > 부칙 내 인용
  const real = candidates.find((c) => !c.isInBuchik && !c.isDeleted);
  if (real) return real.content;
  const deleted = candidates.find((c) => !c.isInBuchik && c.isDeleted);
  if (deleted) return deleted.content; // "(삭제)"임을 그대로 보여줌
  return candidates.length ? candidates[0].content : null;
}
