/* 《七日密令》双线判定引擎 · V2
 * 纯逻辑模块，无 DOM 依赖，可在 Node 中直接测试。
 * 支持：双线独立判定、跨线影响、选择历史与重放（完全重选回溯）、双线结算组合。
 */
(function (global) {
  'use strict';

  var DATA = (typeof module !== 'undefined' && module.exports)
    ? require('./game-data.js')
    : global.GAME_DATA;

  var EPS = 1e-6;
  function round(v) { return Math.round(v * 1000) / 1000; }

  function blankLineState() {
    return {
      scores: {}, flagCount: 0, flagLog: [], hintedFlagCount: 0,
      pending: false, pendingResolved: false, formalRemedy: false,
      history: [], finaleKey: null, finaleLabel: null, bias: null, varianceResult: null,
      crossIn: [], crossOut: []
    };
  }

  function createGame() {
    var lines = {};
    ['R', 'S'].forEach(function (k) {
      var ls = blankLineState();
      DATA.sides[k].dims.forEach(function (d) { ls.scores[d] = 0; });
      lines[k] = ls;
    });
    return { version: 2, lines: lines, flowIndex: 0, completed: false };
  }

  function nodeOf(sideKey, nodeId) {
    var side = DATA.sides[sideKey];
    if (nodeId === 'R-FINALE' || nodeId === 'S-FINALE') return side.finale;
    return side.nodes.filter(function (n) { return n.id === nodeId; })[0];
  }

  function triggerFlag(line, sideKey, nodeId) {
    var penalty = sideKey === 'R' ? { S: -2, T: -1 } : { L: -2, C: -1 };
    line.flagCount += 1;
    line.flagLog.push(nodeId || '临场处置');
    Object.keys(penalty).forEach(function (d) {
      line.scores[d] = round(line.scores[d] + penalty[d]);
    });
  }

  /* 跨线影响：把一条线的选择映射为另一条线的分值变化 */
  function applyCrossEffects(game, sideKey, nodeId, optionKey) {
    var out = [];
    DATA.crossEffects.forEach(function (x) {
      if (x.from !== nodeId || x.option !== optionKey) return;
      var target = game.lines[x.to];
      Object.keys(x.effect).forEach(function (d) {
        target.scores[d] = round(target.scores[d] + x.effect[d]);
      });
      target.crossIn.push({ id: x.id, from: nodeId, option: optionKey, text: x.text, hint: x.hint });
      game.lines[sideKey].crossOut.push({ id: x.id, to: x.to });
      out.push(x);
    });
    return out;
  }

  /* 应用主节点抉择 */
  function applyChoice(game, flowItem, option) {
    var sideKey = flowItem.side;
    var node = nodeOf(sideKey, flowItem.node);
    var line = game.lines[sideKey];
    var remedialHalved = line.flagCount >= 2;

    Object.keys(option.delta).forEach(function (d) {
      var v = option.delta[d];
      if (remedialHalved && option.restoration && v > 0) v = v / 2;
      line.scores[d] = round(line.scores[d] + v);
    });

    if (option.triggerFlag) triggerFlag(line, sideKey, node.id);
    if (option.pendingFlag) line.pending = true;

    if (Object.prototype.hasOwnProperty.call(option, 'resolvePending')) {
      if (option.resolvePending) {
        line.formalRemedy = true;
        if (line.pending) { line.pending = false; line.pendingResolved = true; }
      } else if (line.pending) {
        line.pending = false;
        triggerFlag(line, sideKey, node.id);
      }
    }

    var crosses = applyCrossEffects(game, sideKey, node.id, option.key);
    line.history.push({
      flow: game.flowIndex, side: sideKey, node: node.id, option: option.key,
      label: option.label, crosses: crosses.map(function (c) { return c.id; })
    });
    game.flowIndex += 1;
    return crosses;
  }

  function hashString(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0);
  }

  /* 应用临场抉择 */
  function applyFinale(game, flowItem, option) {
    var sideKey = flowItem.side;
    var line = game.lines[sideKey];

    Object.keys(option.effects).forEach(function (d) {
      line.scores[d] = round(line.scores[d] + option.effects[d]);
    });
    line.finaleKey = option.key;
    line.finaleLabel = option.label;
    line.bias = option.bias || null;

    if (option.variance) {
      var seed = line.history.map(function (h) { return h.node + h.option; }).join('|') + option.key;
      var good = (hashString(seed) % 2) === 0;
      if (option.variance === 'R') {
        if (good) {
          line.scores.M = round(line.scores.M + 1);
          line.scores.S = round(line.scores.S - 0.5);
          line.varianceResult = 'good';
        } else {
          line.scores.M = round(line.scores.M - 0.5);
          line.scores.S = round(line.scores.S - 1);
          line.scores.T = round(line.scores.T - 0.5);
          triggerFlag(line, 'R', '临机变更');
          line.varianceResult = 'bad';
        }
      } else if (option.variance === 'S') {
        if (good) {
          line.scores.E = round(line.scores.E + 1);
          line.scores.C = round(line.scores.C - 0.5);
          line.varianceResult = 'good';
        } else {
          line.scores.L = round(line.scores.L - 1);
          line.scores.C = round(line.scores.C - 1);
          triggerFlag(line, 'S', '反向布控');
          line.varianceResult = 'bad';
        }
      }
    }

    line.history.push({
      flow: game.flowIndex, side: sideKey, node: flowItem.node, option: option.key,
      label: option.label, crosses: [], finale: true
    });
    game.flowIndex += 1;
    if (game.flowIndex >= DATA.flow.length) game.completed = true;
    return [];
  }

  function near(a, b) { return Math.abs(a - b) < EPS; }

  function totalScore(line, sideKey) {
    var side = DATA.sides[sideKey];
    var k = 0;
    side.dims.forEach(function (d) { k += side.weights[d] * line.scores[d]; });
    return Math.round(k * 10000) / 10000;
  }

  function tieBreak(line, sideKey, k, ending) {
    if (!near(k, 1.5) && !near(k, -0.5)) return ending;
    var side = DATA.sides[sideKey];
    var lastMain = side.nodes[side.nodes.length - 1];
    var last = null;
    for (var i = line.history.length - 1; i >= 0; i--) {
      if (!line.history[i].finale) { last = line.history[i]; break; }
    }
    if (!last || last.node !== lastMain.id) return ending;
    var opt = lastMain.options.filter(function (o) { return o.key === last.option; })[0];
    if (!opt) return ending;
    var w = 0;
    side.dims.forEach(function (d) { w += side.weights[d] * (opt.delta[d] || 0); });

    if (sideKey === 'R') {
      if (near(k, 1.5)) {
        if (w < 0) return 'R2';
        var clean = side.dims.every(function (d) { return line.scores[d] >= -1; });
        return (clean && ending === 'R2') ? 'R1' : ending;
      }
      return w < 0 ? 'R3' : 'R2';
    }
    if (near(k, 1.5)) {
      if (w < 0) return 'S2';
      return line.scores.L >= 0 ? 'S1' : 'S2';
    }
    return 'S2';
  }

  /* 单线结算 */
  function settleLine(line, sideKey) {
    var side = DATA.sides[sideKey];
    var k = totalScore(line, sideKey);
    var sc = line.scores;
    var ending, reason;

    if (sideKey === 'R') {
      var sBottom = sc.S <= -2, tBottom = sc.T <= -2;
      if (sBottom && tBottom) { ending = 'R3'; reason = '隐蔽与信任同时触底'; }
      else if (k < -0.5) { ending = 'R3'; reason = '综合分低于 -0.5'; }
      else if (k >= 1.5 && side.dims.every(function (d) { return sc[d] >= -1; })) {
        ending = 'R1'; reason = '综合分达标且无维度触底';
      } else { ending = 'R2'; reason = '综合分居中'; }
      ending = tieBreak(line, sideKey, k, ending);
      if (line.bias === 'R2' && ending === 'R1' && k < 2.2) {
        ending = 'R2'; reason = '临场推迟，倾向中止';
      }
    } else {
      if (!line.formalRemedy && sc.L < -1) { ending = 'S3'; reason = '立场失守且未补救'; }
      else if (!line.formalRemedy && line.flagCount >= 2) { ending = 'S3'; reason = '动摇累积且未补救'; }
      else if (k >= 1.5 && sc.L >= 0) { ending = 'S1'; reason = '综合分达标且立场未失守'; }
      else { ending = 'S2'; reason = '综合分居中或偏低'; }
      ending = tieBreak(line, sideKey, k, ending);
    }

    return {
      key: ending, name: side.endings[ending].name, tone: side.endings[ending].tone,
      K: k, reason: reason,
      scores: Object.assign({}, sc),
      flags: line.flagCount, flagLog: line.flagLog.slice(),
      finaleKey: line.finaleKey, finaleLabel: line.finaleLabel,
      varianceResult: line.varianceResult,
      crossIn: line.crossIn.slice(), crossOut: line.crossOut.slice(),
      history: line.history.slice()
    };
  }

  /* 双线结算 + 组合评价 */
  function settle(game) {
    var r = settleLine(game.lines.R, 'R');
    var s = settleLine(game.lines.S, 'S');
    var comboKey = r.key + '-' + s.key;
    var combo = DATA.combos[comboKey] || { name: '未命名', text: '' };
    return {
      R: r, S: s, comboKey: comboKey,
      comboName: combo.name, comboText: combo.text,
      codes: [r.key, s.key]
    };
  }

  function testCond(cond, line) {
    if (!cond) return false;
    var v = cond.flag !== undefined ? line.flagCount : line.scores[cond.dim];
    if (v === undefined) return false;
    switch (cond.op) {
      case '>=': return v >= cond.val;
      case '<=': return v <= cond.val;
      case '>': return v > cond.val;
      case '<': return v < cond.val;
      case '==': return v === cond.val;
      default: return false;
    }
  }

  function buildEndingText(sideKey, endingKey, line) {
    var e = DATA.sides[sideKey].endings[endingKey];
    var paragraphs = e.body.slice();
    e.variants.forEach(function (v) { if (testCond(v.cond, line)) paragraphs.push(v.text); });
    paragraphs.push(e.closer);
    return { name: e.name, tone: e.tone, paragraphs: paragraphs };
  }

  function tier(v) { return v <= -1 ? '偏低' : (v <= 1 ? '中等' : '较高'); }

  function getHint(line, sideKey) {
    var side = DATA.sides[sideKey];
    var minDim = side.dims[0], minVal = Infinity;
    side.dims.forEach(function (d) {
      if (line.scores[d] < minVal) { minVal = line.scores[d]; minDim = d; }
    });
    var level = minVal <= -1 ? 'low' : (minVal <= 1 ? 'mid' : 'high');
    var text = side.hints[minDim][level];
    if (line.flagCount > line.hintedFlagCount) {
      text += ' ' + side.flagHint;
      line.hintedFlagCount = line.flagCount;
    }
    return text;
  }

  /* 回溯：按选择序列重放，实现"完全重选"语义 */
  function replay(historyPrefix) {
    var game = createGame();
    historyPrefix.forEach(function (h) {
      var flowItem = DATA.flow[h.flow];
      if (!flowItem) return;
      var node = nodeOf(flowItem.side, flowItem.node);
      var opt = (node.options || []).filter(function (o) { return o.key === h.option; })[0];
      if (!opt) return;
      if (node === DATA.sides[flowItem.side].finale) applyFinale(game, flowItem, opt);
      else applyChoice(game, flowItem, opt);
    });
    return game;
  }

  /* 从某个流程节点回溯：保留该节点之前的选择，丢弃该节点及其后 */
  function rewindTo(fullHistory, flowIndex) {
    return replay(fullHistory.filter(function (h) { return h.flow < flowIndex; }));
  }

  var API = {
    createGame: createGame, applyChoice: applyChoice, applyFinale: applyFinale,
    settle: settle, settleLine: settleLine, totalScore: totalScore,
    buildEndingText: buildEndingText, getHint: getHint, tier: tier,
    replay: replay, rewindTo: rewindTo, nodeOf: nodeOf
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.GameEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
