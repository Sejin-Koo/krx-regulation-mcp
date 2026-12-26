# KRX Regulation MCP Server

KRX(한국거래소) 상장규정·공시규정·업무규정·상장적격성 실질심사지침의 **조문 원문과 별표**를
조회하는 MCP 서버입니다.

> 제도 해설·상장요건표는 2026-12-26부터 수집·검색하지 않습니다(사용자 결정). 거래소가 수집을 막은 날 낡거나 빈 자료로
> 답하는 문제가 있었고, 탭으로 나뉜 쪽은 내용이 수집되지 않았습니다. 해설은 질문할 때 웹 읽기 서버(`fetch_page`)로
> `https://regulation.krx.co.kr/contents/COM/Sitemap.jsp` 목차에서 쪽을 골라 바로 읽고, 공시·상장 해설서는
> PDF 저장소(`krx_listing_disclosure`)에서 찾습니다. 옛 수집 코드·자료는 git 이력(`88a4df2` 이전)에 있습니다.

데이터 출처는 다음과 같습니다.

| 층 | 출처 | 방식 | 최신성 |
|---|---|---|---|
| 조문 원문 | `rule.krx.co.kr` (KRX 법무포털) | 호출할 때마다 실시간 조회 | 조회일에 시행 중인 판(연혁에서 찾음) |
| 시행 전 개정·개정 예고(달라지는 내용·시행일) | 시행 전 판의 확정 조문 + 포털 예고 게시판의 첨부 | 조문과 함께 실시간 조회 | 항상 최신 |
| 별표 목록·개정일 | 같은 조문 응답 HTML | 조문과 함께 실시간 파싱(추가 요청 없음) | 항상 최신 |
| 별표 본문 | KRX 법무포털의 별표 원본 파일(HWP) | 호출 시 내려받아 `web-reader-mcp` 변환 입구로 글 변환 | 항상 최신(실패 때만 `krx_listing_disclosure` 저장본, ⚠ 표시) |

## 데이터 획득 방식 — 공식 API가 아니라 스크래핑

KRX는 규정 조문에 대한 공식 Open API를 제공하지 않습니다. 이 서버는
사이트가 브라우저에 내려주는 내용을 직접 가져옵니다. 발급받을 인증키가 없는 대신,
**원본 사이트가 개편되면 사전 공지 없이 동작이 깨질 수 있습니다.**

### 조문 원문 (`lib/rule_krx_client.js`)

1. `https://rule.krx.co.kr/`에 접속해 세션 쿠키와 CSRF 토큰(`_csrf`)을 받습니다.
2. 그 토큰으로 `/out/regulation/regulationViewPop.do`에 `bookid`를 POST합니다.
   거래소는 개정마다 새 `bookid`를 붙이므로, 응답에 함께 오는 연혁에서 **조회일에 시행 중인 가장 높은 차수**를 찾아
   그 판이 아니면 다시 엽니다(`lib/revisions.js`). 2.0.0까지는 등록한 `bookid`만 열어 개정 뒤에도 옛 판을 돌려줬습니다.
3. 돌아온 HTML에서 스크립트·태그를 걷어내고, 본칙 `제1조(…)`부터 본문 텍스트를 반환합니다.

사이트의 검색(`outsearch.do`)과 트리 브라우징(`getTreeNode.do`)은 세션·JS 상태 의존이 커서
순수 HTTP로 재현되지 않습니다(2026.7 확인). 그래서 **규정마다 아무 판의 `bookid` 하나를 `RULE_LOOKUP` 매핑표에 등록하는 구조**이며, 매핑표에 없는 규정은
조문 원문을 조회할 수 없습니다. 개정될 때마다 번호를 바꿀 필요는 없습니다.

포털이 산식·표를 글이 아니라 그림(GIF)으로만 실은 곳이 있습니다(파생상품시장 업무규정 시행세칙 제20조의9·제25조의5, 코스닥·유가증권 상장규정 2020년 부칙).
`lib/pictures.js`가 그림을 받아 응답에 붙이고, 그림과 대조해 옮긴 글(`TRANSCRIBED`)이 있으면 그 자리에 넣습니다. 글은 파일 이름이 아니라
내용의 SHA-256으로 찾으므로, 거래소가 그림을 바꾸면 옛 글은 나오지 않고 새 그림과 "⚠ 글로 옮긴 것이 없음"만 나갑니다. 그 표시가 보이면
그림을 눈으로 보고 옮겨 새 해시로 더합니다.

조문은 포털이 조문마다 붙인 표시(`<a name="bon153">`)로 자릅니다(`lib/articles.js`). "제N조(" 글자 모양으로
자르면 본문 속 인용에서 조문이 끊깁니다. 표시를 읽지 못하면 옛 방식으로 자르고 ⚠를 붙입니다.

조문을 조회하면 그 조문을 언급하는 부칙(최근 3년 또는 진행 중인 것)도 붙습니다. 본문에 적힌 숫자와 지금 적용되는
숫자가 다른 경우가 있기 때문입니다(예: 단계 적용 표). `article_no: "부칙"`이면 최근 3년 부칙만 보여 줍니다.

## 제공 도구 (1개)

| 도구 | 기능 |
|---|---|
| `get_krx_rule_fulltext` | `rule_name`(+선택 `article_no`)으로 조문 원문 실시간 조회. 전문 조회 때 맨 앞에 "제N차 일부개정 YYYY.MM.DD". 조문이 인용한 별표를 뒤에 붙이고, `article_no`에 "별표10"을 넣으면 그 별표를 조회 |

## 알려진 제약

- **별표 본문은 KRX 법무포털의 원본 파일(HWP)을 그때 받아 글로 바꿉니다**(2.4.0). 원본을 못 읽으면 `krx_listing_disclosure`
  저장본으로 대신하고 ⚠를 붙입니다. 의결된 시행 전 개정이 별표를 바꾸면 현행 원본과 시행 전 원본을 비교해 달라지는 칸을 보여 줍니다.
  첨부는 한 세션에서 한 건씩 차례로 받습니다(동시에 받으면 파일 대신 안내 화면이 옴).
- **별지·서식(신청서 양식)은 목록만 제공합니다.**
- **이름이 정확히 같지 않으면 가장 가까운 규정을 조회하고 그 사실을 응답 첫머리에 ⚠로 알린다**(2.5.0).
- **의견수렴 기한이 지난 예고는 이미 의결됐을 수 있다.** 포털 게시가 늦을 때가 있어(2026-12-26 파생상품시장 업무규정 시행세칙 규정 제2525호 1건 확인) 웹에서 확정 개정문을 찾으라고 안내한다(2.5.0).
- 포털이 403·429·5xx를 주면 1.5초·4초 뒤 다시 부른다(2.5.0).
- **`RULE_LOOKUP`에 없는 규정은 조문 원문 미지원.** 이 경우 거래소 해설 목차 주소를 안내합니다.
- **시행 전 개정안을 현행 조문과 늘 함께 준다**(2.3.0, `lib/pending.js`). 의결된 개정은 포털이 주는 시행 전 판의 확정 조문
  (`regulationViewPop.do`에 `oldyn=N`)을 현행과 줄 단위로 비교하고, 의결 전 예고는 첨부의 개정안(PDF·HWP)에서 그 조문을 고치는
  문장·시행일·관련 부칙을 뽑는다. 현행 판 개정일(시행 전 판이 있으면 그 개정일) 뒤에 올라온 예고만 읽는다.
- 첨부는 `web-reader-mcp`의 `/api/convert`가 글로 바꾼다(호출자의 게이트키를 `X-Gate-Key`로 전달). 글자 정보가 없는 PDF는
  글자 인식 글이라 '원문 대조 필요'를 붙인다. 첨부·예고 목록을 못 읽으면 '바뀌지 않음'·'없음'이 아니라 '미확인'으로 표시한다.
- **`law.krx.co.kr`은 공식 폐지되어 사용하지 않습니다.** 조문 원문의 유효한 출처는
  `rule.krx.co.kr`뿐입니다.
- KRX **시세** 데이터(`data-dbg.krx.co.kr`)는 별개의 공식 API입니다. 인증키(AUTH_KEY)는 이미 발급받아
  별도로 보관하고 있으며, 이 서버는 시세 API를 사용하지 않습니다.

## 별표 조회 (`lib/annex.js`)

| 호출 | 결과 |
|---|---|
| `article_no: "제58조"` | 조문 원문 + 그 조문이 인용한 별표(최대 3건)의 제목·개정일·본문 |
| `article_no: "별표10"` | 그 별표의 제목·개정일·관련 부칙(시행일·적용례)·본문 |
| `article_no` 생략 | 전문 앞에 그 규정의 별표 목록(제목·개정일) |

- 지정·해제 시기표, 벌점 배점표, 제재금 산정기준 같은 별표는 대부분 **시행세칙**에 있습니다
  (예: 코스닥시장 상장규정 시행세칙 별표10, 코스닥시장 공시규정 시행세칙 별표1).
- 별표만(또는 별표의 한 항목만) 시행일·적용 대상이 다른 개정이 있어, 그 별표를 언급한 부칙을 본문 앞에 붙입니다(2.4.5).
  조문 뒤에 붙는 별표도 같습니다. "별표 6부터 별표 10까지", "별표 제2의2" 같은 표기도 찾습니다.
- 별표 목록과 KRX 개정일은 조문을 가져올 때 받는 같은 HTML에서 뽑습니다. 본문 끝의
  `p.byulText`에 개정일이 붙어 있고, "별표 및 서식" 목록의 `p.attachText`에는 제목만 있습니다.
- 원본을 못 읽을 때의 저장본은 PDF Vector DB MCP 서버의 `get_chunk_text`로 가져옵니다. 이때 **호출자가 이 서버에 쓴
  게이트키를 그대로 전달**하므로 별도 환경변수가 필요 없습니다. 그 키가 PDF Vector DB 서버에
  등록돼 있지 않으면 본문 대신 직접 조회할 호출 예시를 안내합니다. 엔드포인트를 바꾸려면
  `PDF_DB_MCP_ENDPOINT` 환경변수를 씁니다.
- 문서명 대조는 "규정명 바로 뒤에 그 별표 번호"로 합니다. 그래서 "코스닥시장 상장규정"이
  시행세칙 문서에, "별표1"이 "별표10"에 걸리지 않습니다.

## 새 규정 추가 (수작업)

1. 브라우저(클라우드 브라우저는 포털이 403으로 거절)로 `rule.krx.co.kr`를 열고, 추가할 규정을 인용하는 등록 규정의 본문에서
   `<a class="lawlk" href="javascript:onclick=link('<bookid>','bon1')">규정명</a>` 링크를 찾습니다. 시행세칙 제1조에는 본규정이 걸려 있습니다.
   첫 화면 '최근개정 규정'의 `goView('<bookid>')`에도 있습니다.
2. 둘 다 없으면 KRX규정 메뉴에서 규정을 클릭하고 F12 개발자도구 Network 탭의 `regulationViewPop.do` 요청에서 `bookid` 확인.
   찾은 번호는 한 번 열어 연혁의 규정명이 맞는지 봅니다.
3. `lib/rule_krx_client.js`의 `RULE_LOOKUP`에 `"규정명": { bookid: "…", market: "…" }` 추가
4. `main`에 push → Vercel 자동 재배포

사이트의 검색·트리 API는 자동화되지 않습니다.

## 접근 게이트

엔드포인트 주소만으로 누구나 호출하는 것을 막기 위해, 호출자는 발급받은 게이트키를
쿼리스트링으로 전달합니다.

```
https://krx-regulation-mcp.vercel.app/api/mcp?k=<발급키>
```

| 환경변수 | 의미 |
|---|---|
| `MCP_GATE_KEYS` | 허용 키 목록(쉼표 구분). **비어 있으면 게이트 비활성**(모두 통과) |
| `MCP_GATE_MODE` | `enforce`면 키가 없거나 목록에 없을 때 401 차단. 그 밖(기본 `observe`)이면 통과시키되 로그만 남김 |

로그에는 키 전문 대신 발급 대상 식별자만 남습니다. 키 값은 이 저장소에 두지 않으며,
발급·차단 절차는 별도 운영 문서에서 관리합니다.

## 직접 호출 (curl)

StreamableHTTP 규격상 `Accept: application/json, text/event-stream` 헤더가 필수입니다
(없으면 `Not Acceptable`). 응답은 `event: message` / `data: {...}` 형태의 SSE이며,
`data:` 뒤의 JSON이 실제 결과입니다.

```bash
# 도구 목록
curl -X POST "https://krx-regulation-mcp.vercel.app/api/mcp?k=<발급키>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# 조문 원문 실시간 조회
curl -X POST "https://krx-regulation-mcp.vercel.app/api/mcp?k=<발급키>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_krx_rule_fulltext","arguments":{"rule_name":"코스닥시장 상장규정","article_no":"제28조"}}}'
```

claude.ai에서는 설정 > 커넥터에 게이트키가 포함된 위 주소를 커스텀 MCP 서버로 등록해 사용합니다.

## 배포

GitHub `main` 브랜치에 push하면 Vercel이 자동 재배포합니다. 로컬 PC 상태와 무관하게
GitHub·Vercel 클라우드에서 동작합니다. `vercel.json`은 최대 실행시간을
30초로 설정합니다.

## 로컬 테스트

```bash
npm install
npm run dev:test
```

`npm test`는 네트워크 없이 최신 판 선택·경고 문구를 시험하고(`scripts/test_revisions.js`), 조문 자르기와 관련 부칙 표시를 시험합니다(`scripts/test_articles.js`). 그림 처리는 `scripts/test_pictures.js`가 봅니다.

인메모리 트랜스포트로 클라이언트-서버 통신을 시뮬레이션해 `tools/list`와
`get_krx_rule_fulltext`(실제 rule.krx.co.kr 호출) 동작을 확인합니다.

## 프로젝트 구조

```
krx-regulation-mcp/
├── api/mcp.js                   # Vercel 서버리스 엔드포인트 (접근 게이트 포함)
├── lib/
│   ├── server.js                # MCP 서버 본체 (도구 1개)
│   ├── rule_krx_client.js       # rule.krx.co.kr 실시간 조문 조회 + RULE_LOOKUP 매핑표
│   ├── pending.js               # 시행 전 개정안 비교(확정 조문·예고 첨부)
│   ├── revisions.js             # 현행 판 선택, 시행 전 개정·개정 예고 표시
│   └── annex.js                 # 별표 목록 파싱 + PDF Vector DB 사본 조회
├── scripts/local_test.js        # 로컬 검증 스크립트
├── scripts/test_revisions.js    # 최신 판 선택 시험(네트워크 없음)
├── vercel.json
└── package.json
```
