/* 无浏览器 UI 流程测试 · V3
 * 覆盖：阵营二选一、单线 7 节点、流程图回溯重选、单结局、回顾与收藏。
 * 用法：node test-ui.js
 */
'use strict';

var fs = require('fs');
var vm = require('vm');
var path = require('path');

var SCREEN_IDS = [
  'screen-title', 'screen-intro', 'screen-story', 'screen-hint', 'screen-flow',
  'screen-ending', 'screen-recap', 'screen-archive'
];

function ClassList() { this.items = new Set(); }
ClassList.prototype.add = function (c) { this.items.add(c); };
ClassList.prototype.remove = function (c) { this.items.delete(c); };
ClassList.prototype.contains = function (c) { return this.items.has(c); };
ClassList.prototype.toggle = function (c, on) { if (on) this.items.add(c); else this.items.delete(c); };

function El(tag) {
  this.tagName = tag; this.children = []; this.classList = new ClassList();
  this.handlers = {}; this.attributes = {}; this.style = {};
  this._text = ''; this._html = ''; this.hidden = false; this.type = '';
  this.disabled = false;
}
Object.defineProperty(El.prototype, 'className', {
  get: function () { return Array.from(this.classList.items).join(' '); },
  set: function (v) { this.classList.items = new Set(String(v).split(/\s+/).filter(Boolean)); }
});
Object.defineProperty(El.prototype, 'textContent', {
  get: function () { return this._text; },
  set: function (v) { this._text = String(v); this.children = []; }
});
Object.defineProperty(El.prototype, 'innerHTML', {
  get: function () { return this._html; },
  set: function (v) { this._html = String(v); this.children = []; }
});
El.prototype.appendChild = function (c) { c.parent = this; this.children.push(c); return c; };
El.prototype.addEventListener = function (t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); };
El.prototype.click = function () { (this.handlers.click || []).forEach(function (fn) { fn({ target: this }); }, this); };
El.prototype.setAttribute = function (k, v) { this.attributes[k] = String(v); };
El.prototype.getAttribute = function (k) { return this.attributes[k]; };

var els = {};
SCREEN_IDS.forEach(function (id) { els[id] = new El('section'); els[id].id = id; });
els['screen-title'].classList.add('screen--active');

var store = {};
var confirmAnswer = true;
var documentMock = {
  getElementById: function (id) { if (!els[id]) els[id] = new El('div'); return els[id]; },
  querySelectorAll: function (sel) {
    if (sel === '.screen') return SCREEN_IDS.map(function (id) { return els[id]; });
    return [];
  },
  createElement: function (tag) { return new El(tag); }
};
var localStorageMock = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function (k, v) { store[k] = String(v); },
  removeItem: function (k) { delete store[k]; }
};

var sandbox = {
  console: console, document: documentMock, localStorage: localStorageMock,
  setTimeout: setTimeout, clearTimeout: clearTimeout,
  confirm: function () { return confirmAnswer; }
};
sandbox.window = sandbox;
sandbox.window.scrollTo = function () {};
sandbox.window.confirm = sandbox.confirm;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

['game-data.js', 'engine.js', 'app.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), sandbox, { filename: f });
});

var failures = 0;
function check(name, cond) {
  if (cond) console.log('  ✓ ' + name);
  else { failures++; console.error('  ✗ ' + name); }
}
function active() {
  return SCREEN_IDS.filter(function (id) { return els[id].classList.contains('screen--active'); })[0];
}
function countDone(node) {
  var out = [];
  (function walk(n) {
    n.children.forEach(function (c) {
      if (c.classList && c.classList.contains('flow-node') && c.classList.contains('is-done')) out.push(c);
      walk(c);
    });
  })(node);
  return out;
}
function playThrough(expectCode) {
  for (var i = 0; i < 7; i++) {
    if (!els['story-options'].children.length) { check('第 ' + (i + 1) + ' 节点有选项', false); return; }
    els['story-options'].children[0].click();
    if (active() !== 'screen-hint') { check('第 ' + (i + 1) + ' 节点后进入提示', false); return; }
    els['btn-hint-next'].click();
  }
  check('走完 7 个节点后进入结局', active() === 'screen-ending');
  check('结局编号正确（' + expectCode + '）', els['ending-title'].textContent.indexOf(expectCode) !== -1);
  check('结局正文含扩充段落与条件变体', els['ending-panel'].children.length >= 8);
}

console.log('=== UI 流程测试 ===');
check('初始进入标题页', active() === 'screen-title');
var htmlSrc = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
['btn-save', 'btn-load', 'btn-load-title'].forEach(function (id) {
  check('页面不含 ' + id + ' 按钮', htmlSrc.indexOf('id="' + id + '"') === -1);
});
check('初始隐藏继续游戏', els['btn-resume-title'].hidden === true);
els['btn-start'].click();
check('进入阵营选择页', active() === 'screen-intro');
check('序章含两条阵营介绍', els['intro-R'].children.length > 3 && els['intro-S'].children.length > 3);
check('阵营卡片标注选择提示',
  els['intro-R'].children.some(function (c) { return c.classList.contains('intro-pick'); }));

/* ---- 反抗线 ---- */
els['intro-R'].click();
check('选择反抗线后进入第 1 个决策点', active() === 'screen-story' && els['story-count'].textContent === '1 / 7');
playThrough('R');

els['btn-ending-flow'].click();
check('结局后可打开流程图', active() === 'screen-flow');
check('流程图渲染 4 个幕分组', els['flow-board'].children.length === 4);
var done = countDone(els['flow-board']);
check('流程图标记 7 个已走过节点', done.length === 7);

var target = done.filter(function (n) { return n.getAttribute('data-flow') === '3'; })[0];
check('可点击已走过节点回溯', !!target && target.disabled !== true);
target.click();
check('回溯后回到剧情页', active() === 'screen-story');
check('回溯后从第 4 节点重新开始', els['story-count'].textContent === '4 / 7');
playThrough('R');

els['btn-ending-recap'].click();
check('进入通关回顾', active() === 'screen-recap');
check('回顾含所选阵营的维度', els['recap-line'].children.length >= 2);
check('回顾标题含反抗线', els['recap-summary'].textContent.indexOf('反抗') !== -1);

els['btn-recap-archive'].click();
check('进入结局收藏', active() === 'screen-archive');
check('收藏含 6 个单线结局', els['archive-single'].children.length === 6);
check('结局收藏写入成功', store['qimi_dual_endings_v1'] !== undefined);

/* ---- 保卫线（重新选择阵营） ---- */
els['btn-recap-again'].click();
check('重新开始返回阵营选择', active() === 'screen-intro');
els['intro-S'].click();
check('选择保卫线后进入第 1 个决策点', active() === 'screen-story' && els['story-count'].textContent === '1 / 7');
playThrough('S');
check('保卫线结局编号正确', els['ending-title'].textContent.indexOf('S') !== -1);

/* ---- 主界面与继续游戏 ---- */
console.log('\n=== 主界面交互测试 ===');
els['btn-home'].click();
check('主界面按钮返回标题页', active() === 'screen-title');
check('返回主界面后隐藏工具条', els['toolbar'].hidden === true);
check('返回主界面后显示继续游戏', els['btn-resume-title'].hidden === false);
els['btn-resume-title'].click();
check('继续游戏回到通关结局页', active() === 'screen-ending');

/* 页面与脚本均不残留进度存档 / 读档能力 */
var appSrc = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
check('脚本不含进度存档键', appSrc.indexOf('qimi_save_v3') === -1);
check('脚本不含存档 / 读档函数',
  appSrc.indexOf('saveProgress') === -1 && appSrc.indexOf('loadProgress') === -1);
check('脚本不含已删按钮的绑定',
  appSrc.indexOf("$('btn-save')") === -1 &&
  appSrc.indexOf("$('btn-load')") === -1 &&
  appSrc.indexOf("$('btn-load-title')") === -1);
check('脚本保留继续游戏与主界面入口',
  appSrc.indexOf('resumeGame') !== -1 && appSrc.indexOf('goHome') !== -1);

/* ---- 选项即时反馈 ---- */
console.log('\n=== 文案反馈测试 ===');
var GD = sandbox.GAME_DATA;
els['btn-home'].click();
els['btn-start'].click();
els['intro-R'].click();
els['story-options'].children[0].click();
check('提示页显示「这一刻」即时反馈',
  active() === 'screen-hint' && els['hint-feedback'].hidden === false);
check('反馈与所选选项 A 一致',
  els['hint-feedback-text'].textContent === GD.sides.R.nodes[0].options[0].feedback);
check('定性处境提示仍然保留', els['hint-text'].textContent.length > 0);
els['btn-hint-next'].click();

els['btn-open-flow'].click();
var firstNode = countDone(els['flow-board']).filter(function (n) {
  return n.getAttribute('data-flow') === '0';
})[0];
firstNode.click();
check('流程图可回溯至第 1 节点', els['story-count'].textContent === '1 / 7');
els['story-options'].children[1].click();
check('改选 B 后即时反馈随之变化',
  els['hint-feedback-text'].textContent === GD.sides.R.nodes[0].options[1].feedback);
check('不同选项的反馈文本不相同',
  GD.sides.R.nodes[0].options[0].feedback !== GD.sides.R.nodes[0].options[1].feedback);

console.log('\n' + (failures ? '失败 ' + failures + ' 项' : '全部通过'));
process.exit(failures ? 1 : 0);
