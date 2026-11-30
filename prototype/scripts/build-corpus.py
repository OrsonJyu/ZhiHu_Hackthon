#!/usr/bin/env python3
"""把只读采集的知乎数据整理成连接器用的问题缓存。

用法：python3 prototype/scripts/build-corpus.py <采集文件.jsonl>... > prototype/worker/corpus.json

输入是 2026-11-29 经知乎开放接口取得的搜索结果、问题推荐和回答摘要（项目文件 research/data/）。
输出只留问题标题、链接、提出时间、回答摘要的前 140 字和读者评论，不含答主信息。
"""
import json, re, sys, collections

EPOCH = 1292780000  # 知乎新编号的起点（秒），用采集到的回答编号和发布时间校准


def asked(qid):
    n = int(qid)
    if n < 10 ** 15:
        return None
    import datetime
    t = (n >> 22) / 1000 + EPOCH
    d = datetime.datetime.fromtimestamp(t, datetime.timezone.utc)
    return f"{d.year}-{d.month:02d}"


def clean(s, n):
    s = re.sub(r"\s+", " ", s or "").strip()
    return s if len(s) <= n else s[:n].rstrip() + "…"


def junk(c):
    return len(c) < 8 or re.search(r"(私信|加我|VX|微信|公众号|http)", c, re.I)


qs = collections.OrderedDict()
for path in sys.argv[1:]:
    for line in open(path, encoding="utf-8"):
        if not line.strip():
            continue
        r = json.loads(line)
        m = re.search(r"zhihu\.com/question/(\d+)", r["url"])
        if not m:
            continue
        q = qs.setdefault(m.group(1), {"id": m.group(1), "title": clean(r["title"], 120), "tags": [], "answers": [], "comments": [], "seen": 0})
        for tag in (r.get("role"), r.get("pick_role"), None if r["source"] == "answers" else r.get("query")):
            if tag and tag not in q["tags"]:
                q["tags"].append(tag)
        if "/answer/" in r["url"]:
            q["seen"] += 1
            text = clean(r.get("text_head"), 140)
            if text and len(q["answers"]) < 4:
                q["answers"].append(text)
            for c in r.get("comments") or []:
                t = clean(c.get("content"), 120)
                if not junk(t) and t not in q["comments"] and len(q["comments"]) < 4:
                    q["comments"].append(t)

out = []
for q in qs.values():
    item = {"id": q["id"], "title": q["title"], "tags": q["tags"][:6]}
    a = asked(q["id"])
    if a:
        item["asked"] = a
    if q["seen"]:
        item["seen"] = q["seen"]
    if q["answers"]:
        item["answers"] = q["answers"]
    if q["comments"]:
        item["comments"] = q["comments"]
    out.append(item)

json.dump({"collected": "2026-11-29", "questions": out}, sys.stdout, ensure_ascii=False, separators=(",", ":"))
