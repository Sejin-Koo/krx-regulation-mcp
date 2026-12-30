// 별표(첨부) 지원 — 조문 원문과 함께 별표 목록·본문을 돌려주기 위한 모듈
//
// 1) 목록: rule.krx.co.kr regulationViewPop.do 응답 HTML의 "별표 및 서식"(#byullist)을 파싱한다.
//    조문 원문을 가져올 때 이미 받는 HTML이므로 추가 요청이 없다. 제목과 KRX가 표기한
//    개정일이 여기서 나온다(실시간 = 현행 기준).
// 2) 본문: 포털의 원본 파일(HWP)을 그때 받아 글로 바꾼다(2026-12-26 — 사본만 쓰던 때는 상장·공시 시행세칙 별표 38건 중
//    19건이 사본 없음, 5건이 개정일 다름이었다). 원본을 못 읽을 때만 PDF Vector DB MCP 서버의
//    krx_listing_disclosure 컬렉션에 저장된 사본을 get_chunk_text로 가져온다. PDF Vector DB 쪽에
//    이 서버 전용 범위 제한 키(환경변수 PDF_DB_SERVICE_KEY — 그 서버의 MCP_SCOPED_KEYS에
//    krx_listing_disclosure 만 허용으로 등록)를 쓴다. 그래서 중계 서버처럼 PDF Vector DB 게이트에
//    없는 호출자도 별표 본문을 받을 수 있고, 이 키로는 다른 컬렉션(사내규정·도서)은 열리지 않는다.
//    전용 키가 없으면 종전처럼 호출자의 게이트키를 그대로 넘긴다.
// 3) 사본을 쓸 때는 두 출처의 개정일 표기를 비교해 다르면 응답에 밝힌다. 저장본이 낡았을 수 있기 때문이다.

import { BARE_ANNEX } from "./articles.js";

const PDF_DB_ENDPOINT =
  process.env.PDF_DB_MCP_ENDPOINT || "https://pdf-vector-db-mcp.vercel.app/api/mcp";
const COLLECTION = "krx_listing_disclosure";
const MAX_ANNEX_CHARS = 20000; // 조문 뒤에 붙는 별표 1건당 본문 상한
export const MAX_SINGLE_CHARS = 60000; // 별표 번호로 조회할 때 한 번에 싣는 상한(넘으면 start로 이어 읽는다)
const MAX_CHUNKS = 15; // 별표 1건당 청크 상한

const normalize = (s) => (s ? s.replace(/\s+/g, "").replace(/\u3000/g, "") : "");

const decode = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

// "별표 10" / "별표10" / "[별표 2의2]" → "별표10" / "별표2의2". 별표가 아니면 null.
export function annexKey(s) {
  // 별표가 하나뿐인 규정은 번호 없이 "[별표]"로만 적는다(회원관리규정 시행세칙·배출권 거래시장 운영규정 시행세칙)
  if (/^\s*\[?\s*별표\s*\]?\s*$/.test(s || "")) return "별표";
  const m = (s || "").match(/별표\s*(\d+)(?:\s*의\s*(\d+))?/);
  if (!m) return null;
  return m[2] ? `별표${m[1]}의${m[2]}` : `별표${m[1]}`;
}

// regulationViewPop.do HTML → [{kind, key, title, revisions, deleted}]
// 별표 항목은 두 곳에 있다(2026-09 실측). 본문 끝의 <p class="byulText">에는 개정일 표기가
// 붙어 있고, "별표 및 서식" 목록(#byullist)의 <p class="attachText">에는 제목만 있으며 삭제된
// 별표도 이쪽에만 나온다. 둘을 합치되 개정일이 있는 쪽을 우선한다.
export function parseAnnexList(html) {
  const byKind = new Map();
  const re = /<p class="(byulText|attachText)">([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    // 원본 파일: downFile('규정명'+'_'+'102차'+'_'+'제목.hwp','210184090.hwp','ATTACH')
    const f = m[2].match(/downFile(?:View)?\(([\s\S]*?),\s*'([^']*)'\s*,\s*'([^']*)'\s*\)/);
    const label = decode(m[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    const head = label.match(/^\[([^\]]+)\]\s*(.*)$/);
    if (!head) continue;
    const kind = head[1].replace(/\s+/g, "");
    const rest = head[2];
    // 개정일이 "<신설 …, 개정 …> <개정 …>"처럼 나뉘어 있기도 하다 — 끝의 묶음을 모두 모은다
    const tail = rest.match(/(?:<[^<>]*>\s*)+$/);
    const title = (tail ? rest.slice(0, tail.index) : rest).trim();
    const rev = tail ? [...tail[0].matchAll(/<([^<>]*)>/g)].map((x) => x[1].trim()).join(", ") : "";
    const item = {
      kind,
      key: annexKey(kind),
      title,
      revisions: rev,
      deleted: /^삭제/.test(title),
      file: f ? { name: decode(f[1].replace(/'\s*\+\s*'/g, "").replace(/'/g, "").trim()), server: f[2], folder: f[3] } : null,
    };
    const prev = byKind.get(kind);
    if (!prev || (!prev.revisions && item.revisions)) byKind.set(kind, item);
  }
  return [...byKind.values()];
}

// 조문 본문에서 인용된 별표 키를 순서대로(중복 없이) 뽑는다.
// annexes를 주면 그 규정의 별표가 번호 없는 하나일 때 "별표에서 정하는"도 인용으로 본다.
export function referencedAnnexKeys(text, annexes = []) {
  const keys = annexes.some((a) => a.key === "별표") && BARE_ANNEX.test(text || "") ? ["별표"] : [];
  const re = /별표\s*\d+(?:\s*의\s*\d+)?/g;
  let m;
  while ((m = re.exec(text || "")) !== null) {
    const k = annexKey(m[0]);
    if (k && !keys.includes(k)) keys.push(k);
  }
  return keys;
}

// "2025.11.21." / "2025. 11. 24" → "2025.11.21" 형태의 집합
function dateSet(s) {
  const set = new Set();
  const re = /(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})/g;
  let m;
  while ((m = re.exec(s || "")) !== null) set.add(`${m[1]}.${Number(m[2])}.${Number(m[3])}`);
  return set;
}

export function compareRevisions(live, stored) {
  const a = dateSet(live);
  const b = dateSet(stored);
  if (a.size === 0 || b.size === 0) return null;
  const onlyLive = [...a].filter((d) => !b.has(d));
  const onlyStored = [...b].filter((d) => !a.has(d));
  if (!onlyLive.length && !onlyStored.length) return null;
  return { onlyLive, onlyStored };
}

async function mcpCall(callerKey, name, args) {
  const gateKey = process.env.PDF_DB_SERVICE_KEY || callerKey;
  const url = gateKey ? `${PDF_DB_ENDPOINT}?k=${encodeURIComponent(gateKey)}` : PDF_DB_ENDPOINT;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  if (!res.ok) throw new Error(`PDF Vector DB 응답 오류: HTTP ${res.status}`);
  const raw = await res.text();
  let json = null;
  const t = raw.trim();
  if (t.startsWith("{")) {
    json = JSON.parse(t);
  } else {
    const line = raw.split("\n").reverse().find((l) => l.startsWith("data:"));
    if (line) json = JSON.parse(line.slice(5));
  }
  if (!json) throw new Error("PDF Vector DB 응답이 비어 있음");
  if (json.error) throw new Error(`PDF Vector DB 오류: ${json.error.message}`);
  return ((json.result && json.result.content) || []).map((c) => c.text || "").join("\n");
}

// get_chunk_text 응답 → [{title, index, text}]
function parseChunks(text) {
  const out = [];
  for (const part of text.split(/\n─{4,}\n?/)) {
    const m = part.match(/■ (.+?) p\.[^\n]*\(chunk_index (\d+),[^\n]*\)\n\n([\s\S]*)$/);
    if (m) out.push({ title: m[1].trim(), index: Number(m[2]), text: m[3].trim() });
  }
  return out;
}

// 문서명이 "<규정명> <별표키> ..." 인지 (규정명 뒤에 바로 그 별표가 와야 한다 —
// "코스닥시장 상장규정"이 "코스닥시장 상장규정 시행세칙"에, "별표1"이 "별표10"에 걸리지 않게)
function titleMatches(title, ruleName, key) {
  const t = normalize(title);
  const r = normalize(ruleName);
  if (!t.startsWith(r)) return false;
  const rest = t.slice(r.length);
  if (!rest.startsWith(key)) return false;
  const next = rest.slice(key.length);
  return !/^(\d|의)/.test(next);
}

// 벡터DB 사본에서 별표 본문을 가져온다. 못 찾으면 null.
export async function fetchAnnexFromDb(gateKey, ruleName, key) {
  const first = parseChunks(
    await mcpCall(gateKey, "get_chunk_text", {
      collection: COLLECTION,
      doc_title: `${ruleName} ${key}`,
      chunk_index: 0,
      limit: 20,
    })
  ).filter((c) => titleMatches(c.title, ruleName, key));
  if (!first.length) return null;
  const title = first[0].title;

  const list = await mcpCall(gateKey, "get_chunk_text", { collection: COLLECTION, doc_title: title, limit: 20 });
  const idx = [...new Set([...list.matchAll(/chunk_index (\d+)/g)].map((x) => Number(x[1])))]
    .filter((i) => i > 0)
    .sort((a, b) => a - b)
    .slice(0, MAX_CHUNKS - 1);

  const rest = await Promise.all(
    idx.map((i) =>
      mcpCall(gateKey, "get_chunk_text", { collection: COLLECTION, doc_title: title, chunk_index: i, limit: 5 })
        .then((t) => parseChunks(t).find((c) => c.title === title) || null)
        .catch(() => null)
    )
  );
  const chunks = [first[0], ...rest.filter(Boolean)].sort((a, b) => a.index - b.index);
  let body = chunks.map((c) => c.text).join("\n\n");
  const truncated = body.length > MAX_ANNEX_CHARS;
  if (truncated) body = body.slice(0, MAX_ANNEX_CHARS);
  const head = chunks[0].text.match(/<([^<>]*개정[^<>]*)>/);
  return {
    title,
    body,
    truncated,
    storedRevisions: head ? head[1].trim() : "",
    missingChunks: idx.length - rest.filter(Boolean).length,
  };
}

// 별표 1건을 응답용 텍스트 블록으로 만든다.
// 한글 표를 바꾼 글의 겉모양 정리: 문서 정보 머리를 떼고, 큰 칸 속에 든 표('\\|' 칸, ' / ' 줄)를 줄마다 푼다.
export function annexBody(text) {
  return text.replace(/^\[문서 정보[\s\S]*?\n\n/, "").replace(/\\\|/g, "|")
    .replace(/\|\s*\/\s*(?=\|)/g, "|\n").replace(/\|\s\/\s(?=[^|])/g, "|\n").replace(/\s\/\s(?=\|\s*\S)/g, "\n")
    .split("\n").flatMap((l) => (/^\s*\|/.test(l) ? [l] : l.split(/\s\/\s/))).map((l) => l.trimEnd()).join("\n").trim();
}

// 본문을 start부터 max자 안에서 줄 끝에 맞춰 자른다 → {text, end, total}. 표의 행 중간에서 끊지 않기 위함
export function sliceBody(body, start, max) {
  let end = Math.min(body.length, start + max);
  if (end < body.length) {
    const nl = body.lastIndexOf("\n", end - 1) + 1;
    if (nl > start + max * 0.8) end = nl;
  }
  return { text: body.slice(start, end), end, total: body.length };
}

// start > 0 = 앞 응답에 이어 읽기. 부칙은 앞 응답에 실었으므로 되풀이하지 않는다.
// addenda = 이 별표의 시행일·적용례를 정한 부칙(lib/articles.js renderAddenda)
// readOriginal(annex) → 원본 글(없으면 사본만 쓴다). single = 별표 번호로 직접 조회한 경우
export async function renderAnnex(gateKey, ruleName, annex, readOriginal = null, single = false, addenda = "", start = 0) {
  const lines = [`■ [${annex.kind}] ${annex.title}`];
  lines.push(`· KRX 법무포털 목록(실시간, 현행 기준) 개정 표기: ${annex.revisions || "(표기 없음)"}`);
  if (annex.deleted) {
    lines.push("· 삭제된 별표입니다.");
    return lines.join("\n");
  }
  // 부칙은 본문 앞에 둔다 — 별표가 길어 뒤가 잘려도 시행일·적용 대상은 남는다
  if (addenda && !start) lines.push("", addenda, "", "── 별표 본문 ──");
  if (readOriginal) {
    try {
      const body = annexBody(await readOriginal(annex));
      if (body.length < 20) throw new Error("원본 글이 비어 있음");
      if (start >= body.length) {
        lines.push(`· start=${start}은(는) 본문 끝을 넘습니다. 전체 ${body.length}자이니 그보다 작은 값으로 부르세요.`);
        return lines.join("\n");
      }
      const part = sliceBody(body, start, single ? MAX_SINGLE_CHARS : MAX_ANNEX_CHARS);
      lines.push("· 본문 출처: KRX 법무포털의 현행 별표 원본 파일(조회 때 받아 글로 바꿈)");
      if (start) lines.push(`· 이어 읽기: 전체 ${part.total}자 중 ${start}자부터입니다. 표가 이어지면 머리행은 앞 응답에 있습니다.`);
      const more = part.end < part.total;
      if (more && !single) lines.push(`· ⚠ 본문 ${part.total}자 중 ${part.end}자까지만 실었습니다. 전부 보려면 article_no="${annex.kind}"로 다시 부르세요.`);
      if (more && single) lines.push(`· ⚠ 본문 ${part.total}자 중 ${part.end}자까지 실었습니다. 찾는 내용이 없으면 article_no="${annex.kind}", start=${part.end}으로 이어 읽으세요. 끝까지 읽기 전에는 '별표에 없음'으로 쓰지 마세요.`);
      lines.push("", part.text);
      if (more && single) lines.push("", `…(전체 ${part.total}자 중 ${part.end}자까지. 이어 읽기: article_no="${annex.kind}", start=${part.end})`);
      return lines.join("\n");
    } catch (e) {
      // 저장본은 글자 위치가 원본과 달라 이어 붙이면 내용이 빠지거나 겹친다
      if (start) {
        lines.push(`· ⚠ 별표 원본을 읽지 못해(${e.message}) 이어 읽지 못했습니다. 잠시 후 같은 start로 다시 부르고, 계속 실패하면 '별표 ${start}자 이후 미확인'으로 밝히세요.`);
        return lines.join("\n");
      }
      lines.push(`· ⚠ 별표 원본을 읽지 못해(${e.message}) 저장된 사본으로 대신합니다. 답변에 '저장본 기준'이라고 밝히세요.`);
    }
  }
  const call = `get_chunk_text(collection="${COLLECTION}", doc_title="${ruleName} ${annex.key}")`;
  try {
    const got = await fetchAnnexFromDb(gateKey, ruleName, annex.key);
    if (!got) {
      lines.push(`· 본문: PDF Vector DB(${COLLECTION})에 이 별표의 사본도 없습니다. 원문은 rule.krx.co.kr에서 확인하세요.`);
      return lines.join("\n");
    }
    lines.push(`· 본문 출처: PDF Vector DB ${COLLECTION} 「${got.title}」 (저장본 개정 표기: ${got.storedRevisions || "없음"})`);
    const diff = compareRevisions(annex.revisions, got.storedRevisions);
    if (diff) {
      lines.push(
        `· ⚠ 개정일 표기가 다릅니다 — KRX 목록에만 있음: ${diff.onlyLive.join(", ") || "없음"} / 저장본에만 있음: ${
          diff.onlyStored.join(", ") || "없음"
        }. KRX 목록이 현행 기준이며, KRX 목록에만 있는 개정이 있으면 저장본이 그 개정을 반영하지 못했을 수 있습니다.`
      );
    }
    if (got.missingChunks > 0) lines.push(`· ⚠ 본문 청크 ${got.missingChunks}개를 가져오지 못했습니다. 필요하면 ${call}로 확인하세요.`);
    if (got.truncated) lines.push(`· ⚠ 본문이 길어 ${MAX_ANNEX_CHARS}자에서 잘랐습니다. 나머지는 ${call}로 확인하세요.`);
    lines.push("", got.body);
  } catch (e) {
    lines.push(`· 본문: PDF Vector DB 조회 실패(${e.message}). 다음으로 직접 조회하세요: ${call}`);
  }
  return lines.join("\n");
}

// 별표 목록 요약(본문 없이)
export function renderAnnexList(annexes) {
  const items = annexes.filter((a) => a.key);
  if (!items.length) return "";
  return (
    "[이 규정의 별표 목록 — KRX 법무포털 실시간]\n" +
    items.map((a) => `- [${a.kind}] ${a.title}${a.revisions ? ` <${a.revisions}>` : ""}`).join("\n") +
    `\n(별표 본문이 필요하면 article_no에 "${items[0].key === "별표" ? "별표" : "별표N"}"을 넣어 다시 호출하세요.)`
  );
}
