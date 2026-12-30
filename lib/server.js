import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { RULE_LOOKUP, findRuleEntry, fetchCurrentRule, fetchRuleList, htmlToRuleText, extractArticle } from "./rule_krx_client.js";
import { articleKey, labelOf, parseRule, findArticle, fullText as ruleFullText, renderAddenda, recentAddenda, effectiveGap, headerEffective } from "./articles.js";
import { renderRevisionBlock, todayKst } from "./revisions.js";
import { isListRequest, renderRuleList } from "./coverage.js";
import { draftBlocks, renderProposals } from "./pending.js";
import { attachPictures } from "./pictures.js";
import { annexKey, parseAnnexList, referencedAnnexKeys, renderAnnex, renderAnnexList } from "./annex.js";

// 별표·별지·서식 번호가 article_no로 들어오는 경우를 감지하는 패턴.
// 조문 원문(HTML 본문)에는 별표 표 내용이 없으므로, 이 경우 조문 추출을 시도하지 않고
// 별표 목록에서 해당 항목을 찾아 PDF Vector DB 사본의 본문을 돌려준다(lib/annex.js).
// (2026-08-02 사고: "별표9"를 조문으로 찾다 실패한 결과를 "존재하지 않는다"로 오인한 적이 있다.)
// 해설은 2026-12-26부터 수집하지 않는다(사용자 결정) — 낡거나 빈 수집본으로 답하던 문제 때문에 질문할 때 바로 읽는다
const GUIDE_SITEMAP = "https://regulation.krx.co.kr/contents/COM/Sitemap.jsp";
const ANNEX_PATTERN = /별표|별지|서식|부표|첨부/;

export function buildServer(ctx = {}) {
  const gateKey = ctx.gateKey || null; // 별표 본문을 PDF Vector DB에서 가져올 때 쓰는 호출자 키
  const server = new McpServer({ name: "krx-regulation-mcp", version: "2.11.0" });

  // rule.krx.co.kr(KRX 법무포털)에서 실시간으로 조문 원문을 가져오고, 조문이 인용하는 별표를 함께 붙인다.
  // 검색/트리 API는 막혀 있어(2026.7 확인) RULE_LOOKUP 매핑표에 등록된 규정만 지원한다.
  // 별표 목록·개정일은 같은 응답 HTML에서, 별표 본문은 PDF Vector DB 사본에서 가져온다(lib/annex.js).
  server.tool(
    "get_krx_rule_fulltext",
    "상장규정·공시규정·업무규정·상장적격성 실질심사지침과 청산결제·시장감시·회원관리·분쟁조정·거래정보저장·장외파생상품 청산·금·석유·배출권·신종증권시장의 규정과 시행세칙, 공정공시·불성실공시 포상·소속부·전문평가·증거금·시장조성 지침과 기준, 한국거래소 정관의 완전한 법정 조문(제N조) 원문을 " +
      "rule.krx.co.kr(KRX 법무포털)에서 실시간으로 조회합니다. 연혁에서 조회일에 시행 중인 판을 찾아 가져오고, " +
      "응답 맨 앞 [판 확인]에 현행 차수·개정일·시행일, 최근 1년 개정, 의결됐지만 시행 전인 개정, 개정 예고를 붙입니다. " +
      "조문을 조회하면 그 조문의 시행 시기·단계 적용·경과조치를 정한 부칙도 붙입니다 — 조문에 적힌 숫자와 지금 적용되는 숫자가 다를 수 있으니 " +
      "조회일이 든 기간의 값으로 답하세요. 별표에도 그 별표의 시행일·적용 대상을 정한 부칙을 본문 앞에 붙입니다 — 별표 일부가 아직 시행 전일 수 있습니다. 의결됐지만 시행 전인 개정과 예고 중인 개정안이 있으면 '시행 전 개정안' 칸에 그 조문·별표에서 달라지는 내용·시행일·경과조치를 붙입니다 — " +
      "답변에는 늘 ①현행 기준의 답 ②개정안이 있다는 사실(의결됨/예고 중) ③현행과 달라지는 내용 ④시행일과 시행 전·후에 각각 적용되는 것을 함께 쓰세요. " +
      "해설서·책은 발간 뒤 개정을 담지 못하므로 요건·수치·절차는 이 도구로 확인하고, 답변에 현행 차수와 시행일을 적으세요. " +
      "⚠가 붙은 줄은 답변에 그대로 반영하세요. 사전에 등록된 규정명 목록에서만 조회 가능합니다 — 현행 규정 전체 이름이 필요하면 rule_name에 '규정 목록'을 넣으세요. " +
      "매매·청산·상품 제도의 해설은 이 서버에 없습니다 — 거래소 해설 사이트(" + GUIDE_SITEMAP + ")를 웹페이지 읽기 도구로 바로 읽으세요. " +
      "별표도 함께 다룹니다: ①조문을 조회하면 그 조문이 인용하는 [별표]의 제목·KRX 개정일과 본문을 " +
      "응답 끝에 붙이고, ②article_no에 '별표10'처럼 별표 번호를 넣으면 그 별표를 조회하며, " +
      "③article_no 없이 조회하면 그 규정의 별표 목록(제목·개정일)을 앞에 붙입니다. " +
      "지정·해제 시기표, 벌점 배점표, 제재금 산정기준 같은 별표는 대부분 '시행세칙'에 있으므로 " +
      "(예: 코스닥시장 상장규정 시행세칙 별표10, 코스닥시장 공시규정 시행세칙 별표1) 시행세칙을 조회하세요. " +
      "별표 본문은 KRX 법무포털의 현행 원본 파일을 그때 받아 글로 바꾼 것입니다. 원본을 읽지 못했을 때만 저장된 사본으로 대신하고 ⚠로 알립니다 — 그 경우 답변에 '저장본 기준'이라고 밝히세요. " +
      "긴 별표는 한 번에 60,000자까지 싣고 다음 위치를 알려 주니 start로 이어 읽으세요. " +
      "별지·서식(신청서 양식)은 목록만 제공합니다. " +
      "원문이 그림인 산식·표는 그림을 함께 붙이고, 그림과 대조해 옮긴 글이 있으면 그 자리에 넣습니다.",
    {
      rule_name: z.string().describe("규정명 (예: '코스닥시장 상장규정', '코스닥시장 상장규정 시행세칙'). '규정 목록'이면 거래소의 현행 규정 전체 목록"),
      article_no: z
        .string()
        .optional()
        .describe(
          "조문 번호(예: '제28조', '제47조의2') 또는 별표 번호(예: '별표10', '별표 2의2', 번호 없는 별표는 '별표'), 최근 3년 부칙은 '부칙'. " +
            "생략하면 전문과 별표 목록을 반환합니다."
        ),
      start: z.coerce
        .number()
        .int()
        .min(0)
        .optional()
        .describe("별표 이어 읽기 시작 위치(글자 수). 앞 응답이 알려 준 값을 article_no와 함께 넣습니다. 별표에만 적용됩니다."),
    },
    async ({ rule_name, article_no, start = 0 }) => {
      if (isListRequest(rule_name)) {
        try {
          return { content: [{ type: "text", text: renderRuleList(await fetchRuleList(), RULE_LOOKUP, todayKst()) }] };
        } catch (e) {
          return { isError: true, content: [{ type: "text", text: `KRX 법무포털의 규정 목록을 받지 못했습니다: ${e.message}\n새 규정·폐지 여부는 '미확인'입니다. 잠시 뒤 다시 부르세요.` }] };
        }
      }
      const entry = findRuleEntry(rule_name);

      if (!entry) {
        const text =
          `"${rule_name}"은(는) 현재 조문 원문 지원 목록에 없습니다.\n` +
          `지원 목록: ${Object.keys(RULE_LOOKUP).join(", ")}\n\n` +
          `제도 해설이 필요하면 거래소 해설 목차(${GUIDE_SITEMAP})를 웹페이지 읽기 도구로 읽어 해당 쪽을 고르세요. 해설은 요약이므로 '원문 미확인'을 밝히세요.`;
        return { content: [{ type: "text", text }] };
      }

      if (entry.unavailable) return { content: [{ type: "text", text: `「${entry.name}」은(는) 조회할 수 없습니다. ${entry.unavailable}` }] };

      if (entry.multiple) {
        const text =
          `"${rule_name}"에 해당할 수 있는 규정이 여러 건입니다. 정확한 명칭으로 다시 요청하세요:\n` +
          entry.multiple.map((e) => `- ${e.name}`).join("\n");
        return { content: [{ type: "text", text }] };
      }

      try {
        const rule = await fetchCurrentRule(entry, undefined, gateKey, article_no && ANNEX_PATTERN.test(article_no) ? annexKey(article_no) : null);
        const { html } = rule;
        const parsed = parseRule(html);
        const gap = parsed ? effectiveGap(parsed, rule.current, rule.today, headerEffective(html)) : "";
        const check = (entry.asked
          ? `⚠ "${entry.asked}"은(는) 지원 목록에 없는 이름이라 이름이 가장 가까운 「${entry.name}」을 조회했습니다. 물은 규정과 다르면 이 내용을 그 규정의 것으로 쓰지 말고 '원문 미확인'으로 밝히세요.\n\n` : "") + renderRevisionBlock(rule) + (gap ? `\n${gap}` : "");
        const fullText = parsed ? ruleFullText(parsed) : htmlToRuleText(html);
        const annexes = parseAnnexList(html);
        rule.annexes = annexes;
        const annexAddenda = (a) => (!a.key || a.deleted ? "" : parsed ? renderAddenda(parsed, a.key, rule.today, entry.name)
          : "⚠ 포털의 조문 표시를 읽지 못해 이 별표의 시행일을 따로 정한 부칙이 있는지 확인하지 못했습니다. 답변에 '부칙 미확인'으로 밝히세요.");
        const proposals = (target) => { const t = renderProposals(rule, parsed, target, entry.name); return t ? `\n\n${t}` : ""; };
        const src = `rule.krx.co.kr bookid=${rule.bookid} 실시간 조회`;

        // ② 별표·별지·서식 번호를 받은 경우
        if (article_no && ANNEX_PATTERN.test(article_no)) {
          const key = annexKey(article_no);
          const annex = key ? annexes.find((a) => a.key === key) : null;
          if (!annex) {
            const list = renderAnnexList(annexes);
            return {
              content: [
                {
                  type: "text",
                  text:
                    `[${entry.name}]에서 "${article_no}"를 찾지 못했습니다. ` +
                    (key
                      ? "번호를 확인하세요. 별표는 대부분 시행세칙에 있습니다."
                      : "별지·서식(신청서 양식)은 목록만 제공합니다.") +
                    (list ? `\n\n${list}` : "\n\n이 규정에는 KRX 법무포털에 등록된 별표가 없습니다."),
                },
              ],
            };
          }
          const block = await renderAnnex(gateKey, entry.name, annex, rule.readAnnex, true, annexAddenda(annex), start);
          // 이어 읽기에는 판 확인의 앞 두 줄(조회일·현행 차수)만 붙인다 — 예고·개정안·부칙은 앞 응답에 있다
          if (start) return { content: attachPictures(`[${entry.name}] ${annex.kind} (${src})\n\n${renderRevisionBlock(rule).split("\n").slice(0, 2).join("\n")}\n\n${block}`, rule.pictures) };
          return { content: attachPictures(`[${entry.name}] ${annex.kind} (${src})\n\n${check}\n\n${block}${proposals({ annex: annex.kind.replace(/\s/g, "") })}`, rule.pictures) };
        }

        // ① 조문 조회 — 인용된 별표를 뒤에 붙인다(최대 3건)
        if (article_no) {
          if (parsed && /^\s*부\s*칙/.test(article_no)) {
            return {
              content: attachPictures(`[${entry.name}] 최근 3년 부칙 (${src})\n\n${check}\n\n${recentAddenda(parsed, rule.today)}${proposals({})}`, rule.pictures),
            };
          }
          const artKey = articleKey(article_no);
          let article = null, addenda = "";
          if (parsed) {
            article = (artKey && findArticle(parsed, artKey)?.text) || null;
            if (article) addenda = renderAddenda(parsed, artKey, rule.today, entry.name);
          } else {
            article = extractArticle(fullText, article_no);
            if (article) article = "⚠ 포털의 조문 표시를 읽지 못해 글자 모양으로 잘랐습니다. 조문이 중간에서 끊겼을 수 있으니 답변에 밝히세요.\n\n" + article;
          }
          if (article) {
            const keys = referencedAnnexKeys(article, annexes).slice(0, 3);
            const found = keys.map((k) => annexes.find((a) => a.key === k)).filter(Boolean);
            const blocks = await Promise.all(found.map((a) => renderAnnex(gateKey, entry.name, a, rule.readAnnex, false, annexAddenda(a))));
            const missing = keys.filter((k) => !annexes.some((a) => a.key === k));
            let tail = (addenda ? `\n\n${addenda}` : "") + proposals({ key: artKey });
            if (blocks.length) tail += `\n\n── 이 조문이 인용하는 별표 ──\n\n${blocks.join("\n\n")}`;
            if (missing.length)
              tail +=
                `\n\n(조문이 인용한 ${missing.join(", ")}은(는) 이 규정의 별표 목록에 없습니다. ` +
                `다른 규정(주로 시행세칙)의 별표일 수 있습니다.)`;
            return {
              content: attachPictures(`[${entry.name}] ${article_no} (${src})\n\n${check}\n\n${article}${tail}`, rule.pictures),
            };
          }
          // 현행에 없는 조문이 시행 전 개정안으로 새로 생기는 경우
          const upcoming = artKey && (rule.decided.some((d) => d.rule && findArticle(d.rule, artKey)) || rule.drafts.some((n) => n.draft && draftBlocks(n.draft, artKey).length));
          // 조문을 못 찾으면 이 규정의 조문 범위를 알려 준다.
          return {
            content: attachPictures(
                  `[${entry.name}]에서 "${article_no}"를 ${upcoming ? "현행 규정에서 찾지 못했습니다. 시행 전 개정안에는 있습니다" : "찾지 못했습니다"}.\n\n${check}${upcoming ? proposals({ key: artKey }) : ""}\n\n` +
                  (parsed
                    ? `이 규정의 조문은 ${labelOf(parsed.articles[0].key)}부터 ${labelOf(parsed.articles.at(-1).key)}까지 ${parsed.articles.length}개입니다. 번호를 확인하거나 시행세칙을 조회하세요.`
                    : fullText.slice(0, 2000)), rule.pictures),
          };
        }

        // ③ 전문 조회 — 별표 목록을 앞에 붙인다
        const list = renderAnnexList(annexes);
        return {
          content: attachPictures(`[${entry.name}] 전문 (${src})\n\n${check}\n\n${proposals({}).trim()}${rule.decided.length || rule.drafts.length ? "\n\n" : ""}${list ? `${list}\n\n` : ""}${fullText}`, rule.pictures),
        };
      } catch (e) {
        return {
          content: [
            {
              type: "text",
              text: `rule.krx.co.kr 실시간 조회 중 오류가 발생했습니다: ${e.message}\n` +
                `잠시 후 다시 시도하고, 계속 실패하면 거래소 해설서 저장소(krx_listing_disclosure)나 거래소 해설 사이트로 확인하되 '원문 미확인'을 밝히세요.`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  return server;
}

