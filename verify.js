/* 双线判定模型校准脚本 · V2
 * 用法：node verify.js
 * 断言关键规则 + 穷举全部 3^12 × 2^2 路径的结局分布。
 */
'use strict';

var D = require('./game-data.js');
var E = require('./engine.js');

function clone(o) { return JSON.parse(JSON.stringify(o)); }

var failures = 0;
function check(name, cond) {
  if (cond) console.log('  ✓ ' + name);
  else { failures++; console.error('  ✗ ' + name); }
}

console.log('=== 结构校验 ===');
check('流程节点共 14 个', D.flow.length === 14);
check('每条线 6 主节点 + 1 临场', D.sides.R.nodes.length === 6 && D.sides.S.nodes.length === 6);
check('跨线影响规则 6 条', D.crossEffects.length === 6);
check('组合结局 9 种', Object.keys(D.combos).length === 9);

var validCross = D.crossEffects.every(function (x) {
  var src = D.sides[x.from[0]];
  var node = src.nodes.filter(function (n) { return n.id === x.from; })[0];
  return node && node.options.some(function (o) { return o.key === x.option; }) &&
    D.sides[x.to].dims.some(function (d) { return d === Object.keys(x.effect)[0]; });
});
check('跨线影响引用有效', validCross);
check('每个流程节点可解析', D.flow.every(function (f) { return !!E.nodeOf(f.side, f.node); }));

console.log('\n=== 规则断言 ===');
function node(side, id) {
  return D.sides[side].nodes.filter(function (n) { return n.id === id; })[0];
}

var g = E.createGame();
E.applyChoice(g, D.flow[0], node('R', 'R-1').options[0]);
E.applyChoice(g, D.flow[1], node('S', 'S-1').options[0]);
var s0 = g.lines.R.scores.S, t0 = g.lines.R.scores.T;
E.applyChoice(g, D.flow[4], node('R', 'R-3').options[0]);
check('R-3A 触发 leak（S−3、T−2）',
  g.lines.R.flagCount === 1 && g.lines.R.scores.S === s0 - 3 && g.lines.R.scores.T === t0 - 2);

var g2 = E.createGame();
E.applyChoice(g2, D.flow[0], node('R', 'R-1').options[1]);
E.applyChoice(g2, D.flow[2], node('R', 'R-2').options[1]);
E.applyChoice(g2, D.flow[6], node('R', 'R-4').options[0]);
E.applyChoice(g2, D.flow[10], node('R', 'R-6').options[0]);
check('R-6A 完成核实与正式补救',
  g2.lines.R.flagCount === 0 && g2.lines.R.pendingResolved === true && g2.lines.R.formalRemedy === true);

var g3 = E.createGame();
E.applyChoice(g3, D.flow[0], node('R', 'R-1').options[1]);
E.applyChoice(g3, D.flow[2], node('R', 'R-2').options[1]);
E.applyChoice(g3, D.flow[6], node('R', 'R-4').options[0]);
E.applyChoice(g3, D.flow[10], node('R', 'R-6').options[1]);
check('R-6B 兑现隐患触发 leak', g3.lines.R.flagCount === 1);

/* 跨线影响：R-2A 使保卫线 E+1、C+1 */
var g4 = E.createGame();
E.applyChoice(g4, D.flow[2], node('R', 'R-2').options[0]);
check('R-2A 跨线影响保卫线 E+1、C+1',
  g4.lines.S.scores.E === 1 && g4.lines.S.scores.C === 1 && g4.lines.S.crossIn.length === 1);

var g5 = E.createGame();
E.applyChoice(g5, D.flow[3], node('S', 'S-2').options[1]);
check('S-2B 跨线影响反抗线 S+1',
  g5.lines.R.scores.S === 1 && g5.lines.R.crossIn.length === 1);
check('S-2B 同时触发 waver', g5.lines.S.flagCount === 1);

/* 回溯重放 */
function makeFullPath() {
  var gx = E.createGame(), hist = [];
  D.flow.forEach(function (item, idx) {
    var n = E.nodeOf(item.side, item.node);
    var opt = n.options[0];
    if (item.finale) E.applyFinale(gx, item, opt);
    else E.applyChoice(gx, item, opt);
    hist.push({ flow: idx, side: item.side, node: item.node, option: opt.key, label: opt.label });
  });
  return hist;
}
var full = makeFullPath();
var rewound = E.rewindTo(full, 6);
check('回溯到第 6 节点后 flowIndex 正确', rewound.flowIndex === 6);
check('回溯后仅保留前 6 步历史',
  rewound.lines.R.history.length + rewound.lines.S.history.length === 6);
var replayed = E.replay(full);
check('完整重放得到终局', replayed.completed === true && replayed.flowIndex === 14);
var settledFull = E.settle(replayed);
check('双线结算产生组合键', /^[RS][123]-[RS][123]$/.test(settledFull.comboKey));
check('组合评价存在', D.combos[settledFull.comboKey] !== undefined);

if (failures) { console.error('\n断言失败 ' + failures + ' 项'); process.exit(1); }

/* 穷举：每节点取全部选项（临场 3 项） */
console.log('\n=== 穷举校准 ===');
var tally = {}, total = 0;
var rTally = {}, sTally = {};

function walk(idx, game) {
  if (idx === D.flow.length) {
    var res = E.settle(game);
    tally[res.comboKey] = (tally[res.comboKey] || 0) + 1;
    rTally[res.R.key] = (rTally[res.R.key] || 0) + 1;
    sTally[res.S.key] = (sTally[res.S.key] || 0) + 1;
    total++;
    return;
  }
  var item = D.flow[idx];
  var n = E.nodeOf(item.side, item.node);
  n.options.forEach(function (opt) {
    var g = clone(game);
    if (item.finale) E.applyFinale(g, item, opt);
    else E.applyChoice(g, item, opt);
    walk(idx + 1, g);
  });
}
walk(0, E.createGame());

console.log('路径总数：' + total);
[['R', rTally], ['S', sTally]].forEach(function (pair) {
  var k = pair[0], t = pair[1];
  console.log('\n' + D.sides[k].name + '：');
  ['1', '2', '3'].forEach(function (i) {
    var code = k + i;
    console.log('  ' + code + '《' + D.sides[k].endings[code].name + '》 ' +
      String(t[code] || 0).padStart(7) + '  ' + ((t[code] || 0) / total * 100).toFixed(1) + '%');
  });
  var sorted = ['1', '2', '3'].sort(function (a, b) { return (t[k + b] || 0) - (t[k + a] || 0); });
  check('中间结局 ' + k + '2 为最常见落点', sorted[0] === '2');
});

console.log('\n组合结局分布：');
Object.keys(tally).sort().forEach(function (key) {
  console.log('  ' + key + ' 《' + D.combos[key].name + '》 ' +
    String(tally[key]).padStart(7) + '  ' + (tally[key] / total * 100).toFixed(1) + '%');
});
check('9 种组合结局全部可达', Object.keys(tally).length === 9);

console.log('\n' + (failures ? '失败 ' + failures + ' 项' : '全部通过'));
process.exit(failures ? 1 : 0);
