/* 单阵营判定模型校准脚本 · V3
 * 用法：node verify.js
 * 断言关键规则 + 穷举两条线各 3^7 条路径的结局分布。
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
check('每条线 7 个决策点', D.flows.R.length === 7 && D.flows.S.length === 7);
check('每条线 6 主节点 + 1 临场',
  D.sides.R.nodes.length === 6 && D.sides.S.nodes.length === 6 &&
  D.flows.R[6].finale === true && D.flows.S[6].finale === true);
check('每条线 3 种结局',
  Object.keys(D.sides.R.endings).length === 3 && Object.keys(D.sides.S.endings).length === 3);
check('不再包含跨线影响与组合结局', D.crossEffects === undefined && D.combos === undefined);
check('全部节点可解析', ['R', 'S'].every(function (k) {
  return D.flows[k].every(function (f) { return !!E.nodeOf(f.side, f.node); });
}));
check('命运分歧点标记正确',
  D.flows.R.filter(function (f) { return f.fateful; }).length === 4 &&
  D.flows.S.filter(function (f) { return f.fateful; }).length === 4);

var allOpts = ['R', 'S'].reduce(function (arr, k) {
  return arr.concat(D.sides[k].nodes.reduce(function (a, n) { return a.concat(n.options); }, []), D.sides[k].finale.options);
}, []);
check('序章与全部节点正文不少于 5 段',
  ['R', 'S'].every(function (k) {
    return D.sides[k].intro.length >= 5 &&
      D.sides[k].nodes.every(function (n) { return n.story.length >= 5; });
  }));
check('临场正文不少于 5 段',
  D.sides.R.finale.story.length >= 5 && D.sides.S.finale.story.length >= 5);
check('全部 ' + allOpts.length + ' 个选项具备即时反馈文本',
  allOpts.every(function (o) { return typeof o.feedback === 'string' && o.feedback.length >= 20; }));
check('结局正文不少于 5 段、条件变体不少于 3 条',
  ['R', 'S'].every(function (k) {
    return Object.keys(D.sides[k].endings).every(function (c) {
      var e = D.sides[k].endings[c];
      return e.body.length >= 5 && e.variants.length >= 3;
    });
  }));

console.log('\n=== 规则断言 ===');
function node(side, id) {
  return D.sides[side].nodes.filter(function (n) { return n.id === id; })[0];
}
function flow(side, id) {
  return D.flows[side].filter(function (f, i) { return f.node === id; })[0];
}
function play(side, ids, optionKeys) {
  var g = E.createGame(side);
  ids.forEach(function (id, i) {
    E.applyChoice(g, flow(side, id), node(side, id).options[optionKeys[i]]);
  });
  return g;
}

var baseR = play('R', ['R-1', 'R-2'], [0, 0]);
var g1 = play('R', ['R-1', 'R-2', 'R-3'], [0, 0, 0]);
check('R-3A 触发 leak（S−3、T−2）',
  g1.line.flagCount === 1 &&
  g1.line.scores.S === baseR.line.scores.S - 3 &&
  g1.line.scores.T === baseR.line.scores.T - 2);

var g2 = play('R', ['R-1', 'R-2', 'R-4', 'R-6'], [1, 1, 0, 0]);
check('R-6A 完成核实与正式补救',
  g2.line.flagCount === 0 && g2.line.pendingResolved === true && g2.line.formalRemedy === true);

var g3 = play('R', ['R-1', 'R-2', 'R-4', 'R-6'], [1, 1, 0, 1]);
check('R-6B 兑现隐患触发 leak', g3.line.flagCount === 1);

var baseS = play('S', ['S-1'], [0]);
var g4 = play('S', ['S-1', 'S-2'], [0, 1]);
check('S-2B 触发 waver', g4.line.flagCount === 1 && g4.line.scores.L === baseS.line.scores.L - 3);

var g5 = play('S', ['S-1', 'S-2', 'S-6'], [0, 1, 0]);
check('S-6A 完成正式补救', g5.line.formalRemedy === true);

var g5b = play('S', ['S-1', 'S-2', 'S-6'], [0, 1, 1]);
check('S-6B 未完成正式补救', g5b.line.formalRemedy === false);

var g6 = E.createGame('R');
E.applyChoice(g6, flow('R', 'R-1'), node('R', 'R-1').options[0]);
check('单局只包含所选阵营的状态', g6.side === 'R' && !!g6.line && E.flowOf(g6).length === 7);

/* 回溯重放 */
function makeFullPath(side) {
  var g = E.createGame(side), hist = [];
  D.flows[side].forEach(function (item, idx) {
    var n = E.nodeOf(side, item.node);
    var opt = n.options[0];
    if (item.finale) E.applyFinale(g, item, opt);
    else E.applyChoice(g, item, opt);
    hist.push({ flow: idx, side: side, node: item.node, option: opt.key, label: opt.label });
  });
  return hist;
}
var fullR = makeFullPath('R');
var rewound = E.rewindTo(fullR, 3, 'R');
check('回溯到第 4 节点后 flowIndex 正确', rewound.flowIndex === 3);
check('回溯后仅保留前 3 步历史', rewound.line.history.length === 3);
var replayed = E.replay(fullR, 'R');
check('完整重放得到终局', replayed.completed === true && replayed.flowIndex === 7);
check('结算返回单个结局键', /^R[123]$/.test(E.settle(replayed).key));

if (failures) { console.error('\n断言失败 ' + failures + ' 项'); process.exit(1); }

/* 穷举：每条线 3^6 × 3 路径 */
console.log('\n=== 穷举校准 ===');
function walk(side, idx, game, tally) {
  if (idx === D.flows[side].length) {
    var res = E.settle(game);
    tally[res.key] = (tally[res.key] || 0) + 1;
    return;
  }
  var item = D.flows[side][idx];
  var n = E.nodeOf(side, item.node);
  n.options.forEach(function (opt) {
    var g = clone(game);
    if (item.finale) E.applyFinale(g, item, opt);
    else E.applyChoice(g, item, opt);
    walk(side, idx + 1, g, tally);
  });
}
['R', 'S'].forEach(function (side) {
  var tally = {}, total = 0;
  walk(side, 0, E.createGame(side), tally);
  Object.keys(tally).forEach(function (k) { total += tally[k]; });
  console.log('\n' + D.sides[side].name + ' · 路径总数 ' + total + '：');
  ['1', '2', '3'].forEach(function (i) {
    var code = side + i;
    console.log('  ' + code + '《' + D.sides[side].endings[code].name + '》 ' +
      String(tally[code] || 0).padStart(6) + '  ' + ((tally[code] || 0) / total * 100).toFixed(1) + '%');
  });
  var sorted = ['1', '2', '3'].sort(function (a, b) { return (tally[side + b] || 0) - (tally[side + a] || 0); });
  check('中间结局 ' + side + '2 为最常见落点', sorted[0] === '2');
  check(side + ' 线 3 种结局全部可达', Object.keys(tally).length === 3);
});

console.log('\n' + (failures ? '失败 ' + failures + ' 项' : '全部通过'));
process.exit(failures ? 1 : 0);
