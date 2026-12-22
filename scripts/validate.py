"""检查行业数据文件是否合规。改完任何 data/ 下的 JSON 都要跑：
  C:/Users/cindy/AppData/Local/Programs/Python/Python312/python.exe -X utf8 scripts/validate.py
有 ERROR 必须改到 0；WARN 是提醒（例如还有待核实说法、出处缺日期），汇报里要列出来。
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data"
err, warn = [], []
E = err.append
W = warn.append

try:
    comp = json.loads((D / "companies.json").read_text(encoding="utf-8"))
    lst = json.loads((D / "industries" / "index.json").read_text(encoding="utf-8"))
except Exception as e:
    print("ERROR 读不了 companies.json / index.json:", e); sys.exit(1)

MK = {"A", "HK", "US", "JP", "KR", "TW", "EU", "PRIVATE"}
for k, v in comp.items():
    if k.startswith("_"):
        continue
    if v.get("market") not in MK:
        E(f"companies.json {k}: market 必须是 {sorted(MK)}")
    if v.get("market") == "A":
        if not re.fullmatch(r"\d{6}", k):
            E(f"companies.json {k}: A股 id 必须是 6 位代码")
        if v.get("ex") not in ("SH", "SZ", "BJ"):
            E(f"companies.json {k}: A股 ex 必须是 SH/SZ/BJ")
    elif re.fullmatch(r"\d{6}", k):
        E(f"companies.json {k}: 6 位数字 id 只给 A股，非A股用 x- 开头")
    if not v.get("name"):
        E(f"companies.json {k}: 缺 name")
names = {}
for k, v in comp.items():
    if not k.startswith("_"):
        names.setdefault(v.get("name"), []).append(k)
for n, ks in names.items():
    if len(ks) > 1:
        E(f"companies.json 公司名重复：{n} -> {ks}")

DATE = re.compile(r"^\d{4}-\d{2}(-\d{2})?$")
seen_ids = set()
for item in lst:
    iid = item["id"]
    if iid in seen_ids:
        E(f"index.json 行业 id 重复 {iid}")
    seen_ids.add(iid)
    p = D / "industries" / f"{iid}.json"
    if not p.exists():
        E(f"{iid}: 缺文件 {p.name}"); continue
    try:
        ind = json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        E(f"{iid}: JSON 解析失败 {e}"); continue
    tag = f"[{ind.get('name', iid)}]"
    for f in ("id", "name", "updated", "tagline", "sources", "research", "chain"):
        if f not in ind:
            E(f"{tag} 缺字段 {f}")
    if ind.get("id") != iid:
        E(f"{tag} id 和文件名不一致")
    src = ind.get("sources", {})
    used = set()
    for sid, s in src.items():
        for f in ("org", "title", "date", "url"):
            if f not in s:
                E(f"{tag} 出处 {sid} 缺字段 {f}")
        if s.get("unverified"):
            continue
        if not s.get("date"):
            W(f"{tag} 出处 {sid}《{s.get('title')}》缺发布时间")
        elif not DATE.match(s["date"]):
            E(f"{tag} 出处 {sid} 日期格式应为 YYYY-MM-DD 或 YYYY-MM：{s['date']}")
        if not s.get("url"):
            W(f"{tag} 出处 {sid}《{s.get('title')}》缺链接")

    def chk(ids, where, need=True):
        if not isinstance(ids, list):
            E(f"{tag} {where}: s 必须是列表"); return
        if need and not ids:
            W(f"{tag} {where}: 没有出处")
        for i in ids:
            used.add(i)
            if i not in src:
                E(f"{tag} {where}: 出处 {i} 不在 sources 里")

    keys = [r.get("key") for r in ind.get("research", [])]
    for need in ("define", "chain", "size", "compete", "barrier", "overseas", "drivers", "track"):
        if need not in keys:
            E(f"{tag} research 缺 {need} 部分")
    for r in ind.get("research", []):
        if not r.get("points"):
            E(f"{tag} research {r.get('key')} 没有内容")
        for j, pt in enumerate(r.get("points", [])):
            chk(pt.get("s"), f"research {r.get('key')} 第{j+1}条")
        ch = r.get("chart")
        if ch:
            if len(ch.get("x", [])) != len(ch.get("y", [])):
                E(f"{tag} research {r.get('key')} 图表 x/y 长度不一致")
            chk([ch.get("s")], f"research {r.get('key')} 图表")

    seg_ids = set()
    n_co = n_unv = n_lead = 0
    for st in ind.get("chain", []):
        if st.get("color") not in ("blue", "orange", "teal"):
            E(f"{tag} 阶段 {st.get('stage')} color 必须是 blue/orange/teal")
        for g in st.get("groups", []):
            for sg in g.get("segments", []):
                w = f"{st.get('stage')}·{sg.get('name')}"
                if sg.get("id") in seg_ids:
                    E(f"{tag} 环节 id 重复 {sg.get('id')}")
                seg_ids.add(sg.get("id"))
                for f in ("id", "name", "share", "barrier", "localization", "overseas", "gap", "companies"):
                    if f not in sg:
                        E(f"{tag} {w} 缺字段 {f}")
                sh = sg.get("share")
                if sh is not None:
                    if sh.get("v") is not None and not (0 <= sh["v"] <= 100):
                        E(f"{tag} {w} 成本占比要在 0~100")
                    if sh.get("v") is not None:
                        chk([sh.get("s")], f"{w} 成本占比")
                        if not sh.get("note"):
                            W(f"{tag} {w} 成本占比没写口径 note")
                chk(sg.get("localization", {}).get("s", []), f"{w} 国产化", need=False)
                chk(sg.get("gap", {}).get("s", []), f"{w} 差距", need=False)
                dm = sg.get("dom")
                if dm is not None:  # 国产化程度（新口径，逐行业补）
                    if dm.get("level") not in ("lead", "self", "part", "low", "import", "na", None):
                        E(f"{tag} {w} dom.level 只能是 lead/self/part/low/import/na/null")
                    for k in ("rate", "glob", "key"):
                        if dm.get(k):
                            chk(dm[k].get("s"), f"{w} 国产化·{k}", need=k != "key" or dm[k].get("t") != "基本无卡点")
                    if dm.get("level") in ("lead", "self", "part", "low", "import") and not (dm.get("rate") or dm.get("glob")):
                        E(f"{tag} {w} 定了国产化档位却没有国产化率或全球份额")
                    if not dm.get("level") and not dm.get("basis"):
                        W(f"{tag} {w} 国产化暂无统计，但没写 basis 说明")
                for o in sg.get("overseas", []):
                    if o.get("id") not in comp:
                        E(f"{tag} {w} 海外公司 {o.get('id')} 不在 companies.json")
                    chk(o.get("s"), f"{w} 海外 {o.get('id')}")
                if not sg.get("companies"):
                    W(f"{tag} {w} 没有公司")
                ids_here = set()
                for c in sg.get("companies", []):
                    cid = c.get("id")
                    n_co += 1
                    if cid in ids_here:
                        E(f"{tag} {w} 公司重复 {cid}")
                    ids_here.add(cid)
                    if cid not in comp:
                        E(f"{tag} {w} 公司 {cid} 不在 companies.json"); continue
                    nm = comp[cid]["name"]
                    if not c.get("desc"):
                        E(f"{tag} {w} {nm} 缺一句话 desc")
                    elif len(c["desc"]) > 90:
                        W(f"{tag} {w} {nm} 一句话超过 90 字，请精简")
                    chk(c.get("s"), f"{w} {nm}")
                    if c.get("s") and all(src.get(i, {}).get("unverified") for i in c["s"]):
                        n_unv += 1
                    if c.get("leader"):
                        n_lead += 1
                        if not c.get("ls"):
                            E(f"{tag} {w} {nm} 标了龙头但没写龙头出处 ls")
                        else:
                            chk(c["ls"], f"{w} {nm} 龙头")
                            if all(src.get(i, {}).get("unverified") for i in c["ls"]):
                                E(f"{tag} {w} {nm} 龙头依据不能只来自未核实来源")
    # 成本占比合计：顶层（没有 of 的）占比加起来不能超过 100%；子项必须用 of 指向本行业已有环节
    segs_all = {sg.get("id"): sg for st in ind.get("chain", []) for g in st.get("groups", []) for sg in g.get("segments", [])}
    tot, n_sh = 0.0, 0
    for sg in segs_all.values():
        sh = sg.get("share")
        if not sh or sh.get("v") is None:
            continue
        if sh.get("of"):
            if sh["of"] not in segs_all:
                E(f"{tag} {sg.get('name')} 子项 of={sh['of']} 不是本行业的环节 id")
            elif not (segs_all[sh["of"]].get("share") or {}).get("v"):
                E(f"{tag} {sg.get('name')} 子项的上一级 {sh['of']} 没有成本占比")
        elif sh.get("in"):
            for pid in sh["in"]:
                if pid not in segs_all:
                    E(f"{tag} {sg.get('name')} 子项 in 里的 {pid} 不是本行业的环节 id")
        else:
            tot += sh["v"]; n_sh += 1
    if n_sh:
        if tot > 100.5:
            E(f"{tag} 顶层成本占比合计 {tot:.1f}% 超过 100%：有环节重复计算了，被包含的那项要加 \"of\" 改成子项")
        if not ind.get("share_basis"):
            E(f"{tag} 有成本占比但缺 share_basis（写明口径和出处）")
        elif tot < 90:
            W(f"{tag} 顶层成本占比合计只有 {tot:.1f}%，检查是否漏了环节，并在 share_basis.rest 写明其余部分")
        print(f"{tag} 顶层成本占比合计 {tot:.1f}%")
        if ind.get("share_basis"):
            chk([ind["share_basis"].get("s")], "share_basis")
    for sid in src:
        if sid not in used:
            W(f"{tag} 出处 {sid} 没被任何地方引用")
    print(f"{tag} 环节 {len(seg_ids)}，公司条目 {n_co}，龙头 {n_lead}，待核实 {n_unv}")

for e in err:
    print("ERROR", e)
for w in warn:
    print("WARN ", w)
print(f"\n共 ERROR {len(err)}，WARN {len(warn)}")
sys.exit(1 if err else 0)
