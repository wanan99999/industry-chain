"""每周更新 A 股公司资料卡数据 -> data/quotes.json

本机运行（东方财富接口在云端不通）：
  set PYTHONUTF8=1
  C:/Users/cindy/AppData/Local/Programs/Python/Python312/python.exe scripts/update_quotes.py

数据来源：
- 行情/市值/PE/PB：腾讯行情 qt.gtimg.cn；近20日涨跌：腾讯前复权日K
加 --quote-only 只刷新行情（不跑财务）；加 --new 只补还没有数据的新增 A 股
- 近年营收、净利润：同花顺财务摘要（akshare stock_financial_abstract_ths）
- 券商一致预期净利润：同花顺盈利预测（akshare stock_profit_forecast_ths）
- 主营构成：东方财富（akshare stock_zygc_em）
某一项失败时保留上一次的数据，不覆盖。
"""
import json, time, datetime, re, sys
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = DATA / "quotes.json"


def a_codes():
    comp = json.loads((DATA / "companies.json").read_text(encoding="utf-8"))
    return {k: v for k, v in comp.items() if not k.startswith("_") and v.get("market") == "A"}


def tencent(codes):
    res = {}
    syms = [(c, ex.lower() + c) for c, ex in codes]
    for i in range(0, len(syms), 40):
        part = syms[i:i + 40]
        url = "http://qt.gtimg.cn/q=" + ",".join(s for _, s in part)
        raw = urllib.request.urlopen(url, timeout=15).read().decode("gbk", "ignore")
        for line in raw.split(";"):
            if "~" not in line:
                continue
            f = line.split("~")
            code = f[2]
            num = lambda x: float(x) if x not in ("", "-") else None
            res[code] = {"price": num(f[3]), "chg": num(f[32]), "pe_ttm": num(f[39]),
                         "mcap": num(f[45]), "pb": num(f[46]), "t": f[30][:8]}
    return res


def chg20(code, ex):
    """近20个交易日涨跌幅（%，前复权收盘价：最新一天 vs 20 个交易日前）"""
    sym = ex.lower() + code
    if ex == "BJ":  # 腾讯日K对北交所只返回1天，改用新浪前复权日K
        import akshare
        end = datetime.date.today()
        df = akshare.stock_zh_a_daily(symbol=sym, start_date=(end - datetime.timedelta(days=60)).strftime("%Y%m%d"),
                                      end_date=end.strftime("%Y%m%d"), adjust="qfq")
        c = [float(x) for x in df["close"].tolist()[-21:]]
        return round((c[-1] / c[0] - 1) * 100, 2) if len(c) == 21 and c[0] else None
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={sym},day,,,21,qfq"
    j = json.loads(urllib.request.urlopen(url, timeout=15).read().decode("utf-8", "ignore"))
    d = j["data"][sym]
    k = d.get("qfqday") or d.get("day") or []
    if len(k) < 21:
        return None
    a, b = float(k[0][2]), float(k[-1][2])
    return round((b / a - 1) * 100, 2) if a else None


def yi(x):
    """'5.81亿' / '3200万' -> 亿元 float"""
    if x is None or x is False:
        return None
    s = str(x)
    m = re.match(r"^(-?[\d.]+)(亿|万)?", s)
    if not m:
        return None
    v = float(m.group(1))
    return round(v / 10000, 4) if m.group(2) == "万" else round(v, 4)


def pct(x):
    try:
        return round(float(str(x).rstrip("%")), 2)
    except Exception:
        return None


def fin(ak, code):
    df = ak.stock_financial_abstract_ths(symbol=code, indicator="按年度")
    df = df.tail(4)
    return [{"y": str(r["报告期"]), "rev": yi(r["营业总收入"]), "rev_yoy": pct(r["营业总收入同比增长率"]),
             "np": yi(r["净利润"]), "np_yoy": pct(r["净利润同比增长率"]), "gm": pct(r["销售毛利率"])}
            for _, r in df.iterrows()]


def forecast(ak, code):
    df = ak.stock_profit_forecast_ths(symbol=code, indicator="预测年报净利润")
    return [{"y": str(r["年度"]), "n": int(r["预测机构数"]), "np_avg": float(r["均值"]),
             "np_min": float(r["最小值"]), "np_max": float(r["最大值"])} for _, r in df.iterrows()]


def zygc(ak, code, ex):
    df = ak.stock_zygc_em(symbol=ex + code)
    if df.empty:
        return None
    last = df["报告日期"].max()
    d = df[(df["报告日期"] == last) & (df["分类类型"] == "按产品分类")]
    if d.empty:
        d = df[df["报告日期"] == last]
    items = [{"item": r["主营构成"], "share": round(float(r["收入比例"]) * 100, 1),
              "gm": round(float(r["毛利率"]) * 100, 1) if r["毛利率"] == r["毛利率"] else None}
             for _, r in d.iterrows() if r["收入比例"] == r["收入比例"]]
    return {"date": str(last)[:10], "items": sorted(items, key=lambda x: -x["share"])[:6]}


QUOTE_ONLY = "--quote-only" in sys.argv  # 只刷新行情和近20日涨跌（不跑财务，约1分钟）
NEW_ONLY = "--new" in sys.argv  # 只补 quotes.json 里还没有的 A 股（新增行业发布时用，几分钟）


def main():
    ak = None if QUOTE_ONLY else __import__("akshare")
    comps = a_codes()
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"data": {}}
    data = old.get("data", {})
    if NEW_ONLY:
        comps = {k: v for k, v in comps.items() if not data.get(k, {}).get("fin")}
        print("只补新增 A 股：", len(comps), "家", flush=True)
    q = tencent([(c, v["ex"]) for c, v in comps.items()])
    fails = []
    for i, (code, v) in enumerate(comps.items(), 1):
        d = data.get(code, {})
        if code in q:
            d["quote"] = q[code]
            try:
                d["quote"]["chg20"] = chg20(code, v["ex"])
            except Exception as e:
                fails.append(f"{code} {v['name']} chg20: {str(e)[:80]}")
        if QUOTE_ONLY:
            data[code] = d
            continue
        for key, fn in (("fin", lambda: fin(ak, code)), ("fc", lambda: forecast(ak, code)),
                        ("zygc", lambda: zygc(ak, code, v["ex"]))):
            try:
                d[key] = fn()
            except Exception as e:
                fails.append(f"{code} {v['name']} {key}: {str(e)[:80]}")
            time.sleep(0.4)
        data[code] = d
        print(f"[{i}/{len(comps)}] {code} {v['name']}", flush=True)
    out = {"asof": old.get("asof") if NEW_ONLY and old.get("asof") else datetime.date.today().isoformat(),
           "src": {"quote": "腾讯行情（近20日涨跌按前复权收盘价；北交所用新浪日K）", "fin": "同花顺财务摘要", "fc": "同花顺盈利预测（券商一致预期，单位亿元）", "zygc": "东方财富主营构成"},
           "data": data}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("done", len(data), "fails", len(fails))
    for f in fails:
        print("  FAIL", f)


if __name__ == "__main__":
    main()
