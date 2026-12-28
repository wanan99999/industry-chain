"""把一个做好的行业直接发布上线（给 Kimi / Codex 用，在各自的克隆目录里运行）。

用法（在仓库根目录）：
  python -X utf8 scripts/publish_industry.py <行业id> <新公司文件> [--msg "提交说明"]

  <行业id>     例如 robotaxi；数据文件必须已写好：data/industries/<行业id>.json
  <新公司文件> 放在仓库外面的 JSON，只写这个行业新增、companies.json 里还没有的公司：
               {"300750": {"name": "宁德时代", "market": "A", "ex": "SZ"},
                "x-waymo": {"name": "Waymo", "market": "PRIVATE"}}
               没有新公司就写 {}。

脚本做的事（推送被拒时自动从第 1 步重来，最多 3 次）：
  1. 暂存你的行业文件，把本地仓库重置成线上最新版（别人刚发布的行业、公司都会拿到）；
  2. 放回行业文件，把新公司追加进 companies.json（已有的 id 不覆盖），把行业追加进 index.json；
  3. 跑 scripts/validate.py，有 ERROR 就停下、不发布；
  4. 跑 update_quotes.py --new，只补新增 A 股的行情和财务（失败不影响发布，周三会补）；
  5. 只提交这 4 个文件并 push。
注意：第 1 步会丢掉仓库里除这个行业文件以外的本地改动，别在克隆目录里放别的未提交工作。
"""
import json, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable


def run(*cmd, check=True):
    print("$", " ".join(cmd), flush=True)
    r = subprocess.run(cmd, cwd=ROOT, text=True, encoding="utf-8", errors="replace",
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    print(r.stdout[-4000:], flush=True)
    if check and r.returncode != 0:
        sys.exit(f"命令失败：{' '.join(cmd)}")
    return r


def dump(path, obj, indent):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8", newline="\r\n")


def main():
    args = [a for a in sys.argv[1:]]
    msg = None
    if "--msg" in args:
        i = args.index("--msg"); msg = args[i + 1]; del args[i:i + 2]
    if len(args) != 2:
        sys.exit(__doc__)
    iid, newf = args
    ind_path = ROOT / "data" / "industries" / f"{iid}.json"
    if not ind_path.exists():
        sys.exit(f"找不到 {ind_path}")
    ind = json.loads(ind_path.read_text(encoding="utf-8"))
    if ind.get("id") != iid:
        sys.exit("行业文件里的 id 和参数不一致")
    newc = json.loads(Path(newf).read_text(encoding="utf-8"))
    keep = Path(tempfile.mkdtemp()) / f"{iid}.json"
    shutil.copyfile(ind_path, keep)

    for attempt in range(1, 4):
        print(f"\n===== 第 {attempt} 次尝试 =====", flush=True)
        run("git", "fetch", "origin")
        run("git", "reset", "--hard", "origin/main")
        shutil.copyfile(keep, ind_path)

        comp_p = ROOT / "data" / "companies.json"
        comp = json.loads(comp_p.read_text(encoding="utf-8"))
        names = {v["name"]: k for k, v in comp.items() if isinstance(v, dict)}
        added, skipped = [], []
        for k, v in newc.items():
            if k in comp:
                skipped.append(k); continue
            if v.get("name") in names:
                sys.exit(f"公司名「{v['name']}」已在 companies.json 里用 id {names[v['name']]}，"
                         f"请在行业文件里改用这个 id，并从新公司文件删掉 {k}")
            comp[k] = v; added.append(k); names[v["name"]] = k
        dump(comp_p, comp, 1)
        idx_p = ROOT / "data" / "industries" / "index.json"
        idx = json.loads(idx_p.read_text(encoding="utf-8"))
        if not any(x["id"] == iid for x in idx):
            idx.append({"id": iid, "name": ind["name"]})
        dump(idx_p, idx, 2)
        print(f"新增公司 {len(added)} 家；已存在跳过 {len(skipped)} 家 {skipped}", flush=True)

        r = run(PY, "-X", "utf8", "scripts/validate.py", check=False)
        if "共 ERROR 0" not in r.stdout:
            sys.exit("validate.py 有 ERROR，未发布。改好行业文件或新公司文件后重新运行本脚本。")

        r = run(PY, "-X", "utf8", "scripts/update_quotes.py", "--new", check=False)
        if r.returncode != 0:
            print("行情补抓失败，不影响发布；周三每周更新会补上。", flush=True)
            run("git", "checkout", "--", "data/quotes.json", check=False)

        run("git", "add", f"data/industries/{iid}.json", "data/companies.json",
            "data/industries/index.json", "data/quotes.json")
        run("git", "commit", "-m", msg or f"新增行业：{ind['name']}")
        p = run("git", "push", "origin", "HEAD:main", check=False)
        if p.returncode == 0:
            print(f"\n发布成功。约 1–2 分钟后打开 https://wanan99999.github.io/industry-chain/#{iid} 检查。")
            return
        print("推送被拒（多半是另一个 AI 刚发布），重新拉取后再试。", flush=True)
    sys.exit("3 次都没推上去，停下来人工处理。")


if __name__ == "__main__":
    main()
