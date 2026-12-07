/* ============================================================
   分类规则自学习（必须最先执行：在 data.js 之后、主脚本之前）
   1) 读取本机保存的「商户 → 分类」规则并改写 R
   2) 用与 export_site_data.py 完全一致的口径重算全部聚合
   3) 在明细表上提供「点分类 → 改分类 → 记住这个商户」的交互
   ============================================================ */
(function(){
'use strict';

var D = window.DATA, R = D.rows;
var RC_KEY = 'ledger.catrule.v1';
var EXP = '\u652f\u51fa', INC = '\u6536\u5165';
/* 原始分类快照：每次改分类都从这份快照重新套规则，
   这样删掉规则、或把规则改回去时能准确还原，不会残留上一次的结果。 */
var ORIG = R.map(function(r){ return r[7]; });

function r2(v){ return Math.round(v * 100) / 100; }
function loadRules(){
  var o = null;
  try{ o = JSON.parse(localStorage.getItem(RC_KEY) || 'null'); }catch(e){ o = null; }
  return (o && typeof o === 'object') ? o : {};
}
var RULES = loadRules();
window.__catRules = RULES;
window.__catRuleVersion = Object.keys(RULES).length;

/* ---------- 1. 应用规则 ----------
   规则值有两种形态：
     字符串  "餐饮"                        → 这个商户的所有笔都归这一类
     对象    {"1.6":"生活日用","*":"餐饮"}  → 按金额分档；"*" 是兜底，
                                              没有 "*" 的金额档保持原分类不动。
   同一商户不同用途必须靠第二种表达，例如企鹅共享 1.6 元是洗衣、其余是打水。
------------------------------------------------------------------------- */
function amtKey(v){ return String(Math.round(v * 100) / 100); }

function ruleFor(v, amt){
  if(v === null || v === undefined) return null;
  if(typeof v === 'string') return v || null;
  if(typeof v !== 'object') return null;
  var k = amtKey(amt);
  if(Object.prototype.hasOwnProperty.call(v, k)) return v[k];
  if(Object.prototype.hasOwnProperty.call(v, '*')) return v['*'];
  return null;
}

function ruleText(v){
  if(typeof v === 'string') return v;
  if(!v || typeof v !== 'object') return '\u2014';
  var ks = Object.keys(v).filter(function(k){ return k !== '*'; })
    .sort(function(a, b){ return (+a) - (+b); });
  var parts = ks.map(function(k){ return '\u00a5' + (+k).toFixed(2) + ' ' + v[k]; });
  if(v['*']) parts.push('\u5176\u4f59 ' + v['*']);
  return parts.join(' / ') || '\u2014';
}

function applyRules(){
  var keys = Object.keys(RULES);
  var hit = 0;
  for(var i = 0; i < R.length; i++){
    var r = R[i], base = ORIG[i], p = r[9];
    var to = (keys.length && p && Object.prototype.hasOwnProperty.call(RULES, p))
      ? ruleFor(RULES[p], r[6]) : null;
    var next = to || base;          // 规则没命中就回到原始分类
    if(next !== r[7]){ r[7] = next; hit++; }
  }
  return hit;
}

/* ---------- 重绘总线 ----------
   分类变了，钱的总数没变，但所有「按分类聚合」的视图都过期了：
   分类占比、透视表、商户表、结构三档、对比差额、预算执行、洞察结论、长图。
   各模块把自己的渲染函数注册进来，改完分类就地重算重绘，不用刷新页面。 */
var HOOKS = [];
window.__onCatChange = function(fn){
  if(typeof fn === 'function'){ HOOKS.push(fn); return HOOKS.length; }
  return HOOKS.length;
};

function applyChange(){
  var hit = applyRules();
  rebuild();
  var fail = 0;
  for(var i = 0; i < HOOKS.length; i++){
    try{ HOOKS[i](); }catch(e){ fail++; if(window.console) console.error('[cat hook]', e); }
  }
  return { hit: hit, hooks: HOOKS.length, fail: fail };
}

/* ---------- 2. 重算聚合 ---------- */
function agg(keyf){
  var z = {};
  R.forEach(function(x){
    var k = keyf(x);
    var o = z[k];
    if(!o){ o = z[k] = { i:0, e:0, n:0, ic:0, ec:0, nc:0 }; }
    if(x[5] === INC){ o.i += x[6]; o.ic++; }
    else if(x[5] === EXP){ o.e += x[6]; o.ec++; }
    else { o.n += x[6]; o.nc++; }
  });
  var out = {};
  Object.keys(z).sort().forEach(function(k){
    var o = z[k];
    out[k] = { i:r2(o.i), e:r2(o.e), n:r2(o.n), ic:o.ic, ec:o.ec, nc:o.nc };
  });
  return out;
}

function rebuild(){
  D.monthly = agg(function(x){ return x[2]; });
  D.yearly  = agg(function(x){ return String(x[3]); });
  D.byCat   = agg(function(x){ return x[7]; });
  D.byCh    = agg(function(x){ return x[4]; });

  // 商户 TOP40（仅支出，分类取最后一次命中）
  var pm = {}, order = [];
  R.forEach(function(x){
    if(x[5] !== EXP) return;
    var p = x[9] || '(\u672a\u77e5)';
    if(!pm[p]){ pm[p] = { amt:0, n:0, cat:'' }; order.push(p); }
    pm[p].amt += x[6]; pm[p].n++; pm[p].cat = x[7];
  });
  D.topParty = order.map(function(p){
    return [p, r2(pm[p].amt), pm[p].n, pm[p].cat];
  }).sort(function(a,b){ return b[1] - a[1]; }).slice(0, 40);

  // 分类 × 月 透视（支出）
  var piv = {};
  R.forEach(function(x){
    if(x[5] !== EXP) return;
    var c = x[7];
    if(!piv[c]) piv[c] = {};
    piv[c][x[2]] = (piv[c][x[2]] || 0) + x[6];
  });
  var pv = {};
  Object.keys(piv).forEach(function(c){
    pv[c] = {};
    Object.keys(piv[c]).sort().forEach(function(m){ pv[c][m] = r2(piv[c][m]); });
  });
  D.pivot = pv;

  // 逐日支出
  var dy = {};
  R.forEach(function(x){
    if(x[5] !== EXP) return;
    dy[x[0]] = (dy[x[0]] || 0) + x[6];
  });
  var dv = {};
  Object.keys(dy).sort().forEach(function(d){ dv[d] = r2(dy[d]); });
  D.daily = dv;

  // 开学后（与 export_site_data.py 同一口径）
  var SCH = '2026-09-10';
  var EX = { '\u793e\u4f1a\u4fdd\u969c':1, '\u533b\u7597\u5065\u5eb7':1, '\u4eba\u60c5\u5f80\u6765':1 };
  if(D.school){
    var sr = R.filter(function(x){ return x[0] >= SCH && x[5] === EXP; });
    var life = sr.filter(function(x){ return !EX[x[7]]; });
    var once = sr.filter(function(x){ return EX[x[7]]; });
    var sum = function(a){ return a.reduce(function(s,x){ return s + x[6]; }, 0); };
    D.school.life = r2(sum(life));
    D.school.once = r2(sum(once));
    D.school.onceItems = once.slice().sort(function(a,b){ return b[6] - a[6]; }).slice(0, 15)
      .map(function(x){ return [x[0], x[7], r2(x[6]), x[9]]; });
    var lc = {};
    life.forEach(function(x){ lc[x[7]] = (lc[x[7]] || 0) + x[6]; });
    var lo = {};
    Object.keys(lc).sort(function(a,b){ return lc[b] - lc[a]; })
      .forEach(function(k){ lo[k] = r2(lc[k]); });
    D.school.lifeCat = lo;
  }
}

var HIT = applyRules();
if(HIT > 0) rebuild();

/* ---------- 3. 交互：点分类改分类 ---------- */
function cats(){ return (D.meta.cats || []).slice(); }

function toast(msg, actionText, action){
  var old = document.getElementById('cr-toast');
  if(old) old.parentNode.removeChild(old);
  var t = document.createElement('div');
  t.id = 'cr-toast';
  t.className = 'cr-toast';
  t.innerHTML = '<span>' + msg + '</span>';
  if(actionText){
    var b = document.createElement('button');
    b.className = 'cr-tbtn';
    b.textContent = actionText;
    b.onclick = action;
    t.appendChild(b);
  }
  document.body.appendChild(t);
  setTimeout(function(){ if(t.parentNode) t.parentNode.removeChild(t); }, actionText ? 9000 : 3200);
}

function saveRules(){
  try{ localStorage.setItem(RC_KEY, JSON.stringify(RULES)); }catch(e){}
  window.__catRules = RULES;
  window.__catRuleVersion = Object.keys(RULES).length;
}
function snapRules(){ return JSON.parse(JSON.stringify(RULES)); }
function restoreRules(snap){
  RULES = JSON.parse(JSON.stringify(snap));
  saveRules();
  applyChange();
}

/* 同商户、同金额的笔数（用来判断「按金额分档」值不值得提供） */
function sameAmtCount(party, amt){
  var k = amtKey(amt), n = 0;
  R.forEach(function(r){ if(r[9] === party && amtKey(r[6]) === k) n++; });
  return n;
}
function samePartyCount(party){
  var n = 0;
  R.forEach(function(r){ if(r[9] === party) n++; });
  return n;
}

/* 居中弹层：选分类 + 选生效范围 */
function openPicker(party, cur, amt, onPick){
  var old = document.getElementById('cr-pick');
  if(old) old.parentNode.removeChild(old);

  var mask = document.createElement('div');
  mask.id = 'cr-pick';
  mask.className = 'cr-mask';

  var masked = /\*/.test(String(party || ''));
  var nA = sameAmtCount(party, amt), nP = samePartyCount(party);
  var split = !!(RULES[party] && typeof RULES[party] === 'object');
  // 同一金额反复出现，说明这个商户确实是「一类用途一个价」，默认只改这一档
  var defScope = (nA >= 2 || split) ? 'amt' : 'all';
  var amtTxt = '\u00a5' + (+amt).toFixed(2);

  var box = document.createElement('div');
  box.className = 'cr-box';
  box.innerHTML =
    '<div class="cr-hd">\u6539\u5206\u7c7b</div>' +
    '<div class="cr-sub">\u8fd9\u4e00\u7b14\uff1a<b>' + String(party || '(\u7a7a)').replace(/[&<>"]/g, function(c){
        return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]; }) +
      '</b> \u00b7 ' + amtTxt + '</div>' +
    (masked
      ? '<div class="cr-warn">\u8fd9\u4e2a\u5546\u6237\u540d\u88ab\u6e20\u9053\u8131\u654f\u4e86\uff08\u542b * \u53f7\uff09\uff0c\u53ef\u80fd\u5bf9\u5e94\u591a\u4e2a\u4e0d\u540c\u7684\u4eba\u6216\u5e97\u3002\u8bb0\u4f4f\u7684\u89c4\u5219\u4f1a\u4e00\u5e76\u5e94\u7528\u5230\u540c\u540d\u8bb0\u5f55\u4e0a\uff0c\u8bf7\u8c28\u614e\u3002</div>'
      : '') +
    '<div class="cr-scope">' +
      '<label' + (defScope === 'amt' ? ' class="on"' : '') + '>' +
        '<input type="radio" name="cr-scope" value="amt"' + (defScope === 'amt' ? ' checked' : '') + '>' +
        '<span>\u53ea\u6539 <b>' + amtTxt + '</b> \u8fd9\u4e00\u6863<em>\u540c\u4ef7 ' + nA + ' \u7b14</em></span></label>' +
      '<label' + (defScope === 'all' ? ' class="on"' : '') + '>' +
        '<input type="radio" name="cr-scope" value="all"' + (defScope === 'all' ? ' checked' : '') + '>' +
        '<span>\u6539\u300c' + String(party || '').replace(/[&<>"]/g, function(c){
            return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]; }) + '\u300d\u5168\u90e8<em>\u5171 ' + nP + ' \u7b14</em></span></label>' +
    '</div>' +
    '<div class="cr-tip">\u9009\u5b9a\u540e\u6240\u6709\u56fe\u8868\u5f53\u573a\u91cd\u7b97\uff0c\u4e0d\u7528\u5237\u65b0\u3002\u540c\u4e00\u4e2a\u5546\u6237\u4e0d\u540c\u7528\u9014\u65f6\u8bf7\u7528\u300c\u53ea\u6539\u8fd9\u4e00\u6863\u300d\u3002</div>' +
    '<div class="cr-grid"></div>' +
    '<div class="cr-ft"><button class="cr-cancel">\u53d6\u6d88</button></div>';

  var scope = defScope;
  box.querySelectorAll('.cr-scope input').forEach(function(inp){
    inp.onchange = function(){
      scope = inp.value;
      box.querySelectorAll('.cr-scope label').forEach(function(l){
        l.classList.toggle('on', l.querySelector('input').checked);
      });
    };
  });

  var grid = box.querySelector('.cr-grid');
  cats().forEach(function(c){
    var b = document.createElement('button');
    b.className = 'cr-opt' + (c === cur ? ' on' : '');
    b.textContent = c;
    b.onclick = function(){ close(); onPick(c, scope); };
    grid.appendChild(b);
  });
  function close(){ if(mask.parentNode) mask.parentNode.removeChild(mask); }
  mask.onclick = function(e){ if(e.target === mask) close(); };
  box.querySelector('.cr-cancel').onclick = close;
  mask.appendChild(box);
  document.body.appendChild(mask);
}

/* 规则管理 */
function openManager(){
  var keys = Object.keys(RULES);
  var old = document.getElementById('cr-pick');
  if(old) old.parentNode.removeChild(old);

  var mask = document.createElement('div');
  mask.id = 'cr-pick';
  mask.className = 'cr-mask';
  var box = document.createElement('div');
  box.className = 'cr-box cr-box-wide';
  var h = '<div class="cr-hd">\u5206\u7c7b\u89c4\u5219 \u00b7 ' + keys.length + ' \u6761</div>' +
    '<div class="cr-tip">\u89c4\u5219\u6309\u300c\u4ea4\u6613\u5bf9\u65b9\u300d\u7cbe\u786e\u5339\u914d\uff0c\u4f18\u5148\u7ea7\u9ad8\u4e8e\u5173\u952e\u8bcd\u81ea\u52a8\u5206\u7c7b\u3002\u5e26 \u00a5 \u7684\u662f\u6309\u91d1\u989d\u5206\u6863\uff0c\u300c\u5176\u4f59\u300d\u662f\u672a\u5217\u51fa\u7684\u91d1\u989d\u3002\u5220\u6389\u67d0\u6761\u5373\u6062\u590d\u539f\u6765\u7684\u81ea\u52a8\u5f52\u7c7b\uff0c\u7acb\u5373\u751f\u6548\u3002</div>';
  if(!keys.length){
    h += '<div class="cr-empty">\u8fd8\u6ca1\u6709\u89c4\u5219\u3002<br>\u53bb\u300c\u660e\u7ec6\u300d\u9875\u70b9\u4efb\u610f\u4e00\u884c\u7684\u5206\u7c7b\u6807\u7b7e\uff0c\u5c31\u80fd\u628a\u90a3\u4e2a\u5546\u6237\u56fa\u5b9a\u6210\u67d0\u4e00\u7c7b\u3002</div>';
  } else {
    h += '<div class="cr-list">';
    keys.sort().forEach(function(k){
      var v = RULES[k];
      var multi = (v && typeof v === 'object');
      h += '<div class="cr-row' + (multi ? ' cr-multi' : '') + '"><span class="cr-p">' + k.replace(/[&<>"]/g, function(c){
              return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]; }) + '</span>' +
           '<span class="cr-arrow">\u2192</span><span class="cr-c">' + ruleText(v) + '</span>' +
           '<button class="cr-del" data-k="' + encodeURIComponent(k) + '">\u5220\u9664</button></div>';
    });
    h += '</div>';
  }
  h += '<div class="cr-ft"><button class="cr-cancel">关闭</button></div>';
  box.innerHTML = h;

  box.querySelectorAll('.cr-del').forEach(function(b){
    b.onclick = function(){
      var k = decodeURIComponent(b.getAttribute('data-k'));
      delete RULES[k];
      saveRules();
      var res = applyChange();                     // 删完立刻还原，不用刷新
      mask.parentNode.removeChild(mask);
      toast('已删除规则「' + k + '」，' + res.hit + ' 笔回到原分类');
      setTimeout(openManager, 120);
    };
  });
  mask.onclick = function(e){ if(e.target === mask) mask.parentNode.removeChild(mask); };
  box.querySelector('.cr-cancel').onclick = function(){ mask.parentNode.removeChild(mask); };
  mask.appendChild(box);
  document.body.appendChild(mask);
}

function setRule(party, scope, amt, cat){
  if(scope === 'all'){ RULES[party] = cat; return; }
  var v = RULES[party];
  if(!v || typeof v !== 'object'){
    // 原来整商户统一归类时，把它降级成「其余」兜底，保住其他金额档的归属
    v = (typeof v === 'string' && v) ? { '*': v } : {};
  }
  v[amtKey(amt)] = cat;
  RULES[party] = v;
}

function bindDetail(){
  var tbl = document.getElementById('t-detail');
  if(!tbl) return;

  tbl.addEventListener('click', function(e){
    var tag = e.target;
    while(tag && tag !== tbl && !(tag.className && String(tag.className).indexOf('tag') === 0)) tag = tag.parentNode;
    if(!tag || tag === tbl) return;
    var td = tag.parentNode;
    if(!td || td.cellIndex !== 4) return;          // 只认「分类」列
    var tr = td.parentNode;
    var ri = tr.getAttribute('data-ri');
    if(ri === null) return;
    var rec = R[+ri];
    if(!rec) return;
    var party = rec[9];
    if(!party){ toast('这一笔没有交易对方，无法建立规则'); return; }

    e.stopPropagation();
    openPicker(party, rec[7], rec[6], function(c, scope){
      var un = snapRules();                        // 留一份，用来撤销
      setRule(party, scope, rec[6], c);
      saveRules();
      var res = applyChange();                     // 就地重算 + 重绘，不刷新
      var what = scope === 'all'
        ? '「' + party + '」全部'
        : '「' + party + '」\u00a5' + (+rec[6]).toFixed(2) + ' 这一档';
      if(res.fail){
        toast(what + ' \u2192 ' + c + '\uff0c\u4f46\u6709 ' + res.fail + ' \u5904\u56fe\u8868\u672a\u80fd\u81ea\u52a8\u91cd\u7b97\uff0c\u8bf7\u5237\u65b0\u9875\u9762',
              '刷新', function(){ location.reload(); });
      } else {
        toast(what + ' \u2192 ' + c + '\uff0c\u5df2\u5f53\u573a\u91cd\u7b97 ' + res.hit + ' \u7b14',
              '\u64a4\u9500', function(){
                restoreRules(un);
                toast('\u5df2\u64a4\u9500\uff0c\u56fe\u8868\u4e5f\u8ddf\u7740\u56de\u53bb\u4e86');
              });
      }
    });
  });
}

function bindManagerBtn(){
  var b = document.getElementById('f-rules');
  if(!b) return;
  b.onclick = openManager;
  paintCount();
}
function paintCount(){
  var b = document.getElementById('f-rules');
  if(!b) return;
  var n = Object.keys(RULES).length;
  b.textContent = n ? '分类规则 ' + n : '分类规则';
}

if(document.readyState === 'loading'){
  document.addEventListener('DOMContentLoaded', function(){ bindDetail(); bindManagerBtn(); });
} else {
  bindDetail(); bindManagerBtn();
}

window.__cr = {
  rules: RULES,
  rebuilt: HIT,
  apply: applyChange,
  hooks: function(){ return HOOKS.length; },
  clear: function(){ RULES = {}; saveRules(); location.reload(); }
};
})();
