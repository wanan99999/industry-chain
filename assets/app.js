(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const MK = {A: "A股", HK: "港股", US: "美股", JP: "日股", KR: "韩股", TW: "台股", EU: "欧股", PRIVATE: "未上市"};
  const get = u => fetch(u + "?t=" + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null);
  let IND, COMP, Q, SRC_NO, VIEW = "chain";

  // ---------- 出处 ----------
  function cites(ids) {
    return (ids || []).filter(Boolean).map(id => {
      const s = IND.sources[id]; if (!s) return "";
      const n = SRC_NO[id];
      const cls = s.unverified ? "cite unv" : "cite";
      return `<a class="${cls}" href="#src-${id}" data-src="${id}">${s.unverified ? "待核实" : "[" + n + "]"}</a>`;
    }).join("");
  }
  const srcTip = id => {
    const s = IND.sources[id];
    return `${esc(s.org)}《${esc(s.title)}》<br>发布时间：${s.date ? esc(s.date) : "待补"}${s.unverified ? "<br>（未经核实，仅作参考）" : ""}`;
  };
  const isUnv = ids => !ids || !ids.length || ids.every(id => IND.sources[id]?.unverified);

  // ---------- 公司小块 ----------
  function chip(c) {
    const m = COMP[c.id] || {name: c.id, market: "PRIVATE"};
    const a = m.market === "A";
    return `<button class="co${a ? "" : " ext"}" data-co="${esc(c.id)}"><span class="dot"></span>${esc(m.name)}` +
      (a ? "" : `<span class="mk">${MK[m.market] || ""}</span>`) +
      (c.leader ? `<span class="lead" title="龙头">龙</span>` : "") +
      (isUnv(c.s) ? `<span class="unv" title="一句话来自参考表格，尚未核实">待核</span>` : "") + `</button>`;
  }

  const SL = () => IND.share_basis?.label || "成本占比";
  // ---------- 国产化程度 ----------
  const LV = {lead: ["国产主导", 6], self: ["基本自给", 5], part: ["部分自给", 4], low: ["自给率低", 3], import: ["依赖进口", 2], na: ["不涉及进口", 1]};
  const LV_NONE = ["暂无统计", 0];
  const lvOf = d => LV[d?.level] || LV_NONE;
  const lvCls = d => d?.level || "none";
  const hasDom = () => IND.chain.some(st => st.groups.some(g => g.segments.some(s => s.dom)));
  const lvBadge = d => `<span class="lvb lv-${lvCls(d)}">${lvOf(d)[0]}${d?.qual ? '<i title="没有份额数字，按出处的定性描述判断">定性</i>' : ""}</span>`;
  function domLine(s) {
    const d = s.dom; if (!d) return s.localization?.t ? `<p class="loc">国产化：${esc(s.localization.t)}</p>` : "";
    const nums = [d.rate && `<span data-tipt="${esc(d.rate.t)}">国内自给 <b class="num">${esc(d.rate.v)}</b></span>`,
      d.glob && d.glob.v !== "暂无统计" && `<span data-tipt="${esc(d.glob.t)}">中国占全球 <b class="num">${esc(d.glob.v)}</b></span>`].filter(Boolean).join("");
    return `<div class="dom">${lvBadge(d)}${nums || `<span class="note">${d.level === "na" ? "本地服务" : "暂无份额数据"}</span>`}</div>`;
  }
  const LV_RULE = "档位规则：<b>国产主导</b>＝国内基本自给，且中国企业（或中国产量）占全球一半以上；<b>基本自给</b>＝国内80%以上由国产满足，但全球份额不到一半；<b>部分自给</b>＝国产化率30%–80%；<b>自给率低</b>＝10%–30%；<b>依赖进口</b>＝不到10%。只有全球份额、没有国内自给率的环节，全球份额过半即算国产主导。标「定性」的没有份额数字，按出处的文字描述判断；查不到可靠数字的写「暂无统计」，不硬凑。";
  function leadVs(s) {
    const cn = s.companies.filter(c => c.leader).map(c => esc(COMP[c.id]?.name || c.id)).slice(0, 2).join("、") || '<span class="note">未认定</span>';
    const ov = s.overseas.map(o => esc(COMP[o.id]?.name || o.id)).slice(0, 2).join("、") || '<span class="note">—</span>';
    return `${cn}<span class="vs">vs</span>${ov}`;
  }
  let DSORT = null;
  function renderDomTable() {
    if (!hasDom()) return "";
    let rows = [];
    for (const st of IND.chain) for (const g of st.groups) for (const s of g.segments) rows.push({st, s});
    const gv = r => { const v = r.s.dom?.glob?.v || ""; const m = v.match(/[\d.]+/); return m ? parseFloat(m[0]) : -1; };
    if (DSORT === "lv") rows.sort((a, b) => lvOf(b.s.dom)[1] - lvOf(a.s.dom)[1] || gv(b) - gv(a));
    if (DSORT === "lvr") rows.sort((a, b) => lvOf(a.s.dom)[1] - lvOf(b.s.dom)[1]);
    if (DSORT === "gl") rows.sort((a, b) => gv(b) - gv(a));
    const cnt = {}; rows.forEach(r => { const k = lvOf(r.s.dom)[0]; cnt[k] = (cnt[k] || 0) + 1; });
    const sum = [...Object.values(LV), LV_NONE].filter(x => cnt[x[0]]).map(x => {
      const k = Object.keys(LV).find(k => LV[k] === x) || "none";
      return `<span class="lvb lv-${k}">${x[0]}</span><b class="num">${cnt[x[0]]}</b>`;
    }).join("");
    const arrow = k => DSORT === k ? " ▾" : (k === "lv" && DSORT === "lvr" ? " ▴" : "");
    return `<div class="domt"><div class="dhd"><span class="dsum">${sum}</span><span class="note">共 ${rows.length} 个环节 · 点表头排序 · 点一行跳到产业链图里的环节</span></div>
      <div class="tw"><table><thead><tr><th>环节</th><th class="srt" data-dsort="lv">国产化程度${arrow("lv")}</th><th>国内自给</th><th class="srt" data-dsort="gl">中国占全球${arrow("gl")}</th><th>卡点 / 补充说明</th><th>国内龙头 vs 海外龙头</th></tr></thead><tbody>
      ${rows.map(({st, s}) => { const d = s.dom || {};
        return `<tr data-goseg="${esc(s.id)}"><td><span class="sdot ${st.color}"></span>${esc(s.name)}</td><td>${lvBadge(d)}</td>
          <td class="num">${d.rate ? `${esc(d.rate.v)}${cites(d.rate.s)}` : '<span class="note">—</span>'}</td>
          <td class="num">${d.glob && d.glob.v !== "暂无统计" ? `${esc(d.glob.v)}${cites(d.glob.s)}` : '<span class="note">—</span>'}</td>
          <td class="ky">${d.key ? `${esc(d.key.t)}${cites(d.key.s)}` : `<span class="note">${esc(d.basis || "暂无可靠资料")}</span>`}</td>
          <td class="lv2">${leadVs(s)}</td></tr>`; }).join("")}
      </tbody></table></div><p class="rule">${LV_RULE}</p></div>`;
  }
  function segBox(seg) {
    const has = seg.share && seg.share.v != null, sub = has && (seg.share.of || seg.share.in);
    const tipt = has ? esc((seg.share.note || "") + "｜" + (IND.sources[seg.share.s]?.org || "")) : "";
    const inTip = has && seg.share.in ? esc("已含在" + seg.share.in.map(segName).join("、") + "里，不再相加｜") : "";
    const sh = !has ? "" : seg.share.of
      ? `<span class="share" data-tipt="${tipt}"><span class="subtag">子项</span>占${esc(segName(seg.share.of))} <b>${seg.share.v}%</b></span>`
      : sub ? `<span class="share" data-tipt="${inTip}${tipt}"><span class="subtag">子项</span>${SL()} <b>${seg.share.v}%</b></span>`
      : `<span class="share" data-tipt="${tipt}">${SL()} <b>${seg.share.v}%</b></span>`;
    const bar = has ? `<div class="sbar${sub ? " sub" : ""}"><i style="width:${Math.min(100, seg.share.v)}%"></i></div>` : `<div style="height:6px"></div>`;
    const loc = domLine(seg);
    const leaders = seg.companies.filter(c => c.leader), rest = seg.companies.filter(c => !c.leader);
    const sorted = [...leaders, ...rest.filter(c => COMP[c.id]?.market === "A"), ...rest.filter(c => COMP[c.id]?.market !== "A")];
    return `<div class="seg" id="seg-${esc(seg.id)}"><div class="st"><h4>${esc(seg.name)}</h4>${sh}</div>${bar}${loc}
      <div class="cos">${sorted.map(chip).join("")}</div>
      <button class="more" data-seg="${esc(seg.id)}">${seg.dom ? "国产化 · 卡点 · 海外龙头 ›" : "技术壁垒 · 海外龙头 · 差距 ›"}</button></div>`;
  }

  function segName(id) { const f = findSeg(id); return f ? f.s.name : id; }
  function basisLine() {
    const b = IND.share_basis; if (!b) return "";
    let sum = 0, items = [];
    for (const st of IND.chain) for (const g of st.groups) for (const sg of g.segments)
      if (sg.share && sg.share.v != null && !sg.share.of && !sg.share.in) { sum += sg.share.v; items.push(`${esc(sg.name)} ${sg.share.v}%`); }
    const S = IND.sources[b.s];
    return `<div class="basis"><b>${SL()}口径：</b>${esc(b.t)}（${esc(S?.org || "")}，${esc(S?.date || "")}）。下列环节合计 <b class="num">${Math.round(sum * 10) / 10}%</b>${b.rest ? "，" + esc(b.rest) : ""}。
      <span class="note">标「子项」的环节已含在别的环节里（例如零件含在关节总成里），不参与合计${b.label ? "" : "；设备和下游应用不计入成本"}。</span></div>`;
  }
  // 产业链排版：实测每个环节卡片在不同宽度下的高度，在“总 4 列 / 总 5 列”的所有分法里
  // 挑三段里最高那段最矮的一种（相差 3% 以内优先 4 列，卡片更宽）。窄屏走 CSS 单列。
  function layoutChain() {
    const chain = $(".chain"); if (!chain || innerWidth <= 1100) return;
    const stages = [...chain.querySelectorAll(".stage")], S = stages.length;
    const W = chain.clientWidth, inner = W - 18 * (S - 1);
    const groups = stages.map(st => [...st.querySelectorAll(".grp")].map(g => ({hd: g.querySelector("h3").offsetHeight + 20, segs: [...g.querySelectorAll(".seg")]})));
    const maxG = groups.map(gs => Math.max(...gs.map(g => g.segs.length)));
    const Ts = innerWidth >= 1380 ? [4, 5] : [4], H = {};
    for (const T of Ts) {           // 量一次该列宽下每张卡片的高度
      const w = inner / T - 8;
      groups.flat().forEach(g => g.segs.forEach(el => el.style.width = w + "px"));
      H[T] = groups.map(gs => gs.map(g => g.segs.map(el => el.offsetHeight)));
    }
    groups.flat().forEach(g => g.segs.forEach(el => el.style.width = ""));
    const height = (T, i, c) => H[T][i].reduce((k, hs, gi) => {
      let h = groups[i][gi].hd;
      for (let r = 0; r < hs.length; r += c) h += Math.max(...hs.slice(r, r + c)) + 12;
      return k + h;
    }, 0);
    let best = null;
    for (const T of Ts) {
      const rec = (i, left, cur) => {
        if (i === S) { if (left) return;
          const score = Math.max(...cur.map((c, j) => height(T, j, c))) * (T === 5 ? 1.03 : 1);
          if (!best || score < best.score) best = {score, cols: [...cur]}; return; }
        for (let c = 1; c <= Math.min(maxG[i], left - (S - 1 - i)); c++) rec(i + 1, left - c, [...cur, c]);
      };
      rec(0, T, []);
    }
    if (!best) return;
    chain.style.setProperty("--cols", best.cols.map(c => c + "fr").join(" "));
    stages.forEach((st, i) => st.style.setProperty("--c", best.cols[i]));
  }
  function renderChain() {
    return `${basisLine()}<div class="chain">${IND.chain.map(st => `<section class="stage ${st.color}">
      <div class="sh"><b>${esc(st.stage)}</b></div>
      ${st.groups.map(g => `<div class="grp"><h3>${esc(g.name)}</h3><div class="segs">${g.segments.map(segBox).join("")}</div></div>`).join("")}
    </section>`).join("")}</div>`;
  }

  // ---------- 研究 ----------
  function barChart(ch) {
    const W = 520, H = 190, P = {l: 36, r: 8, t: 16, b: 24};
    const max = Math.max(...ch.y) * 1.1, bw = (W - P.l - P.r) / ch.x.length;
    const bars = ch.y.map((v, i) => {
      const h = (H - P.t - P.b) * v / max, x = P.l + i * bw + bw * 0.2, y = H - P.b - h;
      return `<rect class="b" x="${x}" y="${y}" width="${bw * 0.6}" height="${h}" rx="2" data-tipt="${esc(ch.x[i])}：${v} GWh"></rect>
        <text x="${x + bw * 0.3}" y="${y - 4}" text-anchor="middle">${v}</text>
        <text x="${x + bw * 0.3}" y="${H - 8}" text-anchor="middle">${esc(ch.x[i])}</text>`;
    }).join("");
    const s = IND.sources[ch.s];
    return `<div class="chart"><div class="cap">${esc(ch.title)}</div><svg viewBox="0 0 ${W} ${H}">
      <line x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}" stroke="#ccd2da"/>${bars}</svg>
      <div class="src">数据来源：${esc(s.org)}《${esc(s.title)}》，${esc(s.date)}</div></div>`;
  }

  function renderResearch() {
    const secs = IND.research.map(r => `<section class="rsec" id="r-${r.key}"><h2>${esc(r.title)}</h2>
      ${r.chart ? barChart(r.chart) : ""}
      <ul>${r.points.map(p => `<li>${esc(p.t)}${cites(p.s)}</li>`).join("")}</ul></section>`).join("");
    const src = Object.entries(IND.sources).map(([id, s]) =>
      `<li id="src-${id}">${s.unverified ? "【待核实】" : ""}${esc(s.org)}《${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>` : esc(s.title)}》，发布时间：${s.date ? esc(s.date) : "待补"}</li>`).join("");
    return `<div class="rgrid">${secs}</div><div class="srcs"><h3>出处</h3><ol>${src}</ol></div>`;
  }

  // ---------- 弹窗：环节 ----------
  function findSeg(id) { for (const st of IND.chain) for (const g of st.groups) for (const s of g.segments) if (s.id === id) return {st, s}; }
  function segModal(id) {
    const {st, s} = findSeg(id);
    const ov = s.overseas.length ? `<ul class="ovs">${s.overseas.map(o => `<li><b>${esc(COMP[o.id]?.name || o.id)}</b> <span class="mk">${MK[COMP[o.id]?.market] || ""}</span> ${esc(o.t)}${cites(o.s)}</li>`).join("")}</ul>` : `<span class="note">暂无</span>`;
    const ld = s.companies.filter(c => c.leader);
    open(`<div class="segd"><div class="ch"><h2>${esc(s.name)}</h2><span class="code">${esc(st.stage)}</span></div>
      ${s.share && s.share.v != null ? `<p><span class="lab">${s.share.of ? "占" + esc(segName(s.share.of)) : SL()}</span><b class="num">${s.share.v}%</b> <span class="note">${s.share.in ? esc("子项，已含在" + s.share.in.map(segName).join("、") + "里，不再相加。") : ""}${esc(s.share.note || "")}</span>${cites([s.share.s])}</p>` : ""}
      ${s.dom ? `<div class="blk domd"><h3>国产化程度 ${lvBadge(s.dom)}</h3>
        <p><span class="lab">国内自给</span>${s.dom.rate ? `<b class="num">${esc(s.dom.rate.v)}</b> <span class="note">${esc(s.dom.rate.t)}</span>${cites(s.dom.rate.s)}` : '<span class="note">暂无统计</span>'}</p>
        <p><span class="lab">中国占全球</span>${s.dom.glob ? `<b class="num">${esc(s.dom.glob.v)}</b> <span class="note">${esc(s.dom.glob.t)}</span>${cites(s.dom.glob.s)}` : '<span class="note">暂无统计</span>'}</p>
        <p><span class="lab">卡点 / 补充说明</span>${s.dom.key ? `${esc(s.dom.key.t)}${cites(s.dom.key.s)}` : '<span class="note">暂无可靠资料</span>'}</p>
        ${s.dom.basis ? `<p class="note">${esc(s.dom.basis)}</p>` : ""}</div>` : ""}
      <p><span class="lab">技术壁垒</span>${esc(s.barrier || "暂无")}</p>
      <p><span class="lab">国产化</span>${esc(s.localization?.t || "暂无可靠数据")}${cites(s.localization?.s)}</p>
      <p><span class="lab">与海外差距</span>${esc(s.gap?.t || "暂无可靠数据")}${cites(s.gap?.s)}</p>
      <div class="blk"><h3>海外龙头</h3>${ov}</div>
      <div class="blk"><h3>国内龙头</h3>${ld.length ? ld.map(c => `<div class="role"><b>${esc(COMP[c.id]?.name)}</b><div class="why">为什么是龙头：${esc(c.leader)}${cites(c.ls)}</div></div>`).join("") : `<span class="note">暂未认定（缺少可靠市占率数据）</span>`}</div>
      <div class="blk"><h3>全部公司</h3><div class="cos ${st.color}">${s.companies.map(chip).join("")}</div></div></div>`);
  }

  // ---------- 弹窗：公司资料卡 ----------
  const fmt = (v, d = 2) => v == null || isNaN(v) ? "—" : Number(v).toFixed(d);
  const pc = v => v == null ? "—" : `<span class="${v > 0 ? "up" : v < 0 ? "dn" : ""}">${v > 0 ? "+" : ""}${fmt(v, 1)}%</span>`;
  function coModal(id) {
    const m = COMP[id] || {name: id, market: "PRIVATE"}, a = m.market === "A";
    const roles = [];
    for (const st of IND.chain) for (const g of st.groups) for (const s of g.segments) for (const c of s.companies)
      if (c.id === id) roles.push({st, s, c});
    for (const st of IND.chain) for (const g of st.groups) for (const s of g.segments) for (const o of s.overseas)
      if (o.id === id) roles.push({st, s, c: {desc: o.t, s: o.s}, ov: true});
    const rhtml = roles.map(({st, s, c, ov}) => `<div class="role"><div class="rs">${esc(st.stage)} · ${esc(s.name)}${ov ? " · 海外龙头" : ""}${c.leader ? ' <span class="lead">龙头</span>' : ""}</div>
      <div>${esc(c.desc)}${cites(c.s)}</div>${c.leader ? `<div class="why">为什么是龙头：${esc(c.leader)}${cites(c.ls)}</div>` : ""}</div>`).join("");
    let body = "";
    if (a) {
      const d = Q?.data?.[id] || {}, q = d.quote || {};
      const pre = (m.ex || "").toLowerCase();
      body = `<div class="kpis">
        <div class="kpi"><small>股价</small><b>${fmt(q.price)}</b></div>
        <div class="kpi"><small>近20日涨跌</small><b>${pc(q.chg20)}</b></div>
        <div class="kpi"><small>总市值（亿元）</small><b>${fmt(q.mcap, 0)}</b></div>
        <div class="kpi"><small>市盈率 TTM</small><b>${q.pe_ttm != null && q.pe_ttm > 0 && q.pe_ttm < 5000 ? fmt(q.pe_ttm, 1) : "亏损/—"}</b></div>
        <div class="kpi"><small>市净率</small><b>${fmt(q.pb)}</b></div></div>
        <div class="two"><div class="blk"><h3>近年业绩（亿元）</h3>${finTable(d.fin)}</div>
        <div class="blk"><h3>券商一致预期净利润（亿元）</h3>${fcTable(d.fc)}</div></div>
        <div class="blk"><h3>主营构成${d.zygc ? `（${esc(d.zygc.date)}）` : ""}</h3>${zyHtml(d.zygc)}</div>
        <p class="note">行情/财务数据每周更新，本次 ${esc(Q?.asof || "未取到")}；来源：${esc(Object.values(Q?.src || {}).join("、"))}。</p>`;
      var links = `<span class="links"><a target="_blank" rel="noopener" href="https://quote.eastmoney.com/${pre}${id}.html">东方财富</a><a target="_blank" rel="noopener" href="https://stockpage.10jqka.com.cn/${id}/">同花顺</a><a target="_blank" rel="noopener" href="https://xueqiu.com/S/${(m.ex || "").toUpperCase()}${id}">雪球</a></span>`;
    } else {
      body = `<p class="note">非 A 股公司只列名字和简介，不提供行情和财务数据。${m.note ? esc(m.note) : ""}</p>`;
    }
    open(`<div class="ch"><h2>${esc(m.name)}</h2><span class="code">${a ? esc(id) + "." + esc(m.ex) : esc(m.code || "")}</span><span class="mk">${MK[m.market] || ""}</span>${links || ""}</div>
      <div class="blk"><h3>在产业链中的位置</h3>${rhtml}</div>${body}`);
  }
  function finTable(f) {
    if (!f || !f.length) return `<p class="note">暂无数据</p>`;
    return `<table class="t"><tr><th>年度</th><th>营收</th><th>同比</th><th>净利润</th><th>同比</th><th>毛利率</th></tr>${f.map(r =>
      `<tr><td>${esc(r.y)}</td><td>${fmt(r.rev)}</td><td>${pc(r.rev_yoy)}</td><td>${fmt(r.np)}</td><td>${pc(r.np_yoy)}</td><td>${fmt(r.gm, 1)}%</td></tr>`).join("")}</table>`;
  }
  function fcTable(f) {
    if (!f || !f.length) return `<p class="note">暂无券商预测</p>`;
    return `<table class="t"><tr><th>年度</th><th>机构数</th><th>均值</th><th>最低</th><th>最高</th></tr>${f.map(r =>
      `<tr><td>${esc(r.y)}</td><td>${r.n}</td><td>${fmt(r.np_avg)}</td><td>${fmt(r.np_min)}</td><td>${fmt(r.np_max)}</td></tr>`).join("")}</table>`;
  }
  function zyHtml(z) {
    if (!z || !z.items?.length) return `<p class="note">暂无数据</p>`;
    return `<div class="zy">${z.items.map(i => `<span>${esc(i.item)}</span><i style="width:${Math.max(1, i.share)}%"></i><span class="num">${fmt(i.share, 1)}%</span>`).join("")}</div>`;
  }

  // ---------- 通用 ----------
  function open(html) { $("#modal-body").innerHTML = html; $("#modal").hidden = false; document.body.style.overflow = "hidden"; }
  function close() { $("#modal").hidden = true; document.body.style.overflow = ""; }

  function render() {
    const asof = Q?.asof ? `行情数据 ${Q.asof}` : "行情数据未更新";
    $("#app").innerHTML = `<a class="back" href="#">← 全部行业</a><div class="ihead"><div><h1>${esc(IND.name)}</h1><p class="tag">${esc(IND.tagline)}</p></div>
      <div class="meta">内容更新 ${esc(IND.updated)} · ${asof}<div class="legend">
        <span><button class="co" tabindex="-1"><span class="dot" style="color:var(--up)"></span>A股</button></span>
        <span><button class="co ext" tabindex="-1"><span class="dot"></span>非A股<span class="mk">港/美/日/未上市</span></button></span>
        <span><span class="lead">龙</span>龙头</span><span><span class="unv">待核</span>说法未核实</span></div></div></div>
      <div class="tabs"><button data-view="chain" class="${VIEW === "chain" ? "on" : ""}">产业链图</button>${hasDom() ? `<button data-view="dom" class="${VIEW === "dom" ? "on" : ""}">国产化总览</button>` : ""}<button data-view="research" class="${VIEW === "research" ? "on" : ""}">行业研究</button></div>
      <div id="view">${VIEW === "chain" ? renderChain() : VIEW === "dom" ? renderDomTable() : renderResearch()}</div>`;
    if (VIEW === "chain") layoutChain();
  }

  document.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-close]")) return close();
    const co = t.closest("[data-co]"); if (co && !co.hasAttribute("tabindex")) return coModal(co.dataset.co);
    const sg = t.closest("[data-seg]"); if (sg) return segModal(sg.dataset.seg);
    const ds = t.closest("[data-dsort]"); if (ds) { const k = ds.dataset.dsort; DSORT = k === "lv" ? (DSORT === "lv" ? "lvr" : DSORT === "lvr" ? null : "lv") : (DSORT === k ? null : k); const y = scrollY; render(); scrollTo(0, y); return; }
    const gs = t.closest("[data-goseg]"); if (gs && !t.closest("[data-src]")) { VIEW = "chain"; history.replaceState(null, "", "#" + IND.id); render(); const el = document.getElementById("seg-" + gs.dataset.goseg); if (el) { el.scrollIntoView({block: "center", behavior: "smooth"}); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); } return; }
    const v = t.closest("[data-view]"); if (v) { VIEW = v.dataset.view; history.replaceState(null, "", "#" + IND.id + (VIEW === "chain" ? "" : "/" + VIEW)); render(); }
    const c = t.closest("[data-src]"); if (c && !$("#modal").hidden) { e.preventDefault(); }
    else if (c && VIEW !== "research") { e.preventDefault(); VIEW = "research"; render(); setTimeout(() => document.getElementById("src-" + c.dataset.src)?.scrollIntoView({block: "center"}), 0); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  let rsz; addEventListener("resize", () => { clearTimeout(rsz); rsz = setTimeout(layoutChain, 150); });
  const tip = $("#tip");
  document.addEventListener("mousemove", e => {
    const el = e.target.closest?.("[data-src],[data-tipt]");
    if (!el) { tip.hidden = true; return; }
    tip.innerHTML = el.dataset.src ? srcTip(el.dataset.src) : esc(el.dataset.tipt);
    tip.hidden = false;
    tip.style.left = Math.min(e.clientX + 12, innerWidth - 350) + "px"; tip.style.top = (e.clientY + 14) + "px";
  });

  // ---------- 首页 ----------
  function stats(ind) {
    const segs = [], cos = new Set(), a = new Set(), leaders = new Set(); let unv = 0;
    for (const st of ind.chain) for (const g of st.groups) for (const s of g.segments) {
      segs.push({stage: st.stage, color: st.color, s});
      for (const c of s.companies) {
        cos.add(c.id); if (COMP[c.id]?.market === "A") a.add(c.id);
        if (c.leader) leaders.add(c.id); if (isUnvIn(ind, c.s)) unv++;
      }
      for (const o of s.overseas) cos.add(o.id);
    }
    return {segs, cos: cos.size, a: a.size, leaders: [...leaders], unv};
  }
  const isUnvIn = (ind, ids) => !ids || !ids.length || ids.every(id => ind.sources[id]?.unverified);

  let HOMEQ = "", HOME = [];
  function homeCard(ind, st, hits) {
    const stages = ind.chain.map(x => {
      const n = x.groups.reduce((k, g) => k + g.segments.length, 0);
      return `<span class="stg ${x.color}"><b>${esc(x.stage)}</b>${n} 个环节</span>`;
    }).join("");
    const top = st.segs.filter(x => x.s.share?.v != null && !x.s.share.of && !x.s.share.in).sort((p, q) => q.s.share.v - p.s.share.v).slice(0, 3)
      .map(x => `<span class="cs">${esc(x.s.name)} <b class="num">${x.s.share.v}%</b></span>`).join("");
    const ld = st.leaders.map(id => esc(COMP[id]?.name || id)).join("、");
    const hitHtml = hits && hits.length ? `<div class="hits">${hits.map(h => `<div><b>${esc(COMP[h.id]?.name || h.id)}</b>${COMP[h.id]?.market === "A" ? ` <span class="num note">${esc(h.id)}</span>` : ` <span class="mk">${MK[COMP[h.id]?.market] || ""}</span>`}
      <span class="hseg">${h.where.map(w => esc(w)).join("；")}</span></div>`).join("")}</div>` : "";
    const href = hits && hits.length === 1 ? `#${ind.id}/co/${encodeURIComponent(hits[0].id)}` : `#${ind.id}`;
    return `<a class="icard" href="${href}">
      <div class="ich"><h2>${esc(ind.name)}</h2><span class="note">更新 ${esc(ind.updated)}</span></div>
      ${hitHtml}
      <p class="tag">${esc(ind.tagline)}</p>
      <div class="stgs">${stages}</div>
      ${top ? `<div class="row"><span class="lab">${ind.share_basis?.label ? "规模大头" : "成本大头"}</span><span>${top}</span></div>` : ""}
      <div class="row"><span class="lab">龙头</span><span>${ld || "暂未认定"}</span></div>
      <div class="ift"><span><b class="num">${st.cos}</b> 家公司（A股 <b class="num">${st.a}</b>）</span>
        ${st.unv ? `<span class="unv">${st.unv} 条说法待核实</span>` : ""}<span class="go">${hits && hits.length === 1 ? "看这家公司 →" : "查看产业链 →"}</span></div></a>`;
  }

  // 搜索：行业名/简介/环节名，或公司名/代码
  function search(q) {
    q = q.trim().toLowerCase();
    if (!q) return {list: HOME.map(x => ({...x, hits: null})), msg: ""};
    const coIds = Object.keys(COMP).filter(k => !k.startsWith("_") && (COMP[k].name.toLowerCase().includes(q) || (COMP[k].market === "A" && k.includes(q)) || (COMP[k].code || "").toLowerCase().includes(q)));
    const out = [];
    for (const x of HOME) {
      const ind = x.ind, segNames = x.st.segs.map(y => y.s.name).join(" ");
      const indHit = (ind.name + " " + ind.tagline + " " + segNames).toLowerCase().includes(q);
      const hits = [];
      for (const id of coIds) {
        const where = [];
        for (const st of ind.chain) for (const g of st.groups) for (const s of g.segments) {
          const c = s.companies.find(c => c.id === id);
          if (c) where.push(`${st.stage} · ${s.name}${c.leader ? "（龙头）" : ""}`);
          if (s.overseas.some(o => o.id === id)) where.push(`${st.stage} · ${s.name}（海外龙头）`);
        }
        if (where.length) hits.push({id, where});
      }
      if (indHit || hits.length) out.push({...x, hits});
    }
    const nCo = new Set(out.flatMap(x => x.hits.map(h => h.id)));
    let msg;
    if (!out.length) msg = coIds.length ? `找到公司「${coIds.map(k => COMP[k].name).slice(0, 5).join("、")}」，但还没有收录它的行业` : `没有找到和「${esc(q)}」相关的行业或公司`;
    else if (nCo.size) msg = `匹配到 ${nCo.size} 家公司，出现在下面 ${out.length} 个行业里`;
    else msg = `匹配到 ${out.length} 个行业`;
    return {list: out, msg};
  }

  function drawCards() {
    const {list, msg} = search(HOMEQ);
    $("#sres").textContent = msg;
    $("#icards").innerHTML = list.map(x => homeCard(x.ind, x.st, x.hits)).join("") || "";
  }

  function renderHome(inds) {
    HOME = inds.map(ind => ({ind, st: stats(ind)}));
    const nCo = new Set(), nA = new Set();
    for (const ind of inds) for (const st of ind.chain) for (const g of st.groups) for (const s of g.segments)
      for (const c of [...s.companies, ...s.overseas]) { nCo.add(c.id); if (COMP[c.id]?.market === "A") nA.add(c.id); }
    $("#app").innerHTML = `<header class="home-intro"><h1>行业产业链</h1>
      <p class="lede">按行业拆开上游、中游、下游，标出每个环节有哪些公司、谁是龙头、这个环节占整个产品多少成本，以及国产化程度、技术壁垒和与海外龙头的差距。每条说法都标出处和发布时间。</p>
      <div class="kstrip"><span>行业 <b class="num">${inds.length}</b></span><span>公司 <b class="num">${nCo.size}</b></span><span>A股 <b class="num">${nA.size}</b></span><span>行情数据 <b class="num">${esc(Q?.asof || "—")}</b>（每周更新）</span></div></header>
      <div class="sbox"><input id="q" type="search" placeholder="搜索行业或公司，如：固态电池、宁德时代、300750" autocomplete="off" value="${esc(HOMEQ)}"><span id="sres"></span></div>
      <div class="icards" id="icards"></div>
      <section class="howto"><h3>怎么看</h3><div class="legend">
        <span><button class="co" tabindex="-1"><span class="dot" style="color:var(--up)"></span>A股</button>可点开资料卡：市值、业绩、券商预测、主营构成</span>
        <span><button class="co ext" tabindex="-1"><span class="dot"></span>非A股<span class="mk">港/美/日/未上市</span></button>只列名字和一句话</span>
        <span><span class="lead">龙</span>龙头：先看市占率，其次看研报分析</span>
        <span><span class="unv">待核</span>说法来自参考资料，还没核实</span></div></section>`;
    $("#q").addEventListener("input", e => { HOMEQ = e.target.value; drawCards(); });
    drawCards();
  }

  let LIST = [];
  async function route() {
    close();
    const [hid, sub, arg] = location.hash.slice(1).split("/");
    const cur = LIST.find(x => x.id === hid);
    if (!cur) {
      const inds = (await Promise.all(LIST.map(x => get(`data/industries/${x.id}.json`)))).filter(Boolean);
      document.title = "行业产业链";
      renderHome(inds); scrollTo(0, 0); return;
    }
    VIEW = sub === "research" || sub === "dom" ? sub : "chain";
    IND = await get(`data/industries/${cur.id}.json`);
    SRC_NO = {}; let n = 1; for (const k of Object.keys(IND.sources)) if (!IND.sources[k].unverified) SRC_NO[k] = n++;
    document.title = IND.name + " · 行业产业链";
    render(); scrollTo(0, 0);
    if (sub === "co" && arg) { const id = decodeURIComponent(arg); if (COMP[id]) coModal(id); history.replaceState(null, "", "#" + IND.id); }
  }

  (async () => {
    LIST = await get("data/industries/index.json") || [];
    [COMP, Q] = await Promise.all([get("data/companies.json"), get("data/quotes.json")]);
    await route();
    window.addEventListener("hashchange", route);
  })();
})();
