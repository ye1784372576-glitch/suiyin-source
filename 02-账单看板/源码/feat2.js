/* ============================================================
   v4 功能：支出结构体检 / 区间对比 / 明细 CSV 导出
   自包含 IIFE，不依赖主脚本与 feat.js 的全局变量
   ============================================================ */
(function(){
'use strict';

var D = window.DATA, R = D.rows, META = D.meta;
var $  = function(s, r){ return (r||document).querySelector(s); };
var $$ = function(s, r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); };

function fmt(n){
  return (n<0?'-':'') + '\u00a5' + Math.abs(n).toLocaleString('zh-CN',
    {minimumFractionDigits:2, maximumFractionDigits:2});
}
function fmt0(n){
  return (n<0?'-':'') + '\u00a5' + Math.round(Math.abs(n)).toLocaleString('zh-CN');
}
function pct(a,b){ return b ? (a/b*100).toFixed(1)+'%' : '0%'; }
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];
  });
}
function pad2(n){ return (n<10?'0':'')+n; }
function ymd(d){ return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); }
function d2(s){ return new Date(s+'T00:00:00'); }
function dayGap(a,b){ return Math.round((d2(b)-d2(a))/864e5)+1; }
function monthEnd(m){ var p=m.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
function addMonths(m, k){
  var p=m.split('-'), y=+p[0], mo=+p[1]-1+k;
  y += Math.floor(mo/12); mo = ((mo%12)+12)%12;
  return y+'-'+pad2(mo+1);
}

var MONTHS = Object.keys(D.monthly).sort();
var LAST   = MONTHS[MONTHS.length-1];
var FIRST  = MONTHS[0];
var END    = META.last;

/* ============================================================
   0. 通用折线图（SVG 字符串）
   ============================================================ */
function lineChart(cfg){
  var W = 780, H = cfg.h || 250;
  var padL = 54, padR = 18, padT = 16, padB = 28;
  var iw = W - padL - padR, ih = H - padT - padB;
  var series = cfg.series, xmax = cfg.xmax || 1, ymax = cfg.ymax || 1;
  var s = '<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" style="max-height:'+H+'px">';

  // 网格与 y 轴刻度
  for(var g=0; g<=4; g++){
    var yy = padT + ih - ih*g/4, val = ymax*g/4;
    s += '<line x1="'+padL+'" y1="'+yy.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+yy.toFixed(1)+
         '" stroke="rgba(255,255,255,'+(g===0?'.14':'.055')+')" stroke-width="1"/>';
    var lab = cfg.yfmt ? cfg.yfmt(val) : fmt0(val);
    s += '<text x="'+(padL-9)+'" y="'+(yy+3.5).toFixed(1)+'" fill="#5f6d7e" font-size="10.5" text-anchor="end">'+lab+'</text>';
  }
  // x 轴刻度
  (cfg.xticks||[]).forEach(function(t){
    var xx = padL + iw*(t.v/xmax);
    s += '<line x1="'+xx.toFixed(1)+'" y1="'+(padT+ih)+'" x2="'+xx.toFixed(1)+'" y2="'+(padT+ih+4)+
         '" stroke="rgba(255,255,255,.14)"/>';
    s += '<text x="'+xx.toFixed(1)+'" y="'+(H-8)+'" fill="#5f6d7e" font-size="10.5" text-anchor="middle">'+t.label+'</text>';
  });
  // 折线
  series.forEach(function(se){
    var pts = se.pts.filter(function(p){ return p[1] !== null; });
    if(!pts.length) return;
    var dd = pts.map(function(p, i){
      var x = padL + iw*(p[0]/xmax), y = padT + ih - ih*(p[1]/ymax);
      return (i?'L':'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
    if(se.fill){
      var x0 = padL + iw*(pts[0][0]/xmax), xn = padL + iw*(pts[pts.length-1][0]/xmax);
      var yb = padT + ih;
      s += '<path d="'+dd+' L'+xn.toFixed(1)+' '+yb+' L'+x0.toFixed(1)+' '+yb+' Z" fill="'+se.color+'" opacity=".07"/>';
    }
    s += '<path d="'+dd+'" fill="none" stroke="'+se.color+'" stroke-width="'+(se.w||1.9)+
         '" stroke-linejoin="round" stroke-linecap="round"'+(se.dash?' stroke-dasharray="5 4"':'')+'/>';
    if(se.dots){
      pts.forEach(function(p){
        var x = padL + iw*(p[0]/xmax), y = padT + ih - ih*(p[1]/ymax);
        s += '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="2.6" fill="'+se.color+'"/>';
      });
    }
  });
  s += '</svg>';
  return s;
}

/* ============================================================
   1. 支出结构体检
   ============================================================ */
var TKEY = 'ledger.tier.v1';
var TN = { need:'必需', want:'想要', rare:'偶发' };
var TDEF = {
  '餐饮':'need', '生活日用':'need', '交通出行':'need', '通讯':'need', '生活服务':'need',
  '居住':'need', '教育学习':'need', '医疗健康':'need', '社会保障':'need',
  '购物':'want', '休闲娱乐':'want', '酒店旅行':'want', '服饰美容':'want', '其他':'want',
  '人情往来':'rare', '公益捐赠':'rare', '投资理财':'rare', '退款':'rare'
};
var CATS = META.cats.slice();

function loadTier(){
  var t = null;
  try{ t = JSON.parse(localStorage.getItem(TKEY) || 'null'); }catch(e){ t = null; }
  if(!t || typeof t !== 'object') t = {};
  CATS.forEach(function(c){ if(!t[c]) t[c] = TDEF[c] || 'want'; });
  return t;
}
function saveTier(t){ try{ localStorage.setItem(TKEY, JSON.stringify(t)); }catch(e){} }
var TIER = loadTier();

var ST = { range:'school' };

function stBounds(){
  if(ST.range === 'school') return ['2026-09-10', END];
  if(ST.range === 'm3')     return [addMonths(LAST, -2)+'-01', END];
  if(ST.range === 'year')   return [LAST.slice(0,4)+'-01-01', END];
  return [META.first, END];
}
function inRange(a, b){
  return R.filter(function(r){ return r[0] >= a && r[0] <= b; });
}

function renderStruct(){
  var rg = stBounds(), a = rg[0], b = rg[1];
  var rows = inRange(a, b);
  var exp  = rows.filter(function(r){ return r[5] === '\u652f\u51fa'; });
  var inc  = rows.filter(function(r){ return r[5] === '\u6536\u5165'; });
  var totE = exp.reduce(function(s,r){ return s+r[6]; }, 0);
  var totI = inc.reduce(function(s,r){ return s+r[6]; }, 0);
  var days = dayGap(a, b);

  $('#st-range-txt').textContent = a + ' ~ ' + b + ' · ' + days + ' 天 · ' + exp.length + ' 笔支出';

  // ---- 三档金额 ----
  var agg = { need:{amt:0,n:0}, want:{amt:0,n:0}, rare:{amt:0,n:0} };
  exp.forEach(function(r){
    var k = TIER[r[7]] || 'want';
    agg[k].amt += r[6]; agg[k].n += 1;
  });

  var barH = '';
  ['need','want','rare'].forEach(function(k){
    var w = totE ? agg[k].amt/totE*100 : 0;
    if(w <= 0) return;
    barH += '<i class="'+k+'" style="width:'+w.toFixed(2)+'%">'+(w>=9 ? Math.round(w)+'%' : '')+'</i>';
  });
  $('#st-bar').innerHTML = barH;

  var maxT = Math.max(agg.need.amt, agg.want.amt, agg.rare.amt, 1);
  var cards = '';
  ['need','want','rare'].forEach(function(k){
    var o = agg[k], sh = totE ? o.amt/totE*100 : 0;
    var ref = k === 'need' ? '常见区间 50–60%' : k === 'want' ? '常见区间 25–35%' : '越少越稳';
    cards += '<div class="tier '+k+'">'+
      '<div class="k"><span>'+TN[k]+'</span><em>'+o.n+' 笔</em></div>'+
      '<div class="v">'+fmt0(o.amt)+'</div>'+
      '<div class="p">占支出 '+sh.toFixed(1)+'% · 日均 '+fmt0(o.amt/days)+' · '+ref+'</div>'+
      '<div class="tk"><i style="width:'+(o.amt/maxT*100).toFixed(1)+'%"></i></div>'+
    '</div>';
  });
  $('#st-tiers').innerHTML = cards;

  // ---- 分档 chip ----
  var byCat = {};
  exp.forEach(function(r){ byCat[r[7]] = (byCat[r[7]] || 0) + r[6]; });
  var list = CATS.slice().sort(function(x,y){ return (byCat[y]||0) - (byCat[x]||0); });
  $('#st-chips').innerHTML = list.map(function(c){
    return '<button class="tchip '+TIER[c]+'" data-cat="'+esc(c)+'"><i></i><b>'+esc(c)+'</b>'+
      '<span style="color:var(--dim);font-size:11px">'+fmt0(byCat[c]||0)+'</span></button>';
  }).join('');
  $$('#st-chips .tchip').forEach(function(b){
    b.onclick = function(){
      var c = b.dataset.cat;
      TIER[c] = TIER[c] === 'need' ? 'want' : TIER[c] === 'want' ? 'rare' : 'need';
      saveTier(TIER); renderStruct();
    };
  });

  // ---- 结余 ----
  var net = totI - totE;
  var wealth = rows.filter(function(r){ return r[5] === '\u4e0d\u8ba1\u6536\u652f' && r[7] === '\u6295\u8d44\u7406\u8d22'; })
                   .reduce(function(s,r){ return s+r[6]; }, 0);
  $('#st-save').innerHTML =
    '<div><div class="k">收入</div><div class="v inc">'+fmt0(totI)+'</div>'+
      '<div class="s">'+inc.length+' 笔</div></div>'+
    '<div><div class="k">支出</div><div class="v exp">'+fmt0(totE)+'</div>'+
      '<div class="s">'+exp.length+' 笔</div></div>'+
    '<div><div class="k">净结余</div><div class="v '+(net>=0?'big':'')+'"'+(net<0?' style="color:var(--inc)"':'')+'>'+
      (net>=0?'+':'')+fmt0(net)+'</div>'+
      '<div class="s">储蓄率 '+pct(net, totI)+'</div></div>';
  $('#st-save-note').innerHTML =
    '<div style="font-size:12px;color:var(--dim);line-height:1.85;margin-top:4px">'+
    '收入几乎全部来自家人转账与红包，属于「按笔给」而非「按月发」，因此'+
    '储蓄率在这里的正确读法是<b style="color:var(--mut)">「这个区间家里给的钱还剩多少」</b>，'+
    '不是投资回报。'+
    (wealth > 0 ? '<br>另有 <b style="color:var(--mut)">'+fmt0(wealth)+'</b> 元记为「不计收支」的理财申赎，'+
      '是从零钱搬进零钱通/理财通的本金搬移，申赎双向都在账上，<b style="color:var(--mut)">不能当作储蓄额</b>。' : '')+
    '</div>';

  // ---- 工作日 vs 周末 ----
  var wd = { w:{amt:0,d:{}}, e:{amt:0,d:{}} };
  exp.forEach(function(r){
    var dow = d2(r[0]).getDay();
    var k = (dow === 0 || dow === 6) ? 'e' : 'w';
    wd[k].amt += r[6];
    wd[k].d[r[0]] = 1;
  });
  var wD = Object.keys(wd.w.d).length, eD = Object.keys(wd.e.d).length;
  var wA = wD ? wd.w.amt/wD : 0, eA = eD ? wd.e.amt/eD : 0;
  var wMax = Math.max(wA, eA, 1);
  $('#st-wd').innerHTML =
    '<div class="bar"><div class="nm">工作日</div><div class="tr"><div class="fl" style="width:'+
      (wA/wMax*100).toFixed(1)+'%;background:linear-gradient(90deg,#0f766e,#5eead4)"></div></div>'+
      '<div class="vl">'+fmt0(wA)+'<em>/天</em></div></div>'+
    '<div class="bar"><div class="nm">周末</div><div class="tr"><div class="fl" style="width:'+
      (eA/wMax*100).toFixed(1)+'%;background:linear-gradient(90deg,#92400e,#fbbf24)"></div></div>'+
      '<div class="vl">'+fmt0(eA)+'<em>/天</em></div></div>';
  var ratio = wA ? (eA/wA) : 0;
  $('#st-wd-note').innerHTML =
    '工作日 '+wD+' 天 / 周末与假日 '+eD+' 天。周末日均是工作日的 <b style="color:'+
    (ratio >= 1.15 ? 'var(--amb)' : 'var(--mut)')+'">'+ratio.toFixed(2)+' 倍</b>。'+
    (ratio >= 1.4 ? '周末是明显的花钱高峰，控制周末比控制食堂有效得多。'
     : ratio >= 1.05 ? '周末略高，但差距不大，说明开销主要是日常刚需。'
     : '周末反而更省，钱基本花在在校期间。');

  // ---- 餐饮单笔均价（始终用全区间，不受上方区间限制） ----
  var price = {};
  R.forEach(function(r){
    if(r[5] !== '\u652f\u51fa' || r[7] !== '\u9910\u996e') return;
    if(r[0] < '2025-01-01') return;
    var party = String(r[9] || ''), desc = String(r[10] || '');
    if(/\u5145\u503c/.test(desc) && /\u5927\u5b66|\u5b66\u9662|\u6821/.test(party)) return; // 饭卡充值不是一次消费
    if(r[6] >= 300) return;   // 大额聚餐/囤券单列，避免把均价拉飞
    var m = r[2];
    var o = price[m] || (price[m] = { s:0, n:0 });
    o.s += r[6]; o.n += 1;
  });
  var pm = Object.keys(price).sort().filter(function(m){ return price[m].n >= 3; });
  if(pm.length >= 2){
    var pv = pm.map(function(m){ return price[m].s / price[m].n; });
    var pMax = Math.max.apply(null, pv) * 1.15;
    var ticks = [];
    pm.forEach(function(m, i){ if(i % Math.ceil(pm.length/7) === 0 || i === pm.length-1) ticks.push({v:i, label:m.slice(2)}); });
    $('#st-price').innerHTML = lineChart({
      h:230, xmax: Math.max(1, pm.length-1), ymax: pMax,
      yfmt: function(v){ return '\u00a5'+v.toFixed(0); },
      xticks: ticks,
      series: [{ name:'均价', color:'#34d399', w:2, fill:true, dots:true,
                 pts: pv.map(function(v,i){ return [i, v]; }) }]
    });
    var first = pv[0], lastP = pv[pv.length-1];
    var el = $('#st-price-note');
    if(el) el.innerHTML = '全区间（2025-01 起）每次吃饭的平均金额，已剔除饭卡充值与 300 元以上聚餐，只统计当月样本 ≥3 笔的月份。'+
      '从 '+pm[0]+' 的 '+fmt(first)+' 到 '+pm[pm.length-1]+' 的 '+fmt(lastP)+'，'+
      (lastP >= first ? '涨了 ' : '降了 ')+Math.abs((lastP/first-1)*100).toFixed(0)+'%。';
  } else {
    $('#st-price').innerHTML = '<div style="color:var(--dim);font-size:12.5px;padding:20px 0">样本不足</div>';
  }

  // ---- 钱从哪来 ----
  var ip = {};
  inc.forEach(function(r){
    var k = r[9] || '(未知)';
    ip[k] = (ip[k] || 0) + r[6];
  });
  var ipTop = Object.keys(ip).sort(function(x,y){ return ip[y]-ip[x]; }).slice(0, 6);
  var ipMax = ipTop.length ? Math.max.apply(null, ipTop.map(function(k){ return ip[k]; })) : 1;
  var other = Object.keys(ip).reduce(function(s,k){
    return ipTop.indexOf(k) < 0 ? s + ip[k] : s;
  }, 0);
  var hI = ipTop.map(function(k){
    return '<div class="bar"><div class="nm">'+esc(k)+'</div><div class="tr"><div class="fl" style="width:'+
      (ip[k]/ipMax*100).toFixed(1)+'%;background:linear-gradient(90deg,#991b1b,#f4726b)"></div></div>'+
      '<div class="vl">'+fmt0(ip[k])+'<em>'+pct(ip[k], totI)+'</em></div></div>';
  }).join('');
  if(other > 0){
    hI += '<div class="bar"><div class="nm">其他 '+(Object.keys(ip).length - ipTop.length)+' 个来源</div>'+
      '<div class="tr"><div class="fl" style="width:'+(other/ipMax*100).toFixed(1)+
      '%;background:linear-gradient(90deg,#3f4a58,#8b98a9)"></div></div>'+
      '<div class="vl">'+fmt0(other)+'<em>'+pct(other, totI)+'</em></div></div>';
  }
  $('#st-inc').innerHTML = hI || '<div style="color:var(--dim);font-size:12.5px">区间内无收入</div>';

  // ---- 数据体检 ----
  var dayMap = {};
  rows.forEach(function(r){ (dayMap[r[0]] = dayMap[r[0]] || {})[r[4]] = 1; });
  var covered = Object.keys(dayMap).length;
  var both = Object.keys(dayMap).filter(function(d){ return dayMap[d]['\u5fae\u4fe1'] && dayMap[d]['\u652f\u4ed8\u5b9d']; }).length;
  var big = exp.reduce(function(m,r){ return r[6] > m ? r[6] : m; }, 0);
  var bigR = exp.filter(function(r){ return r[6] === big; })[0];
  var misc = exp.filter(function(r){ return r[7] === '\u5176\u4ed6'; });
  var miscA = misc.reduce(function(s,r){ return s+r[6]; }, 0);
  var dailyMap = {};
  exp.forEach(function(r){ dailyMap[r[0]] = (dailyMap[r[0]] || 0) + r[6]; });
  var peakD = Object.keys(dailyMap).sort(function(x,y){ return dailyMap[y]-dailyMap[x]; })[0];

  var items = [
    ['区间天数', days+' 天', 'ok'],
    ['有记录的天数', covered+' 天（'+(covered/days*100).toFixed(0)+'%）', covered/days < .8 ? 'warn' : 'ok'],
    ['微信 + 支付宝齐全', both+' 天', both/days < .5 ? 'warn' : 'ok'],
    ['最大单笔', big ? fmt0(big)+' · '+esc(String(bigR[9]||'').slice(0,10)) : '—', 'ok'],
    ['单日最高', peakD ? fmt0(dailyMap[peakD])+' · '+peakD : '—', 'ok'],
    ['「其他」类占比', pct(miscA, totE)+'（'+misc.length+' 笔）', miscA/totE > .15 ? 'warn' : 'ok']
  ];
  $('#st-hlth').innerHTML = items.map(function(it){
    return '<div class="it"><span>'+it[0]+'</span><b class="'+it[2]+'">'+it[1]+'</b></div>';
  }).join('');
}

/* ============================================================
   2. 区间对比
   ============================================================ */
var CP = { a:'', b:'' };

function cpMonthRows(m){
  return R.filter(function(r){ return r[2] === m; });
}
function cpStat(m){
  var rows = cpMonthRows(m);
  var exp = rows.filter(function(r){ return r[5] === '\u652f\u51fa'; });
  var inc = rows.filter(function(r){ return r[5] === '\u6536\u5165'; });
  var amt = exp.reduce(function(s,r){ return s+r[6]; }, 0);
  var incA = inc.reduce(function(s,r){ return s+r[6]; }, 0);
  var isLast = m === LAST;
  var el = isLast ? +END.slice(8,10) : monthEnd(m);
  var cum = [], run = 0, byDay = {};
  exp.forEach(function(r){ byDay[+r[0].slice(8,10)] = (byDay[+r[0].slice(8,10)] || 0) + r[6]; });
  for(var i=1; i<=monthEnd(m); i++){
    if(byDay[i]) run += byDay[i];
    cum.push([i, i <= el ? run : null]);
  }
  var cat = {};
  exp.forEach(function(r){ cat[r[7]] = (cat[r[7]] || 0) + r[6]; });
  var party = {};
  exp.forEach(function(r){ var k = r[9] || '(未知)'; party[k] = (party[k] || 0) + r[6]; });
  return { m:m, amt:amt, incA:incA, n:exp.length, el:el, cum:cum, cat:cat, party:party,
           avg: exp.length ? amt/exp.length : 0, per: el ? amt/el : 0 };
}

function cpDelta(a, b){
  if(!a) return '<span class="dif">—</span>';
  var d = (b - a) / a * 100;
  var cls = d > 0 ? 'up' : d < 0 ? 'dn' : '';
  return '<span class="dif '+cls+'">'+(d>=0?'+':'')+d.toFixed(1)+'%</span>';
}

function renderCp(){
  var A = cpStat(CP.a), B = cpStat(CP.b);
  var xmax = Math.max(monthEnd(CP.a), monthEnd(CP.b));
  var ymax = Math.max(A.amt, B.amt, 1) * 1.08;

  var partialA = A.el < monthEnd(CP.a), partialB = B.el < monthEnd(CP.b);
  $('#cp-kpi').innerHTML =
    '<div><div class="k">支出 A · '+CP.a+'</div><div class="v exp">'+fmt0(A.amt)+'</div>'+
      '<div class="s">'+A.n+' 笔 · 日均 '+fmt0(A.per)+(partialA?' · 未满月':'')+'</div></div>'+
    '<div><div class="k">支出 B · '+CP.b+'</div><div class="v exp">'+fmt0(B.amt)+'</div>'+
      '<div class="s">'+B.n+' 笔 · 日均 '+fmt0(B.per)+(partialB?' · 未满月':'')+'</div></div>'+
    (function(){
      // 任一侧未满月时，总额差不可比（会被天数摊平），主数字改用「日均」
      var anyPartial = partialA || partialB;
      if(anyPartial){
        var dp = B.per - A.per;
        return '<div><div class="k">日均 B 相对 A</div>'+
               '<div class="v" style="color:'+(dp>=0?'var(--amb)':'var(--exp)')+'">'+
               (dp>=0?'+':'-')+fmt0(Math.abs(dp))+'/天</div>'+
               '<div class="s">日均 '+cpDelta(A.per, B.per)+
               ' · 合计 '+cpDelta(A.amt, B.amt)+
               '<br><span style="color:var(--dim)">有一侧未满月，合计差受天数影响，看日均更准</span></div></div>';
      }
      return '<div><div class="k">B 相对 A</div><div class="v">'+(B.amt-A.amt>=0?'+':'')+fmt0(B.amt-A.amt)+'</div>'+
        '<div class="s">合计 '+cpDelta(A.amt, B.amt)+' · 日均 '+cpDelta(A.per, B.per)+
        ' · 单笔 '+cpDelta(A.avg, B.avg)+'</div></div>';
    })();

  $('#cp-curve').innerHTML = lineChart({
    h:270, xmax: xmax, ymax: ymax,
    yfmt: function(v){ return v >= 10000 ? (v/1000).toFixed(1)+'k' : v.toFixed(0); },
    xticks: [1,5,10,15,20,25,xmax].filter(function(v,i,arr){ return v<=xmax && arr.indexOf(v)===i; })
      .map(function(v){ return {v:v, label:v+'日'}; }),
    series: [
      { name:'A', color:'#8b98a9', w:1.8, dash:true, fill:false, pts:A.cum },
      { name:'B', color:'#34d399', w:2.2, fill:true, pts:B.cum }
    ]
  });
  $('#cp-line').innerHTML =
    '<span><i style="background:#8b98a9"></i>'+CP.a+'（'+A.el+' 天）</span>'+
    '<span><i style="background:#34d399"></i>'+CP.b+'（'+B.el+' 天）</span>'+
    '<span style="color:var(--dim)">·虚线为 A，实线为 B；曲线陡的那段就是钱集中花出去的日子</span>';

  // 分类差异
  var cats = Object.keys(A.cat).concat(Object.keys(B.cat));
  cats = cats.filter(function(c,i){ return cats.indexOf(c) === i; });
  cats = cats.map(function(c){
    var x = A.cat[c] || 0, y = B.cat[c] || 0;
    return { c:c, a:x, b:y, d:y-x };
  }).sort(function(x,y){ return Math.abs(y.d) - Math.abs(x.d); });
  var dMax = Math.max.apply(null, cats.map(function(x){ return Math.abs(x.d); }).concat([1]));
  var h = '<table><thead><tr><th class="l">分类</th><th>A</th><th>B</th><th>差额</th><th class="l" style="width:26%">变化</th></tr></thead><tbody>';
  cats.forEach(function(x){
    if(x.a === 0 && x.b === 0) return;
    if(Math.abs(x.d) < 0.01 && x.a === 0) return;
    h += '<tr><td class="l">'+esc(x.c)+'</td>'+
      '<td class="num" style="color:var(--mut)">'+(x.a?fmt0(x.a):'—')+'</td>'+
      '<td class="num" style="color:var(--mut)">'+(x.b?fmt0(x.b):'—')+'</td>'+
      '<td class="num" style="color:'+(x.d>0?'var(--inc)':'var(--exp)')+'">'+(x.d>0?'+':'')+fmt0(x.d)+'</td>'+
      '<td class="l"><div class="dbar"><i class="'+(x.d<0?'dn':'')+'" style="width:'+
        (Math.abs(x.d)/dMax*100).toFixed(1)+'%"></i></div></td></tr>';
  });
  $('#cp-cat').innerHTML = h + '</tbody></table>';

  // 新增 / 消失商户
  var pa = Object.keys(A.party), pb = Object.keys(B.party);
  var newly = pb.filter(function(k){ return pa.indexOf(k) < 0; })
                .sort(function(x,y){ return B.party[y]-B.party[x]; }).slice(0, 8);
  var gone  = pa.filter(function(k){ return pb.indexOf(k) < 0; })
                .sort(function(x,y){ return A.party[y]-A.party[x]; }).slice(0, 8);
  function tbl(list, src, col){
    if(!list.length) return '<div style="color:var(--dim);font-size:12.5px;padding:8px 0">无</div>';
    var s = '<table><thead><tr><th class="l">交易对方</th><th>金额</th></tr></thead><tbody>';
    list.forEach(function(k){
      s += '<tr><td class="l" style="max-width:220px;overflow:hidden;text-overflow:ellipsis">'+esc(k)+'</td>'+
        '<td class="num '+col+'">'+fmt0(src(k))+'</td></tr>';
    });
    return s + '</tbody></table>';
  }
  $('#cp-new').innerHTML  = tbl(newly, function(k){ return B.party[k]; }, 'inc');
  $('#cp-gone').innerHTML = tbl(gone,  function(k){ return A.party[k]; }, 'exp');
}

function initCp(){
  var sa = $('#cp-a'), sb = $('#cp-b');
  if(!sa || !sb) return;
  var opts = MONTHS.slice().reverse().map(function(m){
    return '<option value="'+m+'">'+m+'</option>';
  }).join('');
  sa.innerHTML = opts; sb.innerHTML = opts;
  CP.b = LAST;
  CP.a = addMonths(LAST, -1) >= FIRST ? addMonths(LAST, -1) : MONTHS[MONTHS.length-2];
  sa.value = CP.a; sb.value = CP.b;

  function sync(){ CP.a = sa.value; CP.b = sb.value; renderCp(); }
  sa.onchange = sync; sb.onchange = sync;
  $('#cp-swap').onclick = function(){
    var t = sa.value; sa.value = sb.value; sb.value = t; sync();
  };
  $('#cp-last').onclick = function(){
    sb.value = LAST; sa.value = addMonths(LAST, -1); sync();
  };
  $('#cp-yoy').onclick = function(){
    var y = addMonths(LAST, -12);
    if(MONTHS.indexOf(y) < 0){ alert('\u53bb\u5e74\u540c\u6708\u6ca1\u6709\u6570\u636e'); return; }
    sb.value = LAST; sa.value = y; sync();
  };
  renderCp();
}

/* ============================================================
   3. 明细 CSV 导出（按当前筛选条件）
   ============================================================ */
function csvCell(v){
  var s = String(v == null ? '' : v);
  if(/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function initCsv(){
  var btn = $('#f-csv');
  if(!btn) return;
  btn.onclick = function(){
    var q   = ($('#q') || {}).value || '';
    var ch  = ($('#f-ch') || {}).value || '';
    var dir = ($('#f-dir') || {}).value || '';
    var cat = ($('#f-cat') || {}).value || '';
    var yr  = ($('#f-yr') || {}).value || '';
    var kw  = q.trim().toLowerCase();
    var rows = R.filter(function(r){
      if(ch && r[4] !== ch) return false;
      if(dir && r[5] !== dir) return false;
      if(cat && r[7] !== cat) return false;
      if(yr && String(r[3]) !== yr) return false;
      if(kw && (r[9]+' '+r[10]+' '+r[8]+' '+r[7]).toLowerCase().indexOf(kw) < 0) return false;
      return true;
    });
    var head = ['日期','时间','月份','渠道','收支','金额','分类','交易对方','说明','交易类型'];
    var lines = [head.join(',')];
    rows.forEach(function(r){
      lines.push([r[0], r[1], r[2], r[4], r[5], r[6].toFixed(2), r[7], r[9], r[10], r[8]]
        .map(csvCell).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], {type:'text/csv;charset=utf-8'});
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var tag = [yr, cat, ch, dir].filter(Boolean).join('_') || '全部';
    a.href = url;
    a.download = '账单明细_' + tag + '_' + rows.length + '笔.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
    btn.textContent = '已导出 ' + rows.length + ' 笔';
    setTimeout(function(){ btn.textContent = '导出 CSV'; }, 2200);
  };
}

/* ============================================================
   4. 小额高频「隐形支出」
   ============================================================ */
var SW = { t: 15 };

function renderSmall(){
  var rg = stBounds(), a = rg[0], b = rg[1];
  var allExp = inRange(a, b).filter(function(r){ return r[5] === '\u652f\u51fa'; });
  var zN = allExp.filter(function(r){ return r[6] === 0; });
  var exp = allExp.filter(function(r){ return r[6] > 0; });
  var totE = allExp.reduce(function(s,r){ return s + r[6]; }, 0);
  var days = dayGap(a, b);
  var T = SW.t > 0 ? SW.t : 15;
  var small = exp.filter(function(r){ return r[6] < T; });
  var amt = small.reduce(function(s,r){ return s + r[6]; }, 0);
  var n = small.length;

  var note = $('#sw-note');
  if(note) note.textContent = a + ' ~ ' + b + ' · 共 ' + exp.length + ' 笔支出' +
    (zN.length ? '（另有 ' + zN.length + ' 笔 0 元记录，不计入笔数）' : '');

  $('#sw-kpi').innerHTML =
    '<div><div class="k">小额笔数</div><div class="v">' + n + '</div>' +
      '<div class="s">占全部 ' + pct(n, exp.length) + '</div></div>' +
    '<div><div class="k">小额合计</div><div class="v exp">' + fmt0(amt) + '</div>' +
      '<div class="s">占支出 ' + pct(amt, totE) + '</div></div>' +
    '<div><div class="k">平均每笔</div><div class="v">' + (n ? fmt(amt/n) : '\u2014') + '</div>' +
      '<div class="s">日均 ' + fmt0(amt/days) + '</div></div>';

  // 固定档位分布
  var bands = [
    ['< 5 元', 0, 5, '#0f766e'],
    ['5 \u2013 10 元', 5, 10, '#14b8a6'],
    ['10 \u2013 15 元', 10, 15, '#34d399'],
    ['15 \u2013 50 元', 15, 50, '#8b98a9'],
    ['50 元以上', 50, Infinity, '#5f6d7e']
  ];
  var bAmt = bands.map(function(bd){
    return exp.filter(function(r){ return r[6] >= bd[1] && r[6] < bd[2]; })
              .reduce(function(s,r){ return s + r[6]; }, 0);
  });
  var bMax = Math.max.apply(null, bAmt.concat([1]));
  $('#sw-bands').innerHTML = bands.map(function(bd, i){
    return '<div class="bar"><div class="nm">' + bd[0] + '</div>' +
      '<div class="tr"><div class="fl" style="width:' + (bAmt[i]/bMax*100).toFixed(1) +
      '%;background:' + bd[3] + '"></div></div>' +
      '<div class="vl">' + fmt0(bAmt[i]) + '<em>' + pct(bAmt[i], totE) + '</em></div></div>';
  }).join('');

  // 每笔少花一点
  var yr = 365 / days;
  $('#sw-what').innerHTML = [1, 2, 5].map(function(x){
    return '<div><div class="k">省 ' + x + ' 元/笔</div><div class="v exp">' + fmt0(n*x*yr) + '</div>' +
      '<div class="s">一年</div></div>';
  }).join('');
  $('#sw-what-note').innerHTML = n + ' 笔小额 × 每笔省下的数 × ' + yr.toFixed(0) +
    '（把 ' + days + ' 天折成一年）。单价越低的东西越容易在「反正没多少钱」里失控。';

  // TOP 商户
  var pm = {};
  small.forEach(function(r){
    var k = r[9] || '(\u672a\u77e5)';
    var o = pm[k] || (pm[k] = { amt:0, n:0 });
    o.amt += r[6]; o.n++;
  });
  var top = Object.keys(pm).sort(function(x,y){ return pm[y].amt - pm[x].amt; }).slice(0, 12);
  var h = '<table><thead><tr><th class="l">交易对方</th><th>笔数</th><th>合计</th><th>单笔均</th></tr></thead><tbody>';
  top.forEach(function(k){
    h += '<tr><td class="l" style="max-width:240px;overflow:hidden;text-overflow:ellipsis">' + esc(k) + '</td>' +
      '<td class="num" style="color:var(--mut)">' + pm[k].n + '</td>' +
      '<td class="num exp">' + fmt0(pm[k].amt) + '</td>' +
      '<td class="num" style="color:var(--mut)">' + fmt(pm[k].amt/pm[k].n) + '</td></tr>';
  });
  if(!top.length) h += '<tr><td class="l" colspan="4" style="color:var(--dim);padding:20px 0">这个区间没有小额支出</td></tr>';
  $('#sw-top').innerHTML = h + '</tbody></table>';
}

/* ============================================================
   5. 周期支出识别
   ============================================================ */
function stdOf(arr){
  var n = arr.length;
  if(n < 2) return 0;
  var m = arr.reduce(function(s,x){ return s+x; }, 0) / n;
  var v = arr.reduce(function(s,x){ return s + (x-m)*(x-m); }, 0) / (n-1);
  return Math.sqrt(v);
}

function renderCycle(){
  var exp = R.filter(function(r){ return r[5] === '\u652f\u51fa'; });
  var g = {};
  exp.forEach(function(r){
    var k = r[9] || '(\u672a\u77e5)';
    var o = g[k] || (g[k] = { m:{}, cat:r[7] });
    o.m[r[2]] = (o.m[r[2]] || 0) + r[6];
    o.cat = r[7];
  });
  var out = [];
  Object.keys(g).forEach(function(k){
    var ms = Object.keys(g[k].m).sort();
    if(ms.length < 3) return;
    var vals = ms.map(function(m){ return g[k].m[m]; });
    var mean = vals.reduce(function(s,x){ return s+x; }, 0) / vals.length;
    if(mean < 2) return;
    var cv = stdOf(vals) / mean;
    if(cv > 0.2) return;
    out.push({ k:k, cat:g[k].cat, n:ms.length, mean:mean, cv:cv, from:ms[0], to:ms[ms.length-1] });
  });
  out.sort(function(x,y){ return y.mean - x.mean; });

  var monTot = out.reduce(function(s,x){ return s + x.mean; }, 0);
  $('#cy-kpi').innerHTML =
    '<div><div class="k">识别到</div><div class="v">' + out.length + ' 项</div>' +
      '<div class="s">每月都出现且金额稳定</div></div>' +
    '<div><div class="k">每月固定成本</div><div class="v exp">' + fmt0(monTot) + '</div>' +
      '<div class="s">占全期月均支出 ' + pct(monTot, monthAvg()) + '</div></div>' +
    '<div><div class="k">一年要花</div><div class="v">' + fmt0(monTot*12) + '</div>' +
      '<div class="s">按 12 个月折算</div></div>';

  if(!out.length){
    $('#cy-tbl').innerHTML = '<div style="color:var(--dim);font-size:12.5px;line-height:1.9;padding:10px 0">' +
      '没有识别到稳定的周期支出。<br>判定条件：同一商户出现在 ≥3 个月，且每月金额的变异系数 ≤ 0.2（金额基本不变）。' +
      '你账上的开销大多是一次性的浮动消费，这本身就是个好消息——没有隐藏的订阅在持续吸血。</div>';
    return;
  }
  var h = '<table><thead><tr><th class="l">商户</th><th class="l">分类</th><th>月数</th><th>月均</th><th>波动</th></tr></thead><tbody>';
  out.forEach(function(x){
    h += '<tr><td class="l" style="max-width:190px;overflow:hidden;text-overflow:ellipsis">' + esc(x.k) + '</td>' +
      '<td class="l"><span class="tag">' + esc(x.cat) + '</span></td>' +
      '<td class="num" style="color:var(--mut)">' + x.n + '</td>' +
      '<td class="num exp">' + fmt0(x.mean) + '</td>' +
      '<td class="num" style="color:' + (x.cv < 0.05 ? 'var(--acc)' : 'var(--mut)') + '">' +
        (x.cv*100).toFixed(0) + '%</td></tr>';
  });
  $('#cy-tbl').innerHTML = h + '</tbody></table>';
}

function monthAvg(){
  var tot = 0, n = 0;
  Object.keys(D.monthly).forEach(function(m){
    var o = D.monthly[m];
    if(o.e > 0){ tot += o.e; n++; }
  });
  return n ? tot/n : 0;
}

/* ============================================================
   初始化
   ============================================================ */
function initStruct(){
  var sel = $('#st-range');
  if(!sel) return;
  sel.onchange = function(){ ST.range = sel.value; renderStruct(); renderSmall(); };
  $('#st-reset').onclick = function(){
    CATS.forEach(function(c){ TIER[c] = TDEF[c] || 'want'; });
    saveTier(TIER); renderStruct();
  };
  renderStruct();
  renderSmall();

  var th = $('#sw-t');
  if(th){
    th.oninput = function(){
      var v = +th.value;
      SW.t = (v > 0 && v < 100000) ? v : 15;
      renderSmall();
    };
  }

  renderCycle();
}

initStruct();
initCp();
initCsv();

/* 分类改动后就地重绘：结构三档占比与区间对比的分类差额都会变 */
if(window.__onCatChange){
  window.__onCatChange(function(){
    renderStruct();
    renderCp();
  });
}

window.__v4 = { TIER: TIER, stBounds: stBounds, cpStat: cpStat, render: function(){
  renderStruct(); renderCp(); renderSmall(); renderCycle();
}};
})();
