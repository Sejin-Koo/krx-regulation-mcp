#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""새로 수집한 자료를 data/에 반영한다 — 출처(사이트)별로 비교해 크게 줄었으면 기존 자료를 그대로 둔다.

2026-12-25: 거래소 사이트가 수집을 막은 날(0건) 자동 작업이 빈 파일을 커밋해 해설 검색이 모든 검색어에
'결과 없음'을 돌려줬다(11-15·12-20 전체, 10-25부터 해설 254쪽). 오류가 없어 점검에도 걸리지 않았다.
- 기존 건수의 KEEP_RATIO(80%) 미만이면 그 출처는 갱신하지 않는다.
- 출처별 수집일을 data/meta.json에 남기고 서버가 검색 결과에 함께 보여 준다.
사용: python3 scripts/merge_data.py [새 자료 폴더=scripts] [기준일 YYYY-MM-DD]
"""
import collections, datetime, json, os, sys
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
KEEP_RATIO = 0.8


def read_jsonl(p):
    out = []
    if os.path.exists(p):
        for line in open(p, encoding="utf-8"):
            if line.strip():
                try:
                    out.append(json.loads(line))
                except json.JSONDecodeError:
                    pass
    return out


def host(r):
    return urlparse(r.get("url") or "").netloc or r.get("source") or "?"


def group(recs):
    g = collections.OrderedDict()
    for r in recs:
        g.setdefault(host(r), []).append(r)
    return g


def merge(old, new, meta, today):
    """(합친 목록, 새 meta, 갱신하지 않은 출처 [(출처, 기존, 새)])"""
    go, gn, kept, out = group(old), group(new), [], []
    meta = dict(meta)
    for h in list(go) + [h for h in gn if h not in go]:
        o, n = go.get(h, []), gn.get(h, [])
        if o and len(n) < len(o) * KEEP_RATIO:
            kept.append((h, len(o), len(n)))
            out += o
        else:
            out += n
            meta[h] = {"collected": today, "count": len(n)}
    return out, meta, kept


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else HERE
    today = sys.argv[2] if len(sys.argv) > 2 else datetime.date.today().isoformat()
    new = read_jsonl(os.path.join(src, "krx_pages_final.jsonl")) + read_jsonl(os.path.join(src, "kind_pdf_pages.jsonl"))
    p, m = os.path.join(DATA, "krx_pages.json"), os.path.join(DATA, "meta.json")
    old = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else []
    meta = json.load(open(m, encoding="utf-8")) if os.path.exists(m) else {}
    out, meta, kept = merge(old, new, meta, today)
    if not out:
        print("::error::기존 자료도 새 자료도 없습니다 — data/를 고치지 않습니다")
        sys.exit(1)
    json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(meta, open(m, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
    print(f"data/krx_pages.json: {len(old)} → {len(out)}건")
    for h, o, n in kept:
        print(f"::warning::{h}: 새로 받은 것이 {n}건뿐이라 기존 {o}건을 유지합니다(수집 차단 의심)")


if __name__ == "__main__":
    main()
