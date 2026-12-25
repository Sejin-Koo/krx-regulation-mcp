#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""제도 해설(regulation.krx.co.kr)을 4주마다 Nimble로 받는다 — 거래소가 직접 접속을 거절하는 동안의 수집 경로(2026-12-26).

- crawl_krx.py가 직접 접속으로 이미 받았으면(기존 건수의 80% 이상) 아무것도 하지 않는다.
- data/meta.json의 수집일이 MIN_AGE일이 안 됐으면 건너뛴다(주간 작업에서 부르므로 실제로는 4주마다 — Nimble은 유료).
- Nimble 키는 여기 두지 않는다. 키가 있는 web-reader-mcp의 /api/krx-pages를 GitHub Actions 신원 토큰으로 부른다.
- robots.txt: regulation.krx.co.kr은 전체 허용. listing.krx.co.kr은 확인하지 못해 여기서 받지 않는다.
결과는 krx_pages.jsonl에 더하고, 줄었는지 검사와 반영은 merge_data.py가 한다.
"""
import datetime, json, os, re, sys, time
import requests
from crawl_krx import log, make_record
from merge_data import KEEP_RATIO, host, read_jsonl

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
SITE = "regulation.krx.co.kr"
ENDPOINT = "https://web-reader-mcp-five.vercel.app/api/krx-pages"
SITEMAP = "/contents/COM/Sitemap.jsp"
# 23일: 다음 주까지 미루면 점검 알림 기준(28일)을 넘는 때. 평소에는 28일째(4주)에 걸린다
MIN_AGE, BATCH, ROUNDS = 23, 8, 3


def id_token():
    u, t = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"], os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]
    r = requests.get(u + "&audience=web-reader-krx-pages", headers={"Authorization": f"Bearer {t}"}, timeout=20)
    r.raise_for_status()
    return r.json()["value"]


def fetch(paths):
    r = requests.post(ENDPOINT, json={"paths": paths}, headers={"Authorization": f"Bearer {id_token()}"}, timeout=90)
    if r.status_code != 200:
        raise RuntimeError(f"수집 입구 응답 HTTP {r.status_code} {r.text[:200]}")
    return r.json()["pages"]


def due(meta, today, min_age=MIN_AGE):
    d = (meta.get(SITE) or {}).get("collected")
    return not d or (today - datetime.date.fromisoformat(d)).days >= min_age


def collect(urls, fetch=fetch, pause=1):
    """{url: 기록}, 건너뛴 {url: 사유}, 끝내 실패한 {url: 사유}"""
    got, skipped, failed, todo = {}, {}, {}, list(urls)
    for n in range(ROUNDS):
        failed = {}
        for i in range(0, len(todo), BATCH):
            chunk = todo[i:i + BATCH]
            by = {"/" + u.split("/", 3)[3]: u for u in chunk}
            try:
                pages = fetch(list(by))
            except Exception as e:
                failed.update({u: str(e) for u in chunk})
                continue
            for p in pages:
                u = by[p["path"]]
                if not p.get("ok"):
                    failed[u] = p.get("error") or "?"
                    continue
                rec, why = make_record(p["html"], u, SITE)
                if rec:
                    got[u] = rec
                else:
                    skipped[u] = why
        if not failed:
            break
        log(f"[nimble] {n + 1}회차 뒤 남은 쪽 {len(failed)} 예: {next(iter(failed.items()))}")
        todo = list(failed)
        time.sleep(pause)
    return got, skipped, failed


def report(old, new):
    o, n = {r["url"]: r["body"] for r in old}, {r["url"]: r["body"] for r in new}
    log(f"[nimble] 새 쪽 {len(n.keys() - o.keys())} · 사라진 쪽 {len(o.keys() - n.keys())} · 내용 바뀐 쪽 {sum(o[u] != n[u] for u in o.keys() & n.keys())}")
    for u in sorted((n.keys() ^ o.keys()) | {u for u in o.keys() & n.keys() if o[u] != n[u]}):
        log(f"   {'새로' if u not in o else '없음' if u not in n else '바뀜'} {u}")


def main():
    out = os.path.join(HERE, "krx_pages.jsonl")
    old = [r for r in json.load(open(os.path.join(DATA, "krx_pages.json"), encoding="utf-8")) if host(r) == SITE]
    recs = read_jsonl(out)
    direct = [r for r in recs if host(r) == SITE]
    if direct and len(direct) >= len(old) * KEEP_RATIO:
        return log(f"[nimble] 직접 접속으로 {len(direct)}쪽을 받아 건너뜀")
    meta = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))
    if not due(meta, datetime.date.today()):
        return log(f"[nimble] 수집일 {meta[SITE]['collected']} — {MIN_AGE}일이 안 돼 건너뜀")
    lst = os.path.join(HERE, "rgl_urls.txt")
    sm = fetch([SITEMAP])[0]
    found = sorted(set(re.findall(r'href="(/contents/RGL/[^"]+\.jsp)"', sm.get("html") or "")))
    if len(found) >= 100:
        open(lst, "w").write("\n".join(f"http://{SITE}{p}" for p in found) + "\n")
    else:
        log(f"[nimble] 사이트맵에서 {len(found)}건뿐 — 기존 목록 사용 ({sm.get('error', '')})")
    urls = [l.strip() for l in open(lst, encoding="utf-8") if l.strip()]
    got, skipped, failed = collect(urls)
    log(f"[nimble] 대상 {len(urls)} · 받음 {len(got)} · 건너뜀 {len(skipped)} · 실패 {len(failed)}")
    for u, why in {**skipped, **failed}.items():
        log(f"   {why} {u}")
    new = [got[u] for u in urls if u in got]
    if failed:  # 몇 쪽만 끝내 못 받았으면 그 쪽은 기존 글을 쓴다(자료에서 빠지지 않게)
        keep = [r for r in old if r["url"] in failed]
        new += [{k: r[k] for k in ("source", "url", "title", "h1", "market", "rule_type", "body_len", "body") if k in r} for r in keep] if len(got) >= len(old) * KEEP_RATIO else []
    report(old, new)
    with open(out, "w", encoding="utf-8") as f:
        for r in [r for r in recs if host(r) != SITE] + new:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
