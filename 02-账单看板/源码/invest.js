/* ============================================================
   投资账本：理财通 / 余额宝 / 零钱通 / 蚂蚁财富
   流水来自账单（分类=投资理财），市值与累计收益由用户填写
   ============================================================ */
(function(){
  var KEY = 'ledger.inv.v1';

  /* 虚构持仓示例。用户编辑的持仓会保存在浏览器中。 */
  var SEED = {
    asof: '2026-10-05',
    funds: { '理财通|示例基金': 100 },
    hold: { '理财通|示例基金': 2 },
    y: { '理财通': 2 }
  };

  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function save(){
    try{ localStorage.setItem(KEY, JSON.stringify(SNAP)); }catch(e){}
  }

  var SNAP = {}, raw = null;
  try{ raw = localStorage.getItem(KEY); }catch(e){}
  if(raw){
    try{ SNAP = JSON.parse(raw) || {}; }catch(e){ SNAP = {}; }
  }else{
    SNAP = { asof: SEED.asof, cash:{}, funds:clone(SEED.funds), hold:clone(SEED.hold), y:clone(SEED.y) };
    save();
  }
  if(!SNAP.cash)  SNAP.cash  = {};
  if(!SNAP.funds) SNAP.funds = {};
  if(!SNAP.hold)  SNAP.hold  = {};
  if(!SNAP.y)     SNAP.y     = {};

  var CASH_PLAT = { '余额宝':1, '零钱通':1 };
  var PLATS = ['余额宝','零钱通','理财通','蚂蚁财富'];
  var PCOLOR = { '余额宝':'#60a5fa', '零钱通':'#34d399', '理财通':'#5eead4', '蚂蚁财富':'#fbbf24', '其他':'#8b98a9' };

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];
    });
  }

  function platOf(r){
    var t = (r[9]||'') + ' ' + (r[10]||'') + ' ' + (r[8]||'');
    if(/余额宝|国寿安保/.test(t)) return '余额宝';
    if(/零钱通/.test(t)) return '零钱通';
    if(/理财通/.test(t)) return '理财通';
    if(/蚂蚁|基金/.test(t)) return '蚂蚁财富';
    return '其他';
  }
  function prodOf(r){
    var n = (r[10]||'').trim();
    n = n.replace(/-(买入|卖出|申购|赎回)$/, '')
         .replace(/^蚂蚁财富-/, '')
         .replace(/[-（(]蚂蚁[^)）]*[)）]$/, '');
    if(/^余额宝-\d{4}\.\d{2}\.\d{2}-收益发放$/.test(n)) return '余额宝收益';
    if(!n || n === '/'){
      if(r[9] && r[9] !== '/') return r[9];
      var t = (r[8]||'').trim();
      return (t && t !== '/') ? t : '未标注';
    }
    return n;
  }
  function dirOf(r){
    var t = (r[10]||'') + ' ' + (r[8]||'');
    if(/收益|分红|奖励/.test(t)) return 'yield';
    if(/卖出|赎回|转出|取出/.test(t)) return 'out';
    return 'in';
  }

  function agg(){
    var list = R.filter(function(r){ return r[7] === '投资理财'; });
    var plat = {}, prod = {}, yd = {};
    list.forEach(function(r){
      var p = platOf(r), d = dirOf(r), nm = prodOf(r), a = r[6];
      var P = plat[p] || (plat[p] = { n:0, in:0, out:0, y:0 });
      P.n++;
      if(d === 'in') P.in += a;
      else if(d === 'out') P.out += a;
      else P.y += a;

      if(d === 'yield'){
        if(p === '余额宝'){ yd[r[0]] = (yd[r[0]] || 0) + a; }
        return;
      }
      if(CASH_PLAT[p]) return;
      var k = p + '|' + nm;
      var Q = prod[k] || (prod[k] = { plat:p, name:nm, n:0, in:0, out:0, first:r[0], last:r[0] });
      Q.n++;
      if(d === 'in') Q.in += a; else Q.out += a;
      if(r[0] < Q.first) Q.first = r[0];
      if(r[0] > Q.last)  Q.last  = r[0];
    });
    return { list:list, plat:plat, prod:prod, yd:yd };
  }

  function num(v){ v = parseFloat(v); return isNaN(v) ? 0 : v; }

  function totals(A){
    var cash = 0, cashN = 0;
    ['余额宝','零钱通'].forEach(function(p){
      var v = num(SNAP.cash[p]);
      if(v > 0){ cash += v; cashN++; }
    });

    // 市值：以录入的持仓为准（含没有流水记录的活期+ / 短期+ / 余利宝）
    var mv = 0, mvN = 0, pnl = 0, pnlN = 0;
    Object.keys(SNAP.funds).forEach(function(k){
      var v = num(SNAP.funds[k]);
      if(v <= 0) return;
      mv += v; mvN++;
      if(SNAP.hold[k] != null){ pnl += num(SNAP.hold[k]); pnlN++; }
    });

    // 净投入只对有流水的产品有定义
    var net = 0;
    Object.keys(A.prod).forEach(function(k){ net += A.prod[k].in - A.prod[k].out; });

    // 累计收益：填了就用手填的（截图口径），没填沿用流水
    var y = 0, yN = 0;
    Object.keys(A.plat).forEach(function(p){
      var sv = SNAP.y[p];
      if(sv != null && sv !== ''){ y += num(sv); yN++; }
      else y += A.plat[p].y;
    });

    return {
      cash:cash, cashN:cashN, mv:mv, mvN:mvN, net:net, y:y, yN:yN, pnlN:pnlN,
      asset: cash + mv,
      pnl: pnlN ? pnl : (mvN ? mv - net : null)
    };
  }

  function renderKpi(A){
    var t = totals(A);
    var pnlCls = t.pnl === null ? 'na' : (t.pnl >= 0 ? 'up' : 'dn');
    var pnlTxt = t.pnl === null ? '待填市值' : ((t.pnl > 0 ? '+' : '') + fmt(t.pnl));
    var cost = t.pnl === null ? 0 : (t.mv - t.pnl);
    var pnlSub = t.pnl === null
      ? '填了下表的市值才有'
      : (cost > 0 ? (t.pnl / cost * 100).toFixed(2) + '% 收益率' : '按持仓收益合计');

    var el = document.getElementById('iv-kpi');
    if(!el) return;
    el.innerHTML =
      card('总资产', t.asset > 0 ? fmt(t.asset) : '待填', '已录 ' + t.mvN + ' 项持仓', t.asset > 0 ? '' : 'na') +
      card('持仓成本', t.pnl === null ? '—' : fmt(t.mv - t.pnl), '市值 − 浮动盈亏') +
      card('浮动盈亏', pnlTxt, pnlSub, pnlCls) +
      card('累计收益', fmt(t.y), 'App 持仓页 + 余额宝流水');

    function card(l, v, s, cls){
      return '<div class="iv-k"><div class="l">' + l + '</div>' +
             '<div class="v ' + (cls||'') + '">' + v + '</div>' +
             '<div class="s">' + (s||'&nbsp;') + '</div></div>';
    }

    var note = document.getElementById('iv-note');
    if(note){
      if(!t.mvN){
        note.innerHTML = '市值还没填。对着 App 的持仓页逐只填进下面的表格，填完即时算盈亏；数字只存本机。';
      }else{
        note.innerHTML = '已录入 <b>' + t.mvN + ' 项</b>持仓' +
          (SNAP.asof ? '，快照日期 <b>' + esc(SNAP.asof) + '</b>' : '') +
          '。改任一输入框即时重算，刷新后仍在。' +
          '<button class="iv-reset" onclick="window.__inv.reseed()">重置为示例持仓</button>';
      }
    }
  }

  function renderPlat(A){
    var el = document.getElementById('iv-plat');
    if(!el) return;
    var html = '';
    PLATS.forEach(function(p){
      var q = A.plat[p] || { n:0, in:0, out:0, y:0 };
      var cashLike = !!CASH_PLAT[p];
      html += '<div class="iv-p"><div class="t"><i style="background:' + (PCOLOR[p]||'#888') + '"></i>' + p + '</div>';
      if(cashLike){
        html += '<div class="r"><span>笔数</span><b>' + q.n + '</b></div>' +
                '<div class="r"><span>累计转入</span><b>' + fmt0(q.in) + '</b></div>' +
                '<div class="r"><span>累计转出</span><b>' + fmt0(q.out) + '</b></div>' +
                '<div class="r" style="color:var(--dim);font-size:11.5px;margin-top:2px">转入多为过账，余额看 App</div>';
      }else{
        var hMv = 0, hPnl = 0, hN = 0;
        Object.keys(SNAP.funds).forEach(function(k){
          if(k.split('|')[0] !== p) return;
          var v = num(SNAP.funds[k]);
          if(v <= 0) return;
          hMv += v; hN++;
          if(SNAP.hold[k] != null) hPnl += num(SNAP.hold[k]);
        });
        html += '<div class="r"><span>笔数</span><b>' + q.n + '</b></div>' +
                '<div class="r"><span>持有市值</span><b>' + (hMv > 0 ? fmt0(hMv) : '—') + '</b></div>' +
                '<div class="r"><span>持仓收益</span><b class="' + (hPnl >= 0 ? 'inc' : 'exp') + '">' +
                  (hPnl > 0 ? '+' : '') + fmt0(hPnl) + '</b></div>' +
                '<div class="r"><span>持有产品</span><b>' + hN + ' 只</b></div>';
      }
      if(cashLike){
        html += '<div class="fill"><label>当前余额（元）</label>' +
                '<input type="number" step="0.01" min="0" data-cash="' + p + '" ' +
                'value="' + (SNAP.cash[p] != null ? esc(SNAP.cash[p]) : '') + '" placeholder="对着 App 填"></div>';
      }else{
        html += '<div class="fill"><label>持有市值合计</label>' +
                '<div style="font-size:16px;font-weight:640;font-variant-numeric:tabular-nums">' +
                (hMv > 0 ? fmt(hMv) : '<span style="color:var(--dim);font-size:12.5px;font-weight:400">在下方表格逐只填</span>') +
                '</div></div>';
      }
      html += '</div>';
    });
    el.innerHTML = html;
    el.querySelectorAll('input[data-cash]').forEach(function(inp){
      inp.onchange = function(){
        SNAP.cash[inp.dataset.cash] = inp.value === '' ? null : num(inp.value);
        if(SNAP.cash[inp.dataset.cash] === null) delete SNAP.cash[inp.dataset.cash];
        save(); renderAll();
      };
    });
  }

  function fundRow(k, A){
    var q = A.prod[k];
    var plat = q ? q.plat : k.split('|')[0];
    var name = q ? q.name : k.split('|').slice(1).join('|');
    var net  = q ? (q.in - q.out) : null;
    var mv   = num(SNAP.funds[k]);
    var hold = (SNAP.hold[k] != null) ? num(SNAP.hold[k]) : null;
    var pnl = null, rate = null, src = '';

    if(mv > 0 && hold !== null){
      var cost = mv - hold;
      pnl = hold;
      rate = cost > 0 ? hold / cost * 100 : null;
      src = 'app';
    }else if(mv > 0 && net > 0){
      pnl = mv - net;
      rate = pnl / net * 100;
      src = 'flow';
    }

    // 流水是否完整：拿「市值 − 持仓收益」当真实成本，和流水净投入比。
    // 活期+ 只有 3 笔转入（¥3,150）、华安只有 1 笔（¥19），其余资金在账单里没有记录。
    var netOk = net !== null;
    if(mv > 0 && hold !== null){
      var realCost = mv - hold;
      netOk = net !== null && realCost > 0 && Math.abs(net - realCost) / realCost < 0.02;
    }
    return { k:k, plat:plat, name:name, net:net, netOk:netOk, mv:mv, hold:hold, pnl:pnl, rate:rate, src:src };
  }

  function renderFund(A){
    var el = document.getElementById('iv-fund');
    if(!el) return;

    // 有流水的产品 + 只在截图里出现、没有流水的产品（活期+ / 短期+ / 余利宝）
    var keys = Object.keys(A.prod);
    Object.keys(SNAP.funds).forEach(function(k){
      if(keys.indexOf(k) < 0) keys.push(k);
    });
    var rows = keys.map(function(k){ return fundRow(k, A); });
    var held = rows.filter(function(r){ return r.mv > 0; });
    var gone = rows.filter(function(r){ return r.mv <= 0; });
    held.sort(function(a, b){ return b.mv - a.mv; });
    gone.sort(function(a, b){ return (b.net || 0) - (a.net || 0); });

    if(!rows.length){
      el.innerHTML = '<tbody><tr><td class="iv-empty">还没有基金申赎记录</td></tr></tbody>';
      return;
    }

    var h = '<thead><tr><th class="l">产品</th><th class="l">平台</th>' +
            '<th title="只统计账单里抓到的申赎；部分产品流水不全，仅供参考">流水净投入</th>' +
            '<th>当前市值</th><th>盈亏</th><th>收益率</th></tr></thead><tbody>';

    function row(r){
      return '<tr' + (r.mv > 0 ? '' : ' class="dim"') + '>' +
        '<td class="l"><span class="pn" title="' + esc(r.name) + '">' + esc(r.name) + '</span>' +
          (r.src === 'app' ? '<span class="src" title="盈亏取自 App 持仓页">APP</span>' : '') + '</td>' +
        '<td class="l" style="color:var(--mut)">' + r.plat + '</td>' +
        '<td class="num">' + (function(){
          if(r.net === null) return '<span style="color:var(--dim)">—</span>';
          if(r.netOk) return fmt0(r.net);
          return '<span style="color:var(--dim);cursor:help" title="账单里只抓到 ' + fmt0(r.net) +
                 '，按市值与持仓收益倒推的实际成本约 ' + fmt0(r.mv - r.hold) + '">流水不全</span>';
        })() + '</td>' +
        '<td class="num"><input type="number" step="0.01" min="0" data-fund="' + esc(r.k) + '" ' +
          'value="' + (SNAP.funds[r.k] != null ? esc(SNAP.funds[r.k]) : '') + '" placeholder="市值"></td>' +
        '<td class="num ' + (r.pnl === null ? '' : (r.pnl >= 0 ? 'inc' : 'exp')) + '">' +
          (r.pnl === null ? '<span style="color:var(--dim)">—</span>' : (r.pnl > 0 ? '+' : '') + fmt(r.pnl)) + '</td>' +
        '<td class="num ' + (r.rate === null ? '' : (r.rate >= 0 ? 'inc' : 'exp')) + '">' +
          (r.rate === null ? '<span style="color:var(--dim)">—</span>' : (r.rate > 0 ? '+' : '') + r.rate.toFixed(2) + '%') + '</td>' +
        '</tr>';
    }

    held.forEach(function(r){ h += row(r); });
    if(gone.length){
      h += '<tr class="sect"><td colspan="6">历史申赎 · 已无市值（只剩流水记录，不计入合计）</td></tr>';
      gone.forEach(function(r){ h += row(r); });
    }

    // 合计只算当前持有 —— 已清仓产品的净投入和市值无关，混进来会算出假盈亏
    var tMv = 0, tPnl = 0, pnlN = 0;
    held.forEach(function(r){
      tMv += r.mv;
      if(r.pnl !== null){ tPnl += r.pnl; pnlN++; }
    });
    var tCost = tMv - tPnl;
    var tRate = (pnlN && tCost > 0) ? tPnl / tCost * 100 : null;

    h += '<tr class="tot"><td class="l">当前持有</td><td class="l"></td>' +
         '<td class="num" title="流水不全，不参与合计">—</td>' +
         '<td class="num">' + fmt0(tMv) + '</td>' +
         '<td class="num ' + (tPnl >= 0 ? 'inc' : 'exp') + '">' + (tPnl > 0 ? '+' : '') + fmt0(tPnl) + '</td>' +
         '<td class="num ' + (tRate === null ? '' : (tRate >= 0 ? 'inc' : 'exp')) + '">' +
           (tRate === null ? '—' : (tRate > 0 ? '+' : '') + tRate.toFixed(2) + '%') + '</td></tr>';

    el.innerHTML = h + '</tbody>';
    el.querySelectorAll('input[data-fund]').forEach(function(inp){
      inp.onchange = function(){
        var k = inp.dataset.fund;
        if(inp.value === ''){ delete SNAP.funds[k]; }
        else SNAP.funds[k] = num(inp.value);
        SNAP.asof = '手动更新';
        save(); renderAll();
      };
    });
  }

  function renderYield(A){
    var el = document.getElementById('iv-yield');
    var kp = document.getElementById('iv-yield-kpi');
    if(!el) return;
    var days = Object.keys(A.yd).sort();
    if(days.length < 2){
      el.innerHTML = '<div class="iv-empty">没有足够的收益记录</div>';
      if(kp) kp.innerHTML = '';
      return;
    }
    var cum = 0, pts = days.map(function(d){ cum += A.yd[d]; return { d:d, v:cum, day:A.yd[d] }; });
    var max = pts[pts.length - 1].v || 1;
    var W = 900, H = 210, L = 58, Rr = 18, T = 16, B = 26;
    var iw = W - L - Rr, ih = H - T - B;
    function X(i){ return L + (pts.length === 1 ? iw/2 : iw * i / (pts.length - 1)); }
    function Y(v){ return T + ih - ih * (v / max); }

    var line = pts.map(function(p, i){ return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1); }).join(' ');
    var area = line + ' L' + X(pts.length-1).toFixed(1) + ' ' + (T+ih) + ' L' + X(0).toFixed(1) + ' ' + (T+ih) + ' Z';

    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" ' +
            'font-family="system-ui,sans-serif">';
    [0, .5, 1].forEach(function(f){
      var y = T + ih * (1 - f);
      s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W-Rr) + '" y2="' + y + '" stroke="#1b2532" stroke-width="1"/>';
      s += '<text x="' + (L-10) + '" y="' + (y+4) + '" font-size="11" fill="#5f6d7e" text-anchor="end">¥' + (max*f).toFixed(2) + '</text>';
    });
    s += '<path d="' + area + '" fill="rgba(94,234,212,.10)"/>';
    s += '<path d="' + line + '" fill="none" stroke="#5eead4" stroke-width="2" stroke-linejoin="round"/>';
    var last = pts[pts.length-1];
    s += '<circle cx="' + X(pts.length-1).toFixed(1) + '" cy="' + Y(last.v).toFixed(1) + '" r="3.5" fill="#5eead4"/>';
    s += '<text x="' + L + '" y="' + (H-6) + '" font-size="11" fill="#5f6d7e">' + days[0] + '</text>';
    s += '<text x="' + (W-Rr) + '" y="' + (H-6) + '" font-size="11" fill="#5f6d7e" text-anchor="end">' + days[days.length-1] + '</text>';
    s += '</svg>';
    el.innerHTML = s;

    if(kp){
      var total = pts[pts.length-1].v;
      var best = pts.slice().sort(function(a,b){ return b.day - a.day; })[0];
      var avgDay = total / days.length;
      kp.innerHTML = '<span>累计收益 <b class="u">¥' + total.toFixed(2) + '</b></span>' +
                     '<span>记账天数 <b>' + days.length + '</b></span>' +
                     '<span>日均 <b>¥' + avgDay.toFixed(3) + '</b></span>' +
                     '<span>单日最高 <b>¥' + best.day.toFixed(2) + '</b>（' + best.d + '）</span>';
    }
  }

  function renderFlow(A){
    var el = document.getElementById('iv-flow');
    var sel = document.getElementById('iv-f-plat');
    var cnt = document.getElementById('iv-flow-cnt');
    if(!el) return;
    if(sel && !sel.dataset.init){
      sel.innerHTML = '<option value="">全部平台</option>' +
        PLATS.map(function(p){ return '<option value="' + p + '">' + p + '</option>'; }).join('');
      sel.dataset.init = '1';
      sel.onchange = function(){ renderFlow(agg()); };
    }
    var fp = sel ? sel.value : '';
    var rows = A.list.filter(function(r){ return dirOf(r) !== 'yield'; })
                    .filter(function(r){ return !fp || platOf(r) === fp; })
                    .sort(function(a,b){
                      if(a[0] === b[0]) return (b[1]||'') > (a[1]||'') ? 1 : -1;
                      return a[0] < b[0] ? 1 : -1;
                    });
    if(cnt) cnt.textContent = '共 ' + rows.length + ' 笔申赎 / 转账';
    var show = rows.slice(0, 60);
    var h = '<thead><tr><th class="l">日期</th><th class="l">平台</th><th class="l">产品 / 说明</th>' +
            '<th class="l">方向</th><th>金额</th></tr></thead><tbody>';
    if(!show.length){
      h += '<tr><td colspan="5" class="iv-empty">该平台没有记录</td></tr>';
    }
    show.forEach(function(r){
      var d = dirOf(r), p = platOf(r), nm = prodOf(r);
      var tag = d === 'in'
        ? '<span style="color:var(--inc)">买入 / 转入</span>'
        : '<span style="color:var(--exp)">卖出 / 转出</span>';
      h += '<tr><td class="l" style="color:var(--mut)">' + r[0] + '</td>' +
           '<td class="l"><span class="tag">' + p + '</span></td>' +
           '<td class="l"><span class="pn" title="' + esc(nm) + '">' + esc(nm) + '</span></td>' +
           '<td class="l">' + tag + '</td>' +
           '<td class="num ' + (d === 'in' ? 'inc' : 'exp') + '">' + fmt(r[6]) + '</td></tr>';
    });
    el.innerHTML = h + '</tbody>';
  }

  function renderAll(){
    var A = agg();
    renderKpi(A);
    renderPlat(A);
    renderFund(A);
    renderYield(A);
    renderFlow(A);
  }

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', renderAll);
  }else{
    renderAll();
  }

  if(window.__onCatChange){
    window.__onCatChange(function(){ renderAll(); });
  }

  window.__inv = {
    key: KEY,
    snap: function(){ return SNAP; },
    seed: function(){ return SEED; },
    clear: function(){ SNAP = { cash:{}, funds:{}, hold:{}, y:{} }; save(); renderAll(); },
    reseed: function(){
      SNAP = { asof: SEED.asof, cash:{}, funds:clone(SEED.funds), hold:clone(SEED.hold), y:clone(SEED.y) };
      save(); renderAll();
    }
  };
})();
