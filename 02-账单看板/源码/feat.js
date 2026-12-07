/* ============================================================
   v3 功能：智能洞察 / 消费日历 / 预算引擎
   自包含 IIFE，不依赖主脚本的全局变量
   ============================================================ */
(function(){
'use strict';

var D = window.DATA, R = D.rows;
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
  return String(s).replace(/[&<>"]/g, function(c){
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];
  });
}
function pad2(n){ return (n<10?'0':'')+n; }

var MONTHS = Object.keys(D.monthly).sort();
var YEARS  = Object.keys(D.yearly).sort();
var LAST   = MONTHS[MONTHS.length-1];
var META   = D.meta;

function totalDays(m){ var p=m.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
function elapsedDays(m){
  if(m < LAST) return totalDays(m);
  if(m > LAST) return 0;
  return +META.last.slice(8,10);
}
function prevMonth(m){
  var p=m.split('-'), y=+p[0], mo=+p[1]-1;
  if(mo===0){ y--; mo=12; }
  return y+'-'+pad2(mo);
}
function expenses(rs){ return rs.filter(function(r){ return r[5]==='\u652f\u51fa'; }); }
function sumOf(rs){ return rs.reduce(function(s,r){ return s+r[6]; }, 0); }
function catSums(rs){
  var o={};
  expenses(rs).forEach(function(r){ o[r[7]]=(o[r[7]]||0)+r[6]; });
  return o;
}
function rowsMonth(m){ return R.filter(function(r){ return r[2]===m; }); }
function median(a){
  var b=a.slice().sort(function(x,y){ return x-y; }), n=b.length;
  if(!n) return 0;
  return n%2 ? b[(n-1)/2] : (b[n/2-1]+b[n/2])/2;
}

/* ============================================================
   1. 智能洞察
   ============================================================ */
function buildInsights(){
  var out = [];
  var cur = LAST, pv = prevMonth(cur);
  var curR = expenses(rowsMonth(cur));
  var pvR  = expenses(rowsMonth(pv));
  var cd = elapsedDays(cur) || 1, pd = elapsedDays(pv) || 1;
  var curE = sumOf(curR), pvE = sumOf(pvR);
  var cA = curE/cd, pA = pvE/pd;

  /* 1 本月节奏 */
  if(pA > 0){
    var dA = (cA-pA)/pA*100;
    out.push({
      w: 96,
      t: '本月节奏',
      v: fmt(cA) + '<em>/天</em>',
      s: '较上月 <b>'+fmt(pA)+'/天</b> '+(dA>=0?'上升':'下降')+' <b>'+Math.abs(dA).toFixed(1)+'%</b>，'+
         '按此节奏月底约 <b>'+fmt0(cA*totalDays(cur))+'</b>'+
         (cd < totalDays(cur)? '<br><span style="color:var(--dim)">本月只过 '+cd+' 天，涨幅参考意义有限</span>' : ''),
      c: Math.abs(dA)>=15 ? 'warn' : ''
    });
  }

  /* 2 分类异动 */
  var cc = catSums(rowsMonth(cur)), pc = catSums(rowsMonth(pv));
  var keys = Object.keys(cc).concat(Object.keys(pc)).filter(function(x,i,a){ return a.indexOf(x)===i; });
  var moves = keys.map(function(c){
    var a=(cc[c]||0)/cd, b=(pc[c]||0)/pd;
    return {c:c, a:a, b:b, d:a-b, tot:(cc[c]||0)+(pc[c]||0)};
  }).filter(function(x){ return x.tot>=80 && Math.abs(x.d)>=3; })
    .sort(function(x,y){ return Math.abs(y.d)-Math.abs(x.d); });

  moves.slice(0,2).forEach(function(mv){
    var up = mv.d>0;
    out.push({
      w: 84 - Math.min(20, Math.abs(mv.d)),
      t: '分类变动 · '+mv.c,
      v: (up?'+':'\u2212') + fmt(Math.abs(mv.d)) + '<em>/天</em>',
      s: '上月 '+fmt(mv.b)+'/天 \u2192 本月 '+fmt(mv.a)+'/天，'+(up?'多花':'少花')+
         ' <b>'+fmt0(Math.abs(mv.d)*cd)+'</b>',
      c: up ? 'warn' : 'info'
    });
  });

  /* 3 最大单笔 */
  var mx = curR.slice().sort(function(a,b){ return b[6]-a[6]; })[0];
  if(mx){
    out.push({
      w: 72, t: '最大单笔', v: fmt(mx[6]),
      s: mx[0]+' · '+esc(mx[9]||mx[10]||'\u2014')+' <b>'+esc(mx[7])+'</b>', c: ''
    });
  }

  /* 4 单日峰值 */
  var dm = {};
  curR.forEach(function(r){ dm[r[0]] = (dm[r[0]]||0) + r[6]; });
  var dk = Object.keys(dm).sort(function(a,b){ return dm[b]-dm[a]; })[0];
  if(dk){
    var rt = dm[dk]/cA;
    out.push({
      w: rt>=3 ? 76 : 52, t: '单日峰值', v: fmt(dm[dk]),
      s: dk+'，是日均的 <b>'+rt.toFixed(1)+' 倍</b>',
      c: rt>=3 ? 'warn' : ''
    });
  }

  /* 5 连续上涨 */
  var last6 = MONTHS.slice(-6), seq = {};
  last6.forEach(function(m){
    var k = catSums(rowsMonth(m));
    Object.keys(k).forEach(function(c){ (seq[c]=seq[c]||[]).push(k[c]); });
  });
  var run = null;
  Object.keys(seq).forEach(function(c){
    var arr = last6.map(function(m,i){ return seq[c][i]||0; });
    var n = 0;
    for(var i=arr.length-1; i>0; i--){
      if(arr[i] > arr[i-1] && arr[i] > 0) n++; else break;
    }
    if(n>=3 && arr[arr.length-1]>=50 && (!run || n>run.n)) run = {c:c, n:n, arr:arr};
  });
  if(run){
    out.push({
      w: 62 + run.n*3, t: '连续上涨', v: run.c+' \u00d7'+run.n,
      s: '最近 '+run.n+' 个月逐月上升：'+
         run.arr.slice(-(run.n+1)).map(function(v){ return fmt0(v); }).join(' \u2192 '),
      c: 'warn'
    });
  }

  /* 6 最频繁 */
  var pf = {};
  curR.forEach(function(r){ var k=r[9]||r[10]; if(k) pf[k]=(pf[k]||0)+1; });
  var pk = Object.keys(pf).sort(function(a,b){ return pf[b]-pf[a]; })[0];
  if(pk && pf[pk]>=5){
    out.push({
      w: 48 + pf[pk], t: '最频繁', v: pf[pk]+' 笔',
      s: esc(pk)+'，平均每 <b>'+(cd/pf[pk]).toFixed(1)+' 天</b>一次', c: 'info'
    });
  }

  /* 7 结构占比 */
  var top = Object.keys(cc).sort(function(a,b){ return cc[b]-cc[a]; })[0];
  if(top){
    out.push({
      w: 58, t: '结构占比', v: pct(cc[top], curE),
      s: '<b>'+esc(top)+'</b> 是本月最大支出方向，共 '+fmt0(cc[top]), c: ''
    });
  }

  /* 8 开学结余 */
  var S = D.school;
  var sr = R.filter(function(r){ return r[0]>=S.start && r[0]<=S.end; });
  var si = sumOf(sr.filter(function(r){ return r[5]==='\u6536\u5165'; }));
  var se2 = sumOf(expenses(sr));
  out.push({
    w: 42, t: '开学至今 · '+S.days+' 天',
    v: fmt(si-se2),
    s: '收入 '+fmt0(si)+' \u2212 支出 '+fmt0(se2)+'，'+((si-se2)>=0?'仍有结余':'已超支'), c: ''
  });

  return out.sort(function(a,b){ return b.w-a.w; }).slice(0,6);
}

function renderInsights(){
  var box = $('#insights');
  if(!box) return;
  box.innerHTML = buildInsights().map(function(o){
    return '<div class="ins '+(o.c||'')+'"><div class="t">'+o.t+'</div>'+
           '<div class="v">'+o.v+'</div><div class="s">'+o.s+'</div></div>';
  }).join('');
}

/* ============================================================
   2. 消费日历（GitHub 式热力图）
   ============================================================ */
var HM = {year: YEARS[YEARS.length-1]};

function hmColor(v){
  if(!v)       return '#1b2734';
  if(v < 50)   return 'rgba(52,211,153,.25)';
  if(v < 150)  return 'rgba(52,211,153,.45)';
  if(v < 400)  return 'rgba(52,211,153,.65)';
  if(v < 1000) return 'rgba(52,211,153,.85)';
  return '#34d399';
}

function renderHeat(){
  var y = +HM.year;
  $('#hm-years').innerHTML = YEARS.map(function(v){
    return '<button class="chip'+(v===HM.year?' on':'')+'" data-hy="'+v+'">'+v+'</button>';
  }).join('');

  var jan1 = new Date(y, 0, 1);
  var lastY = +META.last.slice(0,4);
  var nDays = (((y%4===0 && y%100!==0) || y%400===0)) ? 366 : 365;
  if(y === lastY) nDays = Math.round((new Date(META.last+'T00:00:00') - jan1)/864e5) + 1;
  if(y > lastY) nDays = 0;

  var off = (jan1.getDay()+6)%7;
  var weeks = Math.max(1, Math.ceil((off+nDays)/7));

  var CS=17, GAP=3, STEP=CS+GAP, L=30, T=20;
  var W = L + weeks*STEP + 4, H = T + 7*STEP + 4;

  var amt = D.daily, cnt = {};
  R.forEach(function(r){ if(r[5]==='\u652f\u51fa') cnt[r[0]] = (cnt[r[0]]||0)+1; });

  var s = '<svg viewBox="0 0 '+W+' '+H+'" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">';

  /* 星期标签 */
  ['\u4e00','\u4e09','\u4e94','\u65e5'].forEach(function(t,i){
    s += '<text x="0" y="'+(T + (i*2)*STEP + CS/2 + 4)+'" fill="#6b7a8c" font-size="10.5">'+t+'</text>';
  });

  /* 月标签 */
  var lastWeek = -9;
  for(var mo=0; mo<12; mo++){
    var idx = Math.round((new Date(y,mo,1)-jan1)/864e5);
    if(idx >= nDays) break;
    var wk = Math.floor((off+idx)/7);
    if(wk-lastWeek < 3) continue;
    lastWeek = wk;
    s += '<text x="'+(L+wk*STEP)+'" y="13" fill="#6b7a8c" font-size="10.5">'+(mo+1)+'\u6708</text>';
  }

  /* 日格 */
  for(var d=0; d<nDays; d++){
    var dt = new Date(y,0,1+d);
    var ds = dt.getFullYear()+'-'+pad2(dt.getMonth()+1)+'-'+pad2(dt.getDate());
    var v = amt[ds] || 0;
    var cx = L + Math.floor((off+d)/7)*STEP;
    var cy = T + ((off+d)%7)*STEP;
    var tip = ds + (v ? ' \u00b7 ' + fmt(v) + ' \u00b7 ' + (cnt[ds]||0) + ' \u7b14' : ' \u00b7 \u65e0\u8bb0\u5f55');
    s += '<rect class="dc clk" data-drill="m|'+ds.slice(0,7)+'" x="'+cx+'" y="'+cy+
         '" width="'+CS+'" height="'+CS+'" rx="2.5" fill="'+hmColor(v)+'">'+
         '<title>'+tip+'</title></rect>';
  }
  s += '</svg>';
  $('#hm-grid').innerHTML = s;

  /* 图例 */
  var sw = ['#1b2734','rgba(52,211,153,.25)','rgba(52,211,153,.45)','rgba(52,211,153,.65)','rgba(52,211,153,.85)','#34d399'];
  var lg = '<span>\u5c11</span>';
  sw.forEach(function(c){ lg += '<i style="background:'+c+'"></i>'; });
  lg += '<span>\u9ad8</span><span class="sp"></span><span>\u6bcf\u683c\u4e00\u5929 \u00b7 \u6df1\u6d45\u6309\u5f53\u65e5\u652f\u51fa\u5206\u6863 \u00b7 \u70b9\u51fb\u8fdb\u5165\u5f53\u6708</span>';
  $('#hm-legend').innerHTML = lg;

  /* 统计 */
  var days=[], tot=0, mm={};
  for(var d2=0; d2<nDays; d2++){
    var dt2=new Date(y,0,1+d2);
    var ds2=dt2.getFullYear()+'-'+pad2(dt2.getMonth()+1)+'-'+pad2(dt2.getDate());
    var v2=amt[ds2]||0;
    if(v2>0){ days.push([ds2,v2]); tot+=v2; mm[ds2.slice(0,7)]=(mm[ds2.slice(0,7)]||0)+v2; }
  }
  days.sort(function(a,b){ return b[1]-a[1]; });
  var mxD = days[0];
  var mk = Object.keys(mm).sort(function(a,b){ return mm[b]-mm[a]; })[0];
  var nMon = Object.keys(mm).length || 1;

  $('#hm-stats').innerHTML =
    '<div><div class="k">\u5e74\u5ea6\u652f\u51fa</div><div class="v">'+fmt0(tot)+'</div><div class="s">'+y+' \u5e74 \u00b7 '+nMon+' \u4e2a\u6708\u6709\u8bb0\u5f55</div></div>'+
    '<div><div class="k">\u6709\u652f\u51fa\u5929\u6570</div><div class="v">'+days.length+'</div><div class="s">\u5171 '+nDays+' \u5929\uff0c\u96f6\u6d88\u8d39 '+(nDays-days.length)+' \u5929</div></div>'+
    '<div><div class="k">\u6709\u8bb0\u5f55\u65e5\u5747</div><div class="v">'+fmt0(days.length? tot/days.length : 0)+'</div><div class="s">\u6309\u6709\u6d88\u8d39\u7684\u5929\u8ba1</div></div>'+
    (mxD ? '<div><div class="k">\u5355\u65e5\u6700\u9ad8</div><div class="v" style="color:var(--amb)">'+fmt0(mxD[1])+
           '</div><div class="s">'+mxD[0]+'</div></div>' : '')+
    (mk ? '<div><div class="k">\u6700\u9ad8\u5355\u6708</div><div class="v" style="font-size:18px">'+fmt0(mm[mk])+
           '</div><div class="s">'+mk+'</div></div>' : '')+
    '<div><div class="k">\u6708\u5747\u652f\u51fa</div><div class="v" style="font-size:18px">'+fmt0(tot/nMon)+
      '</div><div class="s">\u6309\u6709\u8bb0\u5f55\u7684\u6708\u4efd\u5e73\u5747</div></div>';
}

/* ============================================================
   3. 预算引擎
   ============================================================ */
var BKEY = 'ledger.budget.v3';
var BIG = ['\u533b\u7597\u5065\u5eb7','\u6559\u80b2\u5b66\u4e60','\u4eba\u60c5\u5f80\u6765','\u793e\u4f1a\u4fdd\u969c',
           '\u9152\u5e97\u65c5\u884c','\u5c45\u4f4f','\u6295\u8d44\u7406\u8d22','\u516c\u76ca\u6350\u8d60','\u9000\u6b3e'];
var DEF = {'\u9910\u996e':900,'\u4ea4\u901a\u51fa\u884c':150,'\u751f\u6d3b\u65e5\u7528':200,
           '\u901a\u8baf':50,'\u4f11\u95f2\u5a31\u4e50':100,'\u8d2d\u7269':100,
           '\u670d\u9970\u7f8e\u5bb9':50,'\u751f\u6d3b\u670d\u52a1':40,'\u5176\u4ed6':150};

var ALLCATS = Object.keys(D.byCat).filter(function(c){ return D.byCat[c].e>0; })
                .sort(function(a,b){ return D.byCat[b].e-D.byCat[a].e; });
var DAYCATS = ALLCATS.filter(function(c){ return BIG.indexOf(c)<0; });

/* 按最近 3 个月的中位数生成预算基线（未走完的月份先折成整月） */
function autoBudget(){
  var out = {}, ms = MONTHS.slice(-3);
  DAYCATS.forEach(function(c){
    var arr = ms.map(function(m){
      var sp = (catSums(rowsMonth(m))[c]) || 0;
      var el = elapsedDays(m) || totalDays(m);
      return sp/el*totalDays(m);
    });
    out[c] = Math.max(30, Math.ceil(median(arr)/10)*10);
  });
  return out;
}

function loadB(){
  try{
    var s = JSON.parse(localStorage.getItem(BKEY));
    if(s && s.cats) return s;
  }catch(e){}
  return null;
}
var B = loadB();
if(!B){
  B = {cats: autoBudget(), month: LAST};
  saveB();
}
if(!B.month) B.month = LAST;
DAYCATS.forEach(function(c){
  if(typeof B.cats[c] !== 'number') B.cats[c] = DEF[c] || 0;
});
function saveB(){
  try{ localStorage.setItem(BKEY, JSON.stringify(B)); }catch(e){}
}

function budgetTotal(){ return DAYCATS.reduce(function(s,c){ return s + (B.cats[c]||0); }, 0); }

function paintTotals(){
  var m = B.month, rs = rowsMonth(m);
  var cm = catSums(rs), se = sumOf(expenses(rs));
  var bud = budgetTotal();
  var spentDay = DAYCATS.reduce(function(s,c){ return s + (cm[c]||0); }, 0);
  var left = bud - spentDay;
  var td = totalDays(m), el = elapsedDays(m) || 0;
  var rest = Math.max(0, td-el);
  var perDay = rest>0 ? left/rest : 0;
  var fc = el>0 ? spentDay/el*td : 0;

  var track = $('#bg-track');
  if(track){
    var w = bud>0 ? Math.min(100, spentDay/bud*100) : 0;
    track.querySelector('i').style.width = w+'%';
    track.classList.toggle('over', left<0);
  }
  var tt = $('#bg-tot-txt');
  if(tt){
    tt.innerHTML = '<b>'+fmt0(spentDay)+'</b> / '+fmt0(bud)+
      (bud>0? ' \u00b7 '+pct(spentDay,bud) : '');
  }
  var kp = $('#bg-kpi');
  if(kp){
    kp.innerHTML =
      '<div><div class="k">\u6708\u9884\u7b97</div><div class="v">'+fmt0(bud)+'</div><div class="s">'+DAYCATS.length+' \u4e2a\u65e5\u5e38\u7c7b\u76ee</div></div>'+
      '<div><div class="k">\u5df2\u82b1\uff08\u65e5\u5e38\u7c7b\uff09</div><div class="v" style="color:var(--exp)">'+fmt0(spentDay)+'</div><div class="s">\u4e0d\u542b\u5927\u989d\u7c7b\u76ee</div></div>'+
      '<div><div class="k">\u5269\u4f59</div><div class="v" style="color:'+(left<0?'var(--amb)':'var(--acc)')+'">'+fmt0(left)+
        '</div><div class="s">'+(left<0?'\u5df2\u8d85\u51fa\u9884\u7b97':'\u8fd8\u53ef\u652f\u914d')+'</div></div>'+
      '<div><div class="k">\u5269\u4f59\u65e5\u5747</div><div class="v" style="font-size:18px">'+(rest>0?fmt0(perDay):'\u2014')+
        '</div><div class="s">\u5269 '+rest+' \u5929</div></div>'+
      '<div><div class="k">\u6708\u5e95\u9884\u6d4b</div><div class="v" style="font-size:18px;color:'+(fc>bud?'var(--amb)':'var(--tx)')+'">'+fmt0(fc)+
        '</div><div class="s">'+(fc>bud? '\u9884\u8ba1\u8d85 '+fmt0(fc-bud) : '\u5728\u9884\u7b97\u5185')+'</div></div>'+
      '<div><div class="k">\u5168\u90e8\u652f\u51fa</div><div class="v" style="font-size:18px">'+fmt0(se)+
        '</div><div class="s">\u542b\u5927\u989d\u7c7b\u76ee '+fmt0(se-spentDay)+'</div></div>';
  }
  /* 行内剩余 */
  $$('#bg-rows .brow[data-cat]').forEach(function(row){
    var c = row.getAttribute('data-cat');
    var budC = B.cats[c]||0, spC = (cm[c]||0);
    var rm = budC - spC;
    var pr = row.querySelector('.pr i');
    if(pr) pr.style.width = (budC>0? Math.min(100, spC/budC*100) : 0)+'%';
    var re = row.querySelector('.rem');
    if(re){ re.textContent = fmt0(rm); re.className = 'rem'+(rm<0?' neg':''); }
    row.classList.toggle('over', budC>0 && spC>budC);
  });
  return {cm:cm, se:se, bud:bud, spentDay:spentDay, left:left, td:td, el:el, rest:rest, fc:fc};
}

function renderBudget(){
  /* 月份下拉 */
  var sel = $('#bg-month');
  sel.innerHTML = MONTHS.slice().reverse().map(function(m){
    return '<option value="'+m+'"'+(m===B.month?' selected':'')+'>'+m+'</option>';
  }).join('');

  var st = paintTotals();
  var cm = st.cm;

  var cats = DAYCATS.slice().sort(function(a,b){ return (cm[b]||0)-(cm[a]||0); });
  var h = '<div class="brow hd"><span>\u5206\u7c7b</span><span>\u8fdb\u5ea6</span>'+
          '<span style="text-align:right">\u5df2\u82b1</span><span style="text-align:right">\u9884\u7b97</span>'+
          '<span style="text-align:right">\u5269\u4f59</span></div>';
  cats.forEach(function(c){
    var bud = B.cats[c]||0, sp = cm[c]||0, rm = bud-sp;
    h += '<div class="brow'+(bud>0&&sp>bud?' over':'')+'" data-cat="'+c+'">'+
         '<div class="nm">'+esc(c)+'</div>'+
         '<div class="pr"><i style="width:'+(bud>0?Math.min(100,sp/bud*100):0)+'%"></i></div>'+
         '<div class="amt">'+fmt0(sp)+'</div>'+
         '<div><input type="number" min="0" step="10" data-bcat="'+c+'" value="'+bud+'"></div>'+
         '<div class="rem'+(rm<0?' neg':'')+'">'+fmt0(rm)+'</div></div>';
  });
  $('#bg-rows').innerHTML = h;

  /* 大额类目 */
  var big = BIG.filter(function(c){ return (cm[c]||0)>0; })
               .sort(function(a,b){ return (cm[b]||0)-(cm[a]||0); });
  var bh = '';
  if(big.length){
    var bt = big.reduce(function(s,c){ return s+(cm[c]||0); }, 0);
    bh = '<div class="brk"><div class="ti">\u4e0d\u8ba1\u5165\u6708\u9884\u7b97\u7684\u5927\u989d\u7c7b\u76ee\uff08\u672c\u6708\u5b9e\u9645 '+fmt0(bt)+
         '\uff0c\u5efa\u8bae\u8d70\u5b66\u671f\u5907\u7528\u91d1\uff09</div>';
    big.forEach(function(c){
      bh += '<div class="it"><span>'+esc(c)+'</span><b>'+fmt0(cm[c])+'</b></div>';
    });
    bh += '</div>';
  }
  $('#bg-big').innerHTML = bh;
}

/* 输入：即时更新预算总额与进度，失焦后整段重排 */
document.addEventListener('input', function(e){
  var t = e.target;
  if(!t || !t.getAttribute || !t.getAttribute('data-bcat')) return;
  var c = t.getAttribute('data-bcat');
  var v = parseFloat(t.value);
  B.cats[c] = isNaN(v) || v<0 ? 0 : v;
  saveB();
  paintTotals();
});
document.addEventListener('change', function(e){
  var t = e.target;
  if(t && t.getAttribute && t.getAttribute('data-bcat')) renderBudget();
});

/* ============================================================
   绑定与初始化
   ============================================================ */
function initHeat(){
  var box = $('#hm-years');
  if(!box) return;
  box.onclick = function(e){
    var b = e.target.closest('[data-hy]');
    if(!b) return;
    HM.year = b.getAttribute('data-hy');
    renderHeat();
  };
  renderHeat();
}

function initBudget(){
  var sel = $('#bg-month');
  if(!sel) return;
  sel.onchange = function(){ B.month = sel.value; saveB(); renderBudget(); };

  $('#bg-auto').onclick = function(){
    B.cats = autoBudget();
    saveB(); renderBudget();
  };
  $('#bg-def').onclick = function(){
    B.cats = JSON.parse(JSON.stringify(DEF));
    DAYCATS.forEach(function(c){ if(typeof B.cats[c]!=='number') B.cats[c]=0; });
    saveB(); renderBudget();
  };
  $('#bg-clear').onclick = function(){
    DAYCATS.forEach(function(c){ B.cats[c]=0; });
    saveB(); renderBudget();
  };
  renderBudget();
}


renderInsights();
initHeat();
initBudget();

/* 分类改动后就地重绘：洞察结论、预算执行都会变 */
if(window.__onCatChange){
  window.__onCatChange(function(){
    renderInsights();
    renderBudget();
  });
}

/* 暴露给外部调试 */
window.__v3 = {insights: buildInsights, B: B, render: function(){
  renderInsights(); renderHeat(); renderBudget();
}};
})();
