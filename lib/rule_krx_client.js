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

import { parseAnnexList } from "./annex.js";
import { parseRule } from "./articles.js";
import { inlinePictures } from "./pictures.js";
import { annexChange, appliedState, parseAttachments, parseDraft, pickDraftFile } from "./pending.js";
import {
  noticeDue, parseHeader, parseNoticeBody, parseRevisions, pendingRevisions, pickCurrent, selectNotices, todayKst,
} from "./revisions.js";
import { listPortalRules } from "./coverage.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// 2026-12-26 기준 현행 판의 bookid. 낡아도 조회 결과는 현행이다(요청이 한 번 늘 뿐이라 고칠 필요 없음).
// 서버에서는 rule.krx.co.kr의 검색/트리 API를 쓰지 않아 이 목록은 수동으로 늘린다. 번호는 브라우저의 가나다 목록에서 한 번에 받는다(README).
// 새 규정이 필요하면: 이미 등록한 규정의 본문에 걸린 링크 link('<bookid>',…)에서 찾거나(README), rule.krx.co.kr 접속 -> KRX규정 메뉴 -> 해당 규정 클릭 ->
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
  "증권시장 청산결제 업무규정": { bookid: "210185757", market: "증권시장" },
  "증권시장 청산결제 업무규정 시행세칙": { bookid: "210232847", market: "증권시장" },
  "시장감시규정": { bookid: "210162282", market: "" },
  "시장감시규정 시행세칙": { bookid: "330017929", market: "" },
  "회원관리규정": { bookid: "210073008", market: "" }, // 시장 구분이 없는 규정
  "파생상품시장 업무규정": { bookid: "210199976", market: "파생상품시장" },
  "파생상품시장 업무규정 시행세칙": { bookid: "330027786", market: "파생상품시장" },
  // 2026-12-30 등록 — 시행세칙 8건과 그 본규정 7건(회원관리규정은 위에 있음)
  "신종증권시장 운영규정 시행세칙": { bookid: "210136803", market: "" },
  "배출권 거래시장 운영규정 시행세칙": { bookid: "210132992", market: "" },
  "KRX금시장 운영규정 시행세칙": { bookid: "330035116", market: "" },
  "KRX석유시장 운영규정 시행세칙": { bookid: "210084351", market: "" },
  "장외파생상품 청산업무규정 시행세칙": { bookid: "210215757", market: "" },
  "거래정보저장업무규정 시행세칙": { bookid: "210024015", market: "" },
  "분쟁조정규정 시행세칙": { bookid: "204844636", market: "" },
  "회원관리규정 시행세칙": { bookid: "210204739", market: "" },
  "신종증권시장 운영규정": { bookid: "210124215", market: "" },
  "배출권 거래시장 운영규정": { bookid: "210132254", market: "" },
  "KRX금시장 운영규정": { bookid: "330022486", market: "" },
  "KRX석유시장 운영규정": { bookid: "204847392", market: "" },
  "장외파생상품 청산업무규정": { bookid: "210124485", market: "" },
  "거래정보저장업무규정": { bookid: "204847960", market: "" },
  "분쟁조정규정": { bookid: "210015705", market: "" },
  // 2026-12-30 등록 — 포털 현행 81건 가운데 남아 있던 37건(규정·세칙·지침·기준·요령·계약서·정관)
  "제단체 가입 및 후원 등에 관한 지침": { bookid: "204819987", market: "" },
  "유가증권시장 공정공시 운영기준": { bookid: "204844585", market: "유가증권시장" },
  "코스닥시장 공정공시 운영기준": { bookid: "204844930", market: "코스닥시장" },
  "소송지원 운영지침": { bookid: "204846763", market: "" },
  "주식양도 승인기준": { bookid: "204846917", market: "" },
  "전문가회의 운영지침": { bookid: "204847342", market: "" },
  "코스닥시장 소속부 운영기준": { bookid: "204847345", market: "코스닥시장" },
  "코스닥시장 불성실공시 신고 및 포상에 관한 기준": { bookid: "204847353", market: "코스닥시장" },
  "석유제품현물전자상거래용 수입석유제품의 할당관세 세부추천요령": { bookid: "204847401", market: "" },
  "거래소거래확인시스템 운영 등에 관한 지침": { bookid: "204847707", market: "" },
  "KRX금시장 시장감시 및 분쟁조정 규정": { bookid: "204847714", market: "" },
  "KRX금시장 매매거래용 금지금 관세면제 추천요령": { bookid: "204847764", market: "" },
  "장외파생공동기금 적립에 따른 규제자본변수 산출 등에 관한 기준": { bookid: "204847787", market: "" },
  "배출권 거래시장 시장감시 및 분쟁조정 규정": { bookid: "204847819", market: "" },
  "배출권 거래시장 시장감시 및 분쟁조정 규정 시행세칙": { bookid: "204847824", market: "" },
  "전문가회의 및 기술평가제도 운영지침": { bookid: "204847848", market: "" },
  "KSM 운영지침": { bookid: "204847877", market: "" },
  "인덱스사업 운영지침": { bookid: "204847912", market: "" },
  "환매조건부채권 매매전문참가자 관리지침": { bookid: "204847919", market: "" },
  "ESG채권 정보플랫폼 운영지침": { bookid: "204847935", market: "" },
  "전자금융거래 분쟁처리지침": { bookid: "204848011", market: "" },
  "KRX석유시장 이용계약서": { bookid: "204848017", market: "" },
  "한국거래소 정관": { bookid: "210016572", market: "", title: "정관" }, // 다른 회사 정관을 물었을 때 열리지 않게 이름을 붙인다. title = 포털의 규정명
  "손해배상공동기금 관리지침": { bookid: "210025875", market: "" },
  "종류형집합투자기구 상장형 수익증권시장 운영규정": { bookid: "210049902", market: "" },
  "유가증권시장 불성실공시 신고 및 포상에 관한 기준": { bookid: "210069181", market: "유가증권시장" },
  "코스닥시장 글로벌 기업의 지정 등에 관한 지침": { bookid: "210102217", market: "코스닥시장" },
  "종류형집합투자기구 상장형 수익증권시장 운영규정 시행세칙": { bookid: "210137438", market: "" },
  "회원시스템 접속 등에 관한 지침": { bookid: "210147374", market: "" },
  "거래증거금 및 청산증거금 현금 운용지침": { bookid: "210217736", market: "" },
  "손해배상심의위원회 운영세칙": { bookid: "210225538", market: "" },
  "저PBR기업 선정 등에 관한 지침": { bookid: "330010926", market: "" },
  "KRX금시장 시장감시 및 분쟁조정 규정 시행세칙": { bookid: "330020004", market: "" },
  "KRX금시장 참가계약서": { bookid: "330022381", market: "" },
  "증권·파생상품시장 증거금 관리지침": { bookid: "330026402", market: "" },
  "전문평가제도 운영지침": { bookid: "330028089", market: "" },
  "파생상품 시장조성 운영지침": { bookid: "330034902", market: "" },
};

// 등록할 수 없는 규정(2026-12-27 포털에서 확인). '지원 목록에 없음'으로만 답하면 폐지된 지침을 현행으로 알거나 '없는 규정'으로 오해한다.
const REVIEW_MOVED = "「유가증권시장 상장규정 시행세칙」 별표2의2(질적심사기준)·별표2의3(상장지수펀드증권)·별표2의4(주식워런트증권)·별표2의5(상장지수증권)";
const CLOSED = "거래소가 법무포털에서 열람 권한을 막아 둔 비공개 내규라 원문을 조회할 수 없습니다. 답변에 '비공개 내규 — 원문 미확인'으로 밝히세요. 심의 절차·기준은 「코스닥시장 상장규정」과 같은 규정 시행세칙, 「코스닥시장 상장적격성 실질심사지침」의 관련 조문과 거래소 해설서로 확인하세요.";
export const UNAVAILABLE = {
  "유가증권시장 상장심사지침": `2015-11-05에 폐지된 지침입니다(유가증권시장 상장규정 시행세칙 제1248호 부칙 제3조). 현행 상장심사 기준은 ${REVIEW_MOVED}에 있으니 그 별표를 조회하세요.`,
  "증권상품시장 상장심사지침": `2015-12-17에 폐지된 지침입니다(유가증권시장 상장규정 시행세칙 제1271호 부칙 제2조). 현행 증권상품 상장심사 기준은 ${REVIEW_MOVED}에 있으니 그 별표를 조회하세요.`,
  "코스닥시장 기업심사위원회 운영세칙": CLOSED,
  "코스닥시장상장위원회 운영세칙": CLOSED,
};

// 정규화(공백 제거) 후 매핑표에서 가장 잘 맞는 항목을 찾는다.
const normalize = (s) => (s ? s.replace(/[\s\u3000·ㆍ・･]+/g, "") : "");

export function findRuleEntry(ruleName) {
  const nameNorm = normalize(ruleName);
  // 완전 일치 우선
  for (const [name, entry] of Object.entries(RULE_LOOKUP)) {
    if (normalize(name) === nameNorm) return { name, ...entry };
  }
  for (const [name, reason] of Object.entries(UNAVAILABLE)) {
    if (normalize(name) === nameNorm) return { name, unavailable: reason };
  }
  // 부분 일치(포함 관계) 차선
  let partial = Object.entries(RULE_LOOKUP).filter(
    ([name]) => normalize(name).includes(nameNorm) || nameNorm.includes(normalize(name))
  );
  // "금시장 시장감시 및 분쟁조정 규정"은 이름 끝이 같은 「분쟁조정규정」과 다른 규정이다
  const surv = (t) => t.includes("시장감시및분쟁조정규정");
  if (surv(nameNorm)) partial = partial.filter(([name]) => surv(normalize(name)));
  // "금시장 운영규정"처럼 줄인 이름은 본규정과 시행세칙에 모두 걸린다 — 물은 쪽(세칙이라고 했는지)이 하나면 그것으로
  if (partial.length > 1) {
    const same = partial.filter(([name]) => /시행세칙$/.test(normalize(name)) === nameNorm.includes("시행세칙"));
    if (same.length === 1) partial = same;
  }
  // 이름이 정확히 같지 않으면 asked를 남긴다 — "파생상품시장 업무규정"을 물었는데 말없이 시행세칙을 준 일이 있다(2026-12-26)
  if (partial.length === 1) return { name: partial[0][0], asked: String(ruleName).trim(), ...partial[0][1] };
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

// 짧은 시간에 조회가 몰리면 포털이 잠시 403을 준다(2026-12-26 답변 시험에서 여러 번) — 잠깐 기다렸다 다시 부른다.
const RETRY_WAITS = [1500, 4000];
export async function fetchRetry(url, opts, waits = RETRY_WAITS) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, opts);
    if (i >= waits.length || !(res.status === 403 || res.status === 429 || res.status >= 500)) return res;
    await res.arrayBuffer().catch(() => {});
    await new Promise((r) => setTimeout(r, waits[i]));
  }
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
    const res = await fetchRetry(url, { redirect: "follow", headers: Object.assign({}, BROWSER_HEADERS, cookie ? { Cookie: cookie } : {}) });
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
  const res = await fetchRetry(`https://rule.krx.co.kr${path}`, {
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

// 포털의 현행 규정 목록(lib/coverage.js)
export async function fetchRuleList() {
  const session = await getSession();
  return listPortalRules((path, params) => post(session, path, params));
}

const viewRule = (session, bookid, extra = {}) =>
  post(session, "/out/regulation/regulationViewPop.do", { bookid, noformyn: "N", ...extra });

// ── 시행 전 개정안 ─────────────────────────────────────────────────────────
const pictureGet = (url, opts) => fetchRetry(url, { ...opts, headers: { "User-Agent": UA, Referer: "https://rule.krx.co.kr/out/index.do" } });
const CONVERT = process.env.WEB_CONVERT_ENDPOINT || "https://web-reader-mcp-five.vercel.app/api/convert";
const PENDING_MAX = 3; // 비교하는 의결된 시행 전 판 수
const DRAFT_MS = 38_000; // 예고안 하나를 받아 글로 바꾸는 데 쓰는 최대 시간
const MAX_FILE = 4 * 1024 * 1024; // 변환 입구가 한 번에 받는 크기
const memo = new Map(); // 올라온 첨부는 바뀌지 않으므로 같은 서버 인스턴스 안에서 다시 받지 않는다

const limit = (p, ms, what) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what} ${ms / 1000}초 초과`)), ms); })]).finally(() => clearTimeout(t));
};

// 의결됐지만 시행 전인 판의 확정 조문. 받은 본문의 차수가 다르면(포털이 현행을 대신 준 경우) 쓰지 않는다.
async function readDecided(session, rev) {
  try {
    const raw = await viewRule(session, rev.bookid, { oldyn: "N" });
    const header = parseHeader(raw);
    if (!header || header.cha !== rev.cha) return { rev, error: `받은 본문이 ${header ? `제${header.cha}차` : "차수를 읽지 못한 판"}` };
    const { html, pictures } = await inlinePictures(raw, pictureGet);
    const rule = parseRule(html);
    return rule ? { rev, header, rule, pictures, annexes: parseAnnexList(html) } : { rev, header, error: "조문 표시를 읽지 못함" };
  } catch (e) { return { rev, error: e.message }; }
}

// 예고 첨부 내려받기 — 화면의 downFile()과 같은 순서: 새 토큰을 받고 → /Download.do
// 한 세션에서 동시에 받으면 토큰이 서로 덮여 파일 대신 88바이트 안내가 온다(2026-12-26 실측) — 한 건씩 차례로.
function downloadAttachment(session, f) {
  const run = (session.queue || Promise.resolve()).then(() => downloadOne(session, f));
  session.queue = run.catch(() => {});
  return run;
}

async function downloadOne(session, f) {
  let csrf = session.csrf;
  try { const j = JSON.parse(await post(session, "/login/getData.do", {})); csrf = j?.data?._csrf || j?._csrf || csrf; } catch (e) { /* 원래 토큰으로 시도 */ }
  const res = await fetch("https://rule.krx.co.kr/Download.do", {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Referer: "https://rule.krx.co.kr/out/index.do", Cookie: session.cookieHeader },
    body: new URLSearchParams({ Serverfile: f.server, Pcfilename: f.name, folder: f.folder, _csrf: csrf }).toString(),
  });
  if (!res.ok) throw new Error(`첨부 내려받기 HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500 || /^\s*</.test(buf.subarray(0, 40).toString("latin1"))) throw new Error("첨부 대신 안내 화면이 옴");
  if (buf.length > MAX_FILE) throw new Error(`첨부가 큼(${(buf.length / 1048576).toFixed(1)}MB)`);
  return buf;
}

// PDF·한글 → 글. 웹 도구 서버의 변환 입구를 호출자의 게이트키로 부른다(별표 본문을 PDF Vector DB에서 받는 것과 같은 방식).
async function convert(buf, name, gateKey) {
  const key = process.env.WEB_CONVERT_KEY || gateKey;
  if (!key) throw new Error("첨부 변환에 쓸 키가 없음");
  const res = await fetch(`${CONVERT}?name=${encodeURIComponent(name)}&url=${encodeURIComponent("https://rule.krx.co.kr/Download.do")}&ocr_missing=1`, {
    method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Gate-Key": key }, body: buf,
  });
  const j = await res.json().catch(() => null);
  if (!j || !j.ok) throw new Error(`첨부를 글로 바꾸지 못함(${j ? j.error : `HTTP ${res.status}`})`);
  return j.text;
}

// 첨부·별표 원본 → 글(같은 인스턴스 안에서는 다시 받지 않는다)
async function readFile(session, f, gateKey, ms = DRAFT_MS) {
  const id = `t:${f.server}`;
  if (!memo.has(id)) {
    const text = await limit(downloadAttachment(session, f).then((b) => convert(b, f.name, gateKey)), ms, "첨부 읽기");
    if (memo.size > 60) memo.clear();
    memo.set(id, text);
  }
  return memo.get(id);
}

// 의결된 시행 전 판에서 바뀌는 별표의 원본을 현행 원본과 함께 읽어 둔다.
async function readAnnexPair(session, prev, d, annex, gateKey) {
  const c = d.annexes && annexChange(prev, d.annexes, annex);
  if (!c) return;
  const t = {};
  d.annexText = { [annex]: t };
  try {
    for (const [side, a] of Object.entries(c)) {
      if (!a || a.deleted) continue;
      if (!a.file) throw new Error("원본 파일 연결이 없음");
      t[side] = await readFile(session, a.file, gateKey);
    }
  } catch (e) { t.error = e.message; }
}

async function readDraft(session, n, html, entry, gateKey) {
  const f = pickDraftFile(parseAttachments(html), entry.title || entry.name, entry.market);
  if (!f) { n.error = "첨부에서 이 규정의 개정안 파일을 고르지 못함"; return; }
  n.file = f.name;
  try {
    if (!memo.has(f.server)) {
      const draft = parseDraft(await readFile(session, f, gateKey));
      if (!draft) throw new Error("첨부 글에서 개정문을 찾지 못함");
      if (memo.size > 60) memo.clear();
      memo.set(f.server, draft);
    }
    n.draft = memo.get(f.server);
  } catch (e) { n.error = e.message; }
}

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

const ANNEX_MS = 15_000; // 현행 별표 원본 — 넘으면 저장본으로 대신한다
const NOTICE_BODIES = 3; // 본문·첨부까지 읽는 예고 수(응답 시간·길이 제한)

// 현행 판을 찾아 {html, bookid, today, current, header, revs, pending, notices, noticeError, warnings}를 돌려준다.
// decided = 의결된 시행 전 판의 확정 조문, drafts = 아직 의결 전으로 보이는 예고와 그 첨부 개정안.
export async function fetchCurrentRule(entry, today = todayKst(), gateKey = null, annex = null) {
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

  const cur = await inlinePictures(html, pictureGet);
  html = cur.html;
  const pending = pendingRevisions(revs, today, current);
  const reading = Promise.all(pending.slice(0, PENDING_MAX).map((r) => readDecided(session, r)));
  const { rows, error } = await listed;
  const decided = await reading;
  if (annex) {
    let prev = parseAnnexList(html);
    for (const d of decided) { await readAnnexPair(session, prev, d, annex, gateKey); prev = d.annexes || prev; }
  }
  if (pending.length > PENDING_MAX) warnings.push(`시행 전 개정이 ${pending.length}건이라 앞의 ${PENDING_MAX}건만 비교했습니다.`);
  // 의결일보다 먼저 올라온 예고는 그 개정으로 확정된 것으로 보고 안을 따로 읽지 않는다(확정 조문이 있으므로).
  const settled = decided.map((d) => d.header?.promulgated).filter(Boolean).sort().at(-1) || "";
  let notices = null, drafts = [];
  if (rows) {
    notices = selectNotices(rows, entry.title || entry.name, entry.market, header ? header.promulgated : current && current.effective);
    const exact = notices.filter((n) => n.relation === "exact");
    drafts = exact.filter((n) => n.date > settled);
    await Promise.all(
      exact.slice(0, NOTICE_BODIES).map(async (n) => {
        let page = "";
        try {
          page = await post(session, "/out/pds/pdsView.do", { BBSID: n.id, Menuid: "10000016" });
          n.body = parseNoticeBody(page);
          n.due = noticeDue(page);
        } catch (e) {
          n.body = ""; // 제목·날짜만으로도 예고가 있다는 사실은 전달된다
          n.error = `예고 본문을 열지 못함(${e.message})`;
          return;
        }
        if (drafts.includes(n)) await readDraft(session, n, page, entry, gateKey);
      })
    );
    const now = parseRule(html);
    for (const n of drafts) n.state = appliedState(n.draft, now, current);
    drafts = drafts.filter((n) => n.state !== "applied");
    for (const n of drafts) if (!n.draft && !n.error) n.error = "한 번에 읽는 예고 수를 넘음";
  }
  return {
    html, bookid, today, current, header, revs, pending, decided, drafts, settled,
    pictures: [...cur.pictures, ...decided.flatMap((d) => d.pictures || [])],
    notices, noticeError: error || null, warnings,
    readAnnex: (a) => (a.file ? readFile(session, a.file, gateKey, ANNEX_MS) : Promise.reject(new Error("원본 파일 연결이 없음"))),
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
