/* ============================================================
   二级页面（下钻详情）
   路由：#/m:2026-10  #/y:2026  #/c:餐饮  #/p:某商户  #/h:微信
   ============================================================ */
(function(){
'use strict';

/* 自包含：不依赖主脚本的全局变量 */
var D = window.DATA, R = D.rows;
var SHEET  = document.querySelector('#sheet'),
    DBODY  = document.querySelector('#d-body'),
    DCRUMB = document.querySelector('#d-crumb');

function fmt(n){
  return (n<0?'-':'') + '¥' + Math.abs(n).toLocaleString('zh-CN',
    {minimumFractionDigits:2, maximumFractionDigits:2});
}
function fmt0(n){ return '¥' + Math.round(n).toLocaleString('zh-CN'); }
function pct(a,b){ return b ? (a/b*100).toFixed(1)+'%' : '0%'; }
function esc(s){
  return String(s).replace(/[&<>"]/g, function(c){
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];
  });
}
function niceMax(v){
  if(v<=0) return 1;
  var e = Math.pow(10, Math.floor(Math.log10(v))), m = v/e;
  var s = m<=1?1 : m<=2?2 : m<=2.5?2.5 : m<=5?5 : 10;
  return s*e;
}

var sumE = function(rs){ return rs.filter(function(r){return r[5]==='支出';})
                                  .reduce(function(s,r){return s+r[6];},0); };
var sumI = function(rs){ return rs.filter(function(r){return r[5]==='收入';})
                                  .reduce(function(s,r){return s+r[6];},0); };

/* ---------- 小部件 ---------- */
function card(title, hint, body){
  return '<div class="card"><h2>'+title+'</h2>'+
         (hint? '<div class="hint">'+hint+'</div>' : '')+ body +'</div>';
}
function kpiCard(label, value, sub, style){
  return '<div><div class="k">'+label+'</div><div class="v"'+
         (style?' style="'+style+'"':'')+'>'+value+'</div>'+
         (sub?'<div class="s">'+sub+'</div>':'')+'</div>';
}
function kpiRow(arr){ return '<div class="res">'+arr.join('')+'</div>'; }

function barsBlock(arr, total, days){
  if(!arr.length) return '<div class="empty">无数据</div>';
  var mx = arr[0][1] || 1, o = '<div class="bars">';
  arr.forEach(function(it){
    o += '<div class="bar"><div class="nm">'+it[0]+'</div>'+
         '<div class="tr"><div class="fl" style="width:'+(it[1]/mx*100).toFixed(1)+'%"></div></div>'+
         '<div class="vl">'+ fmt0(days? it[1]/days*30 : it[1]) +
         '<em>'+ pct(it[1], total) +'</em></div></div>';
  });
  return o + '</div>';
}

function colChart(items, h){
  h = h || 200;
  var W=1000, H=h, P={l:52,r:10,t:14,b:26};
  var iw=W-P.l-P.r, ih=H-P.t-P.b;
  var max = niceMax(Math.max.apply(null, items.map(function(i){return i.value;}).concat([1])));
  var n=items.length, slot=iw/n, bw=Math.min(slot*0.62, 26);
  var y=function(v){ return P.t + ih - (v/max)*ih; };
  var s='<svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">';
  for(var i=0;i<=3;i++){
    var v=max*i/3, yy=y(v);
    s+='<line x1="'+P.l+'" y1="'+yy+'" x2="'+(W-P.r)+'" y2="'+yy+'" stroke="#202b3a" stroke-width="1"/>';
    s+='<text x="'+(P.l-8)+'" y="'+(yy+4)+'" fill="#5f6d7e" font-size="10.5" text-anchor="end">'+
       (v>=10000? (v/10000).toFixed(1)+'万' : Math.round(v))+'</text>';
  }
  var step = n>14? Math.ceil(n/10) : 1;
  items.forEach(function(it,i){
    var cx = P.l + slot*i + slot/2;
    if(it.value>0){
      s+='<rect x="'+(cx-bw/2).toFixed(1)+'" y="'+y(it.value).toFixed(1)+'" width="'+bw.toFixed(1)+
         '" height="'+Math.max(ih-(y(it.value)-P.t),1).toFixed(1)+'" rx="2" fill="var(--exp)" opacity=".85">'+
         '<title>'+it.label+' '+fmt(it.value)+'</title></rect>';
    }
    if(i%step===0 || i===n-1){
      s+='<text x="'+cx.toFixed(1)+'" y="'+(H-8)+'" fill="#5f6d7e" font-size="10" text-anchor="middle">'+
         it.label+'</text>';
    }
  });
  return '<div class="chart">'+s+'</svg></div>';
}

/* ---------- 记录表排序 ---------- */
var SORT = 'date_asc';
var CUR = [];
var SORT_OPTS = [['date_asc','时间 · 早→晚'],['date_desc','时间 · 晚→早'],
                 ['amt_desc','金额 · 高→低'],['amt_asc','金额 · 低→高']];

function sortRows(rs, key){
  var a = rs.slice();
  var t = function(x, y){ return (x[0]+x[1]).localeCompare(y[0]+y[1]); };
  if(key === 'amt_desc')      a.sort(function(x,y){ return (y[6]-x[6]) || t(x,y); });
  else if(key === 'amt_asc')  a.sort(function(x,y){ return (x[6]-y[6]) || t(x,y); });
  else if(key === 'date_desc')a.sort(function(x,y){ return t(y,x); });
  else                        a.sort(t);
  return a;
}

function txTable(rs, limit){
  limit = limit || 300;
  if(!rs.length) return '<div class="empty">该范围内没有记录</div>';
  var show = sortRows(rs, SORT).slice(0, limit);
  var o = '<div class="tw"><table><thead><tr><th class="l">日期</th><th class="l">时间</th>'+
          '<th class="l">渠道</th><th class="l">收支</th><th class="l">分类</th>'+
          '<th class="l">交易对方</th><th class="l">说明</th><th>金额</th></tr></thead><tbody>';
  show.forEach(function(r){
    var st = r[5]==='支出' ? 'color:var(--exp)'
           : r[5]==='收入' ? 'color:var(--inc)' : 'color:var(--dim)';
    var zt = '';
    if(r[6] === 0){
      var med = r[7]==='医疗健康' || r[8]==='医疗健康';
      zt = '<span class="tag '+(med?'med0':'zero')+'">'+(med?'医保结算':'0 元单')+'</span>';
    }
    o += '<tr class="txr" data-pri="'+R.indexOf(r)+'"><td class="l" style="color:var(--mut)">'+r[0]+'</td>'+
         '<td class="l" style="color:var(--dim);font-size:12px">'+r[1]+'</td>'+
         '<td class="l"><span class="tag '+(r[4]==='微信'?'wx':'ali')+'">'+r[4]+'</span></td>'+
         '<td class="l" style="color:var(--mut)">'+r[5]+'</td>'+
         '<td class="l"><span class="tag">'+r[7]+'</span>'+zt+'</td>'+
         '<td class="l">'+(esc(r[9])||'<span style="color:var(--dim)">—</span>')+'</td>'+
         '<td class="l" style="color:var(--dim);max-width:230px;overflow:hidden;text-overflow:ellipsis">'+
           (esc(r[10])||'—')+'</td>'+
         '<td class="num" style="'+st+'">'+fmt(r[6])+'</td></tr>';
  });
  o += '</tbody></table></div>';
  if(rs.length>limit){
    o += '<div style="font-size:12px;color:var(--dim);margin-top:9px">按当前排序显示前 '+limit+
         ' 条，共 '+rs.length.toLocaleString()+' 条。可在「明细」页继续筛选。</div>';
  }
  return o;
}

/* 下钻页表格行点击 → 复用主脚本的详情浮层（与「明细」页行为一致） */
document.addEventListener('click', function(e){
  var tr = e.target.closest ? e.target.closest('tr.txr') : null;
  if(!tr) return;
  /* 点分类标签时让位给改分类逻辑，与明细页一致 */
  if(e.target.closest('.tag')) return;
  var txt = (window.getSelection && String(window.getSelection())) || '';
  if(txt) return;                      /* 有选中文字时不弹 */
  var ri = parseInt(tr.getAttribute('data-pri'), 10);
  if(isNaN(ri) || ri < 0) return;
  if(typeof window.openRec === 'function') window.openRec(ri);
});

function sortBar(n){
  var sel = '<select id="px-sort" style="padding:6px 9px;font-size:12.5px">';
  SORT_OPTS.forEach(function(o){
    sel += '<option value="'+o[0]+'"'+(SORT===o[0]?' selected':'')+'>'+o[1]+'</option>';
  });
  sel += '</select>';
  return '<div style="display:flex;align-items:center;justify-content:space-between;'+
         'gap:12px;flex-wrap:wrap;margin-bottom:12px">'+
         '<h2 style="margin:0">全部记录</h2>'+
         '<div style="display:flex;align-items:center;gap:10px">'+
         '<span style="font-size:12px;color:var(--mut)">'+n+' 笔</span>'+sel+'</div></div>';
}

/* ---------- 路由参数 → 数据集 ---------- */
function specFor(kind, key){
  if(kind==='m'){
    var p = key.split('-'), y = +p[0], mo = +p[1];
    return { rows: R.filter(function(r){return r[2]===key;}),
             title: y+' 年 '+mo+' 月', daily:{y:y, mo:mo} };
  }
  if(kind==='y'){
    return { rows: R.filter(function(r){return String(r[3])===key;}), title: key+' 年' };
  }
  if(kind==='c'){
    return { rows: R.filter(function(r){return r[7]===key;}), title: key, over:'分类' };
  }
  if(kind==='p'){
    return { rows: R.filter(function(r){return r[9]===key;}), title: key, over:'交易对方' };
  }
  if(kind==='h'){
    return { rows: R.filter(function(r){return r[4]===key;}), title: key, over:'渠道' };
  }
  return null;
}

/* ---------- 渲染 ---------- */
function render(sp){
  var rs = sp.rows.slice().sort(function(a,b){
    if(a[0]!==b[0]) return a[0]<b[0]?-1:1;
    return a[1]<b[1]?-1:(a[1]>b[1]?1:0);
  });
  var ex = rs.filter(function(r){return r[5]==='支出';});
  var ic = rs.filter(function(r){return r[5]==='收入';});
  var se = sumE(rs), si = sumI(rs);

  var days;
  if(sp.daily){
    days = new Date(sp.daily.y, sp.daily.mo, 0).getDate();
  }else{
    days = Math.round((new Date(rs[rs.length-1][0]) - new Date(rs[0][0]))/864e5) + 1;
  }

  var o = '';

  /* KPI */
  o += kpiRow([
    kpiCard('支出', fmt(se), ex.length+' 笔', 'color:var(--exp)'),
    kpiCard('收入', fmt(si), ic.length+' 笔', 'color:var(--inc)'),
    kpiCard('净额', fmt(si-se), se>si? '净流出' : '净结余',
            si-se>=0? 'color:var(--inc)' : 'color:var(--exp)'),
    kpiCard('日均支出', fmt(se/days), '按 '+days+' 天计'),
    kpiCard('最大单笔', ex.length? fmt(Math.max.apply(null, ex.map(function(r){return r[6];}))) : '—',
            ex.length? esc(ex.slice().sort(function(a,b){return b[6]-a[6];})[0][9]).slice(0,14) : ''),
    kpiCard('记录数', rs.length, '含收入与不计收支', 'font-size:19px')
  ]);

  /* 环比（仅月份） */
  if(sp.daily){
    var y=sp.daily.y, mo=sp.daily.mo;
    var py = mo===1? y-1 : y, pm = mo===1? 12 : mo-1;
    var pk = py+'-'+(pm<10?'0':'')+pm;
    var prev = R.filter(function(r){return r[2]===pk && r[5]==='支出';})
                .reduce(function(s,r){return s+r[6];},0);
    if(prev>0){
      var d = (se-prev)/prev*100;
      o += '<div class="note" style="margin:14px 2px 0">较上月 <b>'+pk+'</b> 的支出 '+fmt(prev)+
           '，本月 <b style="color:'+(d>0?'var(--exp)':'var(--inc)')+'">'+
           (d>0?'+':'')+d.toFixed(1)+'%</b></div>';
    }
  }

  /* 趋势图 */
  if(sp.daily){
    var dmap = {};
    ex.forEach(function(r){ dmap[r[0]] = (dmap[r[0]]||0)+r[6]; });
    var items = [];
    for(var d0=1; d0<=days; d0++){
      var k = sp.daily.y+'-'+(sp.daily.mo<10?'0':'')+sp.daily.mo+'-'+(d0<10?'0':'')+d0;
      items.push({label:String(d0), value:dmap[k]||0});
    }
    o += card('每日支出', '横轴为当月第几天，空白日期代表当天没有消费记录。', colChart(items, 210));
  }else{
    var mm = {};
    ex.forEach(function(r){ var k=r[0].slice(0,7); mm[k]=(mm[k]||0)+r[6]; });
    var keys = Object.keys(mm).sort();
    o += card('月度支出', '共 '+keys.length+' 个月有支出记录。',
              colChart(keys.map(function(k){return {label:k.slice(2), value:mm[k]};}), 210));
  }

  /* 支出构成 */
  var cs = {};
  ex.forEach(function(r){ cs[r[7]] = (cs[r[7]]||0)+r[6]; });
  var carr = Object.keys(cs).map(function(k){return [k,cs[k]];}).sort(function(a,b){return b[1]-a[1];});
  var chs = {};
  ex.forEach(function(r){ chs[r[4]] = (chs[r[4]]||0)+r[6]; });
  var hint = Object.keys(chs).map(function(k){
    return k+' '+pct(chs[k], se);
  }).join(' · ');
  o += card('支出构成', hint, barsBlock(carr, se));

  /* TOP 交易对方 */
  var ps = {};
  ex.forEach(function(r){ var k=r[9]||'(未知)'; ps[k]=(ps[k]||0)+r[6]; });
  var parr = Object.keys(ps).map(function(k){return [k,ps[k]];})
             .sort(function(a,b){return b[1]-a[1];}).slice(0,8);
  if(parr.length) o += card('支出 TOP 交易对方', '', barsBlock(parr, se));

  /* 全部记录 */
  CUR = rs;
  o += '<div class="card">' + sortBar(rs.length) + '<div id="px-box">' + txTable(rs) + '</div></div>';

  DBODY.innerHTML = o;
  var psel = DBODY.querySelector('#px-sort');
  if(psel) psel.onchange = function(){
    SORT = psel.value;
    DBODY.querySelector('#px-box').innerHTML = txTable(CUR);
  };
  DCRUMB.innerHTML = (sp.over? '<span style="color:var(--dim)">'+sp.over+' · </span>' : '')+
                     sp.title + '<em>'+rs.length+' 笔 · '+fmt(se)+' 支出</em>';
}

/* ---------- 开 / 关 ---------- */
function hideSheet(){
  SHEET.classList.remove('on');
  document.body.classList.remove('lock');
}
function route(){
  var h = location.hash.replace(/^#\/?/, '');
  if(!h){ hideSheet(); return; }
  /* 同时兼容 #/m:2026-10 与 #m/2026-10 两种写法 */
  var m = h.match(/^([mych])[:\/](.+)$/);
  if(!m){ hideSheet(); return; }
  var kind = m[1], key = decodeURIComponent(m[2]);
  var sp = specFor(kind, key);
  if(!sp || !sp.rows.length){ hideSheet(); return; }
  render(sp);
  SHEET.classList.add('on');
  document.body.classList.add('lock');
  SHEET.scrollTop = 0;
}

window.addEventListener('hashchange', route);

document.addEventListener('click', function(e){
  var el = e.target.closest ? e.target.closest('[data-drill]') : null;
  if(!el) return;
  var v = el.getAttribute('data-drill'), i = v.indexOf('|');
  if(i<0) return;
  location.hash = '#/' + v.slice(0,i) + ':' + encodeURIComponent(v.slice(i+1));
});

document.querySelector('#d-back').onclick = function(){
  if(history.length>1) history.back(); else location.hash = '';
};

route();
})();
