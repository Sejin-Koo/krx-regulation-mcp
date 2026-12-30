// 조문·부칙 안의 그림(산식·표). 포털은 일부 산식과 표를 글이 아니라 GIF로만 싣는다.
//   <img src="../../dataFile/law/img/….gif"> — 파생상품시장 업무규정 시행세칙 제20조의9·제25조의5, 코스닥·유가증권 상장규정 2020년 부칙(2026-12-26 전수 확인 7개)
// ① 그림을 받아 응답에 붙이고(모델이 원본을 직접 봄) ② 사람이 눈으로 대조해 옮긴 글이 있으면 그 자리에 넣는다
//   (업무 에이전트가 화면에서 바로 답할 때는 그림을 볼 수 없어 글이 필요하다).
// 옮긴 글은 파일 이름이 아니라 내용의 SHA-256으로 찾는다 — 거래소가 그림을 바꾸면 옛 글을 쓰지 않고 그림만 붙인다.
// 자동 글자 인식은 쓰지 않는다: 분수·첨자가 흩어져 식이 틀리게 나온다(2026-12-26 실측).
import { createHash } from "node:crypto";

const BASE = "https://rule.krx.co.kr/out/regulation/";
const MAX_BYTES = 400 * 1024, MAX_ATTACH = 6, FETCH_MS = 8000;

const bond = (n) => ({ kind: "산식", lines: [`최종결제가격 = ∑_{i=1}^{${n}} [(5/2)/(1+r/2)^i] + 100/(1+r/2)^${n}`] });
const table = (head, rows) => ({ kind: "표", lines: [head, ...rows].map((r) => `| ${r.join(" | ")} |`) });

// 새 그림을 더할 때: 그림을 눈으로 보고 옮긴 뒤 sha256sum 값을 열쇠로 넣는다. 분수는 a/b, 아래 첨자 _, 위 첨자 ^.
export const TRANSCRIBED = {
  "5728a965db29edaa04d5bcce8b436fe3ae89e89f81a77e6e82ed81450c0cd178": bond(6), // 제20조의9제3항제1호 3년국채선물
  "6dbb9b12543a91a3be0cb4e35bc339381e8859cd60e05c9ed3e8c67733b36a79": bond(10), // 제2호 5년
  "02cdc8b8f19b0f46079e379d22947e7dc04c977e074e6828c4d4dfee1858e665": bond(20), // 제3호 10년
  "2ce19b18264cda2a5b6d5402daab6ce5d3f6abfc663a7c1ab1810735202dfdd2": bond(60), // 제4호 30년
  "218b09349410c0a974ddb033149be7935ace37d03f3925f4441499a3bdcc0476": { // 제25조의5제3항 KOFR선물
    kind: "산식",
    lines: [
      "KOFR 3개월 복리금리 = [(365/N) × {∏_{i=1}^{x} (1 + (R_i/100) × (d_i/365)) − 1}] × 100",
      "이 경우 “N”은 참조기간 일수, “∏_{i=1}^{x}”는 수열의 첫 번째 항부터 x번째 항까지의 곱, “x”는 참조기간 지표금리 산출 기준일수, “R_i”은 산출 기준일별 지표금리, “d_i”은 산출 기준일별 지표금리의 적용일수(∑_{i=1}^{x} d_i = N)를 말한다.",
    ],
  },
  "3222d95c59d8b10831950c25419d18725d33b79789a8ec5678350614a4dd4399": { // 장외파생상품 청산업무규정 시행세칙 제13조제3항(2026-12-30)
    kind: "산식",
    lines: [
      "장외파생공동기금총적립추산액 = X − Ȳ",
      "X : 별표 1의 정의규정을 준용하여 산출한 극단적이지만 발생가능한 상황에서 최대 결제위험을 가진 2개 청산회원(청산회원의 청산위탁자 및 그 청산회원의 관계회사로서 청산회원과 그 청산위탁자인 자를 포함한다)의 결제불이행이 발생하는 경우 발생당일 적시에 결제를 이행하기 위하여 산출하는 금액",
      "Ȳ(Y 위에 줄) : 거래소 결제적립금",
    ],
  },
  "4a20d79bfc8288fee75730798b5c164e9c67e13aa00cce22632c0b6a79bbe6e2": table( // 코스닥시장 상장규정 부칙 — 종류주식 특례
    ["적용기간", "상장주식수", "시가총액"],
    [["2021년 9월 30일까지", "5만주", "5억원"], ["2021년 10월 1일부터 2022년 9월 30일까지", "10만주", "10억원"]]),
  "0892267f8a495e67a025f892b3d55afe989d10b6a79ee6c9f866892caa58f75d": table( // 유가증권시장 상장규정 부칙 — 종류주권 특례
    ["적용기간", "상장주식수", "상장시가총액"],
    [["2020년 10월 1일부터 2021년 9월 30일까지", "5만주", "5억원"], ["2021년 10월 1일부터 2022년 9월 30일까지", "10만주", "10억원"]]),
};

const IMG = /<img\b[^>]*\bsrc\s*=\s*["']([^"']*\/dataFile\/[^"']+)["'][^>]*>/gi;

export function pictureUrl(src) {
  try {
    const u = new URL(src.replace(/&amp;/g, "&"), BASE);
    return u.origin === "https://rule.krx.co.kr" && u.pathname.startsWith("/dataFile/") ? u.href : null;
  } catch (e) { return null; }
}

const mimeOf = (b) => {
  const h = b.subarray(0, 4).toString("latin1");
  return h === "GIF8" ? "image/gif" : h === "\x89PNG" ? "image/png" : h.startsWith("\xff\xd8") ? "image/jpeg" : null;
};

// 그림 하나 → {url, id, sha, mime, data, known} 또는 {url, error}
export function readPicture(url, buf) {
  const mime = mimeOf(buf);
  if (!mime) return { url, error: "그림 대신 다른 응답이 옴" };
  if (buf.length > MAX_BYTES) return { url, error: "그림이 큼" };
  const sha = createHash("sha256").update(buf).digest("hex");
  return { url, sha, id: sha.slice(0, 8), mime, data: buf.toString("base64"), known: TRANSCRIBED[sha] || null };
}

const memo = new Map();
async function load(url, get) {
  if (memo.has(url)) return memo.get(url);
  let p;
  try {
    const res = await get(url, { signal: AbortSignal.timeout(FETCH_MS) });
    p = res.ok ? readPicture(url, Buffer.from(await res.arrayBuffer())) : { url, error: `HTTP ${res.status}` };
  } catch (e) { p = { url, error: e.name === "TimeoutError" ? "응답 시간 초과" : e.message }; }
  if (!p.error) { if (memo.size > 40) memo.clear(); memo.set(url, p); }
  return p;
}

// 그 자리에 넣을 글. 파일 이름은 넣지 않는다 — 새 판에서 이름만 바뀐 같은 그림이 '바뀐 조문'으로 보이지 않게.
export function placeholder(p) {
  if (p.error) return `[그림 — 받지 못함(${p.error}): ${p.url} 을 열어 확인]`;
  if (p.known) return `[그림 ${p.id} — ${p.known.kind}, 원본 그림과 대조해 글로 옮김]<br>${p.known.lines.join("<br>")}<br>[그림 ${p.id} 끝]`;
  return `[그림 ${p.id} — 글로 옮긴 것이 없음: 붙인 그림을 볼 것]`;
}

// 본문 HTML의 그림 자리를 글로 바꾸고 받은 그림을 돌려준다. 그림이 없는 규정은 아무것도 하지 않는다.
export async function inlinePictures(html, get) {
  const urls = [...new Set([...html.matchAll(IMG)].map((m) => pictureUrl(m[1])).filter(Boolean))];
  if (!urls.length) return { html, pictures: [] };
  const got = new Map();
  for (const u of urls) got.set(u, await load(u, get)); // 포털이 몰린 조회를 403으로 거절하므로 한 장씩
  return {
    html: html.replace(IMG, (all, src) => { const p = got.get(pictureUrl(src)); return p ? ` <br>${placeholder(p)}<br> ` : all; }),
    pictures: [...got.values()],
  };
}

// 응답 글에 실린 그림만 골라 안내와 그림을 붙인다.
export function attachPictures(text, pictures) {
  const seen = new Set();
  const used = pictures.filter((p) => p.id && !seen.has(p.id) && text.includes(`[그림 ${p.id} —`) && seen.add(p.id));
  if (!used.length) return [{ type: "text", text }];
  const shown = used.slice(0, MAX_ATTACH), fresh = used.filter((p) => !p.known);
  const L = ["── 이 응답에 실린 그림(원문이 글이 아니라 그림인 산식·표) ──",
    ...used.map((p, i) => `그림 ${p.id}${i < MAX_ATTACH ? ` (붙인 그림 ${i + 1})` : ""}: ${p.url} — ${p.known ? "글로 옮긴 것은 이 그림 파일과 대조한 것이라 그대로 인용해도 됨" : "⚠ 글로 옮긴 것이 없음"}`),
    "표기: 분수 a/b, 아래 첨자 _, 위 첨자(거듭제곱) ^, ∑·∏_{아래}^{위}."];
  if (fresh.length) L.push("⚠ 글로 옮긴 것이 없는 그림은 붙인 그림을 직접 보고 옮기고 답변에 '그림을 보고 옮김 — 원문 대조 필요'로 밝히세요. 그림이 보이지 않으면 식·값을 추측하지 말고 위 주소를 사용자에게 알려 주세요. 예전 답변·해설서의 식으로 대신하지 마세요.");
  return [{ type: "text", text: `${text}\n\n${L.join("\n")}` }, ...shown.map((p) => ({ type: "image", data: p.data, mimeType: p.mime }))];
}
