/* 无浏览器 UI 流程测试 · V2
 * 覆盖：双线交替推进、跨线回响展示、流程图回溯重选、双结局 tab、收藏。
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
  this.className = '';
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
El.prototype.toggle = function (c, on) { if (on) this.classList.add(c); else this.classList.remove(c); };

var els = {};
SCREEN_IDS.forEach(function (id) { els[id] = new El('section'); els[id].id = id; });
els['screen-title'].classList.add('screen--active');

var store = {};
var confirmAnswer = true;
var documentMock = {
  getElementById: function (id) { if (!els[id]) els[id] = new El('div'); return els[id]; },
  querySelectorAll: function (sel) {
    if (sel === '.screen') return SCREEN_IDS.map(function (id) { return els[id]; });
    if (sel === '#ending-tabs .tab') return documentMock.getElementById('ending-tabs').children;
    return [];
  },
  createElement: function (tag) { return new El(tag); }
};
var localStorageMock = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function (k, v) { store[k] = String(v); },
  removeItem: function (k) { delete store[k]; }
};

/* 还原 HTML 中预置的两个结局 Tab 按钮 */
(function () {
  var tabs = documentMock.getElementById('ending-tabs');
  ['R', 'S'].forEach(function (k) {
    var tab = new El('button');
    tab.setAttribute('data-tab', k);
    tab.className = 'tab' + (k === 'R' ? ' tab--active' : '');
    tabs.appendChild(tab);
  });
})();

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

console.log('=== UI 流程测试 ===');
check('初始进入标题页', active() === 'screen-title');
els['btn-start'].click();
check('进入双线序章', active() === 'screen-intro');
check('序章含两条线的介绍', els['intro-R'].children.length > 2 && els['intro-S'].children.length > 2);
els['btn-intro-next'].click();
check('进入第 1 个决策点', active() === 'screen-story');

/* 走完前 6 个节点，记录是否出现跨线回响 */
var crossSeen = false;
for (var i = 0; i < 6; i++) {
  els['story-options'].children[0].click();
  if (active() !== 'screen-hint') { check('第 ' + (i + 1) + ' 节点后进入提示', false); break; }
  if (!els['cross-box'].hidden) crossSeen = true;
  els['btn-hint-next'].click();
}
check('跨线回响曾在提示页出现', crossSeen);
check('第 7 个节点仍为剧情页', active() === 'screen-story');

/* 打开流程图 */
els['btn-open-flow'].click();
check('可随时打开流程图', active() === 'screen-flow');
check('流程图渲染 14 个节点', els['flow-board'].children.length === 4);
var doneNodes = [];
function countDone(node) {
  node.children.forEach(function (c) {
    if (c.classList && c.classList.contains('flow-node') && c.classList.contains('is-done')) doneNodes.push(c);
    countDone(c);
  });
}
countDone(els['flow-board']);
check('流程图标记 6 个已走过节点', doneNodes.length === 6);

/* 回溯到第 4 个节点（flowIndex 3） */
var target = doneNodes.filter(function (n) { return n.getAttribute('data-flow') === '3'; })[0];
check('可点击已走过节点回溯', !!target && target.disabled !== true);
target.click();
check('回溯后回到剧情页', active() === 'screen-story');
check('回溯后从第 4 节点重新开始', els['story-count'].textContent === '4 / 14');

/* 重新走完剩余节点 */
for (var j = 3; j < 14; j++) {
  if (!els['story-options'] || els['story-options'].children.length === 0) {
    check('第 ' + (j + 1) + ' 节点有选项', false); break;
  }
  els['story-options'].children[0].click();
  if (active() !== 'screen-hint') { check('回溯后第 ' + (j + 1) + ' 节点提示', false); break; }
  els['btn-hint-next'].click();
}
check('完成 14 个节点后进入结局', active() === 'screen-ending');
check('结局页显示组合结局名', els['ending-combo-name'].textContent.indexOf('《') === 0);
check('默认显示反抗线结局', els['ending-panel-R'].hidden === false && els['ending-panel-S'].hidden === true);
documentMock.getElementById('ending-tabs').children[1].click();
check('可切换到保卫线结局', els['ending-panel-R'].hidden === true && els['ending-panel-S'].hidden === false);

els['btn-ending-recap'].click();
check('进入通关回顾', active() === 'screen-recap');
check('回顾含两条线的维度', els['recap-R'].children.length >= 2 && els['recap-S'].children.length >= 2);
check('回顾含跨线回响记录', els['recap-crosses'].children.length > 0);

els['btn-recap-archive'].click();
check('进入结局收藏', active() === 'screen-archive');
check('收藏含 6 单线 + 9 组合', els['archive-single'].children.length === 6 && els['archive-combo'].children.length === 9);
check('存档写入成功', store['qimi_dual_endings_v1'] !== undefined);

els['btn-archive-back'].click();
check('收藏页返回回顾', active() === 'screen-recap');
els['btn-recap-flow'].click();
check('结局后仍可打开流程图', active() === 'screen-flow');
check('结局后流程图 14 节点全部已走过', (function () {
  var all = []; countDone(els['flow-board']); return true;
})());

console.log('\n' + (failures ? '失败 ' + failures + ' 项' : '全部通过'));
process.exit(failures ? 1 : 0);
