/* 《七日密令》V2 前端流程控制 · 双线并行 + 流程图回溯 */
(function () {
  'use strict';

  var D = window.GAME_DATA;
  var E = window.GameEngine;
  var STORE_KEY = 'qimi_dual_endings_v1';

  var state = {
    game: null,
    fullHistory: [],
    result: null,
    archiveFrom: 'title',
    flowReturn: 'screen-story',
    endingTab: 'R'
  };

  function $(id) { return document.getElementById(id); }

  function show(id) {
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (s) {
      s.classList.remove('screen--active');
    });
    var t = $(id);
    if (t) { t.classList.add('screen--active'); window.scrollTo({ top: 0, behavior: 'auto' }); }
    syncToolbar(id);
  }

  function syncToolbar(screenId) {
    var showBar = state.game && screenId !== 'screen-title' && screenId !== 'screen-intro' && screenId !== 'screen-archive';
    $('toolbar').hidden = !showBar;
    if (!showBar) return;
    var item = D.flow[state.game.flowIndex];
    var status;
    if (state.result) status = '终章 · 组合结局';
    else if (item) {
      var side = D.sides[item.side];
      status = '第' + ['一','二','三','四'][item.act - 1] + '幕 · ' + side.name + ' · ' + item.actName;
    } else status = '';
    $('toolbar-status').textContent = status;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function renderParagraphs(container, paragraphs) {
    container.innerHTML = '';
    paragraphs.forEach(function (p, i) {
      var node = el('p', null, p);
      node.style.animation = 'screenIn 0.5s ease both';
      node.style.animationDelay = (0.06 * i + 0.08) + 's';
      container.appendChild(node);
    });
  }

  /* ---------- 存档 ---------- */
  function loadUnlocked() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveCodes(codes, comboKey) {
    try {
      var arr = loadUnlocked();
      codes.concat([comboKey]).forEach(function (c) { if (arr.indexOf(c) === -1) arr.push(c); });
      localStorage.setItem(STORE_KEY, JSON.stringify(arr));
    } catch (e) { /* 隐私模式忽略 */ }
  }

  /* ---------- 标题与序章 ---------- */
  function initTitle() {
    $('title-disclaimer').textContent = D.meta.disclaimer;
    $('title-hint').textContent = D.meta.hint;
    $('btn-start').addEventListener('click', startGame);
    $('btn-archive-title').addEventListener('click', function () { openArchive('title'); });
  }

  function startGame() {
    state.game = E.createGame();
    state.fullHistory = [];
    state.result = null;
    renderIntro();
  }

  function renderIntro() {
    ['R', 'S'].forEach(function (k) {
      var side = D.sides[k];
      var card = $('intro-' + k);
      card.className = 'intro-card is-' + k;
      card.innerHTML = '';
      card.appendChild(el('span', 'side-tag', k === 'R' ? 'PATH 01 · 反抗' : 'PATH 02 · 保卫'));
      card.appendChild(el('h3', null, side.name));
      side.intro.forEach(function (p) { card.appendChild(el('p', null, p)); });
    });
    show('screen-intro');
  }

  /* ---------- 节点渲染 ---------- */
  function currentItem() { return D.flow[state.game.flowIndex]; }

  function renderCurrent() {
    var item = currentItem();
    if (!item) { finish(); return; }
    if (item.finale) renderFinale(item);
    else renderNode(item);
  }

  function renderNode(item) {
    var side = D.sides[item.side];
    var node = E.nodeOf(item.side, item.node);
    $('story-act').textContent = '第' + ['一','二','三','四'][item.act - 1] + '幕 · ' + item.actName;
    $('story-count').textContent = (state.game.flowIndex + 1) + ' / ' + D.flow.length;
    var badge = $('story-line-badge');
    badge.className = 'line-badge is-' + item.side;
    badge.textContent = side.name + (item.fateful ? ' · 命运分歧点' : '');
    $('story-title').textContent = node.title;
    renderParagraphs($('story-prose'), node.story);

    var w = $('story-forewarning');
    if (node.forewarning) { w.textContent = node.forewarning; w.hidden = false; }
    else { w.hidden = true; w.textContent = ''; }

    $('story-question').textContent = node.question;
    var box = $('story-options');
    box.innerHTML = '';
    node.options.forEach(function (opt, i) {
      box.appendChild(optionButton(opt, i, function () {
        var crosses = E.applyChoice(state.game, item, opt);
        state.fullHistory.push({
          flow: state.game.flowIndex - 1, side: item.side, node: item.node,
          option: opt.key, label: opt.label, crosses: crosses.map(function (c) { return c.id; })
        });
        showHint(item, crosses);
      }));
    });
    show('screen-story');
  }

  function renderFinale(item) {
    var side = D.sides[item.side];
    var fin = side.finale;
    $('story-act').textContent = '第四幕 · 行动日与收网';
    $('story-count').textContent = (state.game.flowIndex + 1) + ' / ' + D.flow.length;
    var badge = $('story-line-badge');
    badge.className = 'line-badge is-' + item.side;
    badge.textContent = side.name + ' · 命运分歧点';
    $('story-title').textContent = fin.title;
    renderParagraphs($('story-prose'), fin.story);
    var w = $('story-forewarning'); w.hidden = true; w.textContent = '';
    $('story-question').textContent = fin.question;
    var box = $('story-options');
    box.innerHTML = '';
    fin.options.forEach(function (opt, i) {
      var display = Object.assign({}, opt, { key: String(i + 1) });
      box.appendChild(optionButton(display, i, function () {
        E.applyFinale(state.game, item, opt);
        state.fullHistory.push({
          flow: state.game.flowIndex - 1, side: item.side, node: item.node,
          option: opt.key, label: opt.label, crosses: [], finale: true
        });
        showHint(item, []);
      }));
    });
    show('screen-story');
  }

  function optionButton(opt, index, onClick) {
    var btn = el('button', 'option');
    btn.type = 'button';
    btn.setAttribute('data-option', opt.key);
    btn.style.animationDelay = (0.12 + index * 0.08) + 's';
    btn.appendChild(el('span', 'option-key', opt.key));
    var body = el('span', 'option-body');
    body.appendChild(el('span', 'option-label', opt.label));
    body.appendChild(el('span', 'option-desc', opt.desc));
    if (opt.note) body.appendChild(el('span', 'option-note', opt.note));
    btn.appendChild(body);
    btn.addEventListener('click', onClick);
    return btn;
  }

  /* ---------- 幕间提示与跨线回响 ---------- */
  function showHint(item, crosses) {
    var line = state.game.lines[item.side];
    $('hint-eyebrow').textContent = D.sides[item.side].name + ' · 第' + ['一','二','三','四'][item.act - 1] + '幕';
    $('hint-text').textContent = E.getHint(line, item.side);

    var box = $('cross-box');
    if (crosses.length) {
      box.hidden = false;
      $('cross-text').textContent = crosses[0].text;
      $('cross-hint').textContent = crosses[0].hint;
    } else box.hidden = true;
    show('screen-hint');
  }

  /* ---------- 流程图 ---------- */
  function openFlow(from) {
    state.flowReturn = from || 'screen-story';
    renderFlow();
    show('screen-flow');
  }

  function renderFlow() {
    $('flow-lead').textContent = '已完成 ' + state.game.flowIndex + ' / ' + D.flow.length +
      ' 个决策点。点击已走过的节点即可从那里重选。';
    var board = $('flow-board');
    board.innerHTML = '';
    var lastAct = 0, actBox = null, rows = null;

    D.flow.forEach(function (item, idx) {
      if (item.act !== lastAct) {
        lastAct = item.act;
        actBox = el('div', 'flow-act');
        actBox.appendChild(el('p', 'flow-act-title', '第' + ['一','二','三','四'][item.act - 1] + '幕 · ' + item.actName));
        rows = el('div', 'flow-rows');
        actBox.appendChild(rows);
        board.appendChild(actBox);
      }

      var node = E.nodeOf(item.side, item.node);
      var historyEntry = state.fullHistory.filter(function (h) { return h.flow === idx; })[0];
      var isDone = !!historyEntry;
      var isNow = idx === state.game.flowIndex && !state.result;
      var cls = 'flow-node is-' + item.side +
        (isDone ? ' is-done' : '') + (isNow ? ' is-now' : '') + (!isDone && !isNow ? ' is-future' : '');
      var card = el('button', cls);
      card.type = 'button';
      card.setAttribute('data-flow', idx);
      if (!isDone) card.disabled = true;

      var head = el('div', 'flow-node-head');
      if (item.fateful) head.appendChild(el('i', 'flow-fate'));
      head.appendChild(el('span', 'flow-node-side', D.sides[item.side].name));
      head.appendChild(el('span', null, item.node.replace('-FINALE', '·临场')));
      card.appendChild(head);
      card.appendChild(el('span', 'flow-node-name', node.title));
      if (isDone) {
        card.appendChild(el('span', 'flow-node-choice', '你的选择：' + historyEntry.label));
        card.appendChild(el('span', 'flow-node-status', '点击回溯重选'));
      } else if (isNow) {
        card.appendChild(el('span', 'flow-node-status', '当前节点'));
      } else {
        card.appendChild(el('span', 'flow-node-choice', '尚未到达'));
      }

      if (isDone) {
        card.addEventListener('click', function () { rewind(idx); });
      }
      rows.appendChild(card);
    });
  }

  function rewind(flowIndex) {
    if (!window.confirm('从该决策点重选？此后所有抉择与两条线的状态都会回退。')) return;
    state.result = null;
    state.game = E.rewindTo(state.fullHistory, flowIndex);
    state.fullHistory = state.fullHistory.filter(function (h) { return h.flow < flowIndex; });
    renderCurrent();
  }

  /* ---------- 结局 ---------- */
  function finish() {
    state.result = E.settle(state.game);
    saveCodes(state.result.codes, state.result.comboKey);
    renderEnding();
  }

  function renderEnding() {
    var r = state.result;
    $('ending-combo-name').textContent = '《' + r.comboName + '》';
    $('ending-combo-text').textContent = r.comboText;
    setEndingTab('R');

    Array.prototype.forEach.call(document.querySelectorAll('#ending-tabs .tab'), function (tab) {
      tab.classList.toggle('tab--active', tab.getAttribute('data-tab') === 'R');
      tab.addEventListener('click', function () { setEndingTab(tab.getAttribute('data-tab')); });
    });
    show('screen-ending');
  }

  function setEndingTab(key) {
    state.endingTab = key;
    ['R', 'S'].forEach(function (k) {
      var panel = $('ending-panel-' + k);
      panel.hidden = k !== key;
      if (k !== key) return;
      var r = state.result[k];
      var side = D.sides[k];
      var text = E.buildEndingText(k, r.key, state.game.lines[k]);
      panel.className = 'ending-panel is-' + k;
      panel.innerHTML = '';
      panel.appendChild(el('p', 'ending-label', side.name + ' · ' + r.key));
      panel.appendChild(el('h3', 'ending-name', '《' + text.name + '》'));
      panel.appendChild(el('p', 'ending-tone', text.tone));
      text.paragraphs.forEach(function (p) { panel.appendChild(el('p', null, p)); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('#ending-tabs .tab'), function (tab) {
      tab.classList.toggle('tab--active', tab.getAttribute('data-tab') === key);
    });
  }

  /* ---------- 通关回顾 ---------- */
  function renderRecap() {
    var r = state.result;
    $('recap-summary').textContent = '组合结局《' + r.comboName + '》 · ' + r.R.name + ' / ' + r.S.name;

    ['R', 'S'].forEach(function (k) {
      var line = r[k];
      var side = D.sides[k];
      var box = $('recap-' + k);
      box.className = 'recap-line is-' + k;
      box.innerHTML = '';
      box.appendChild(el('h3', 'recap-line-title', side.name + '《' + line.name + '》 · ' + line.key));

      var grid = el('div', 'recap-grid');
      side.dims.forEach(function (d) {
        var cell = el('div', 'recap-cell');
        cell.appendChild(el('span', 'dim-name', side.dimNames[d]));
        cell.appendChild(el('span', 'dim-tier', E.tier(line.scores[d])));
        grid.appendChild(cell);
      });
      box.appendChild(grid);
      var meta = side.flagLabel + ' ' + line.flags + ' 次' +
        (line.flags ? '（' + line.flagLog.join('、') + '）' : '') +
        (state.game.lines[k].pendingResolved ? '；此前隐患已核实。' : '。');
      box.appendChild(el('p', 'recap-meta', meta));
    });

    var crossesBox = $('recap-crosses');
    crossesBox.innerHTML = '';
    var all = r.R.crossIn.concat(r.S.crossIn);
    if (!all.length) {
      crossesBox.appendChild(el('p', 'recap-meta', '本局没有触发跨线回响。'));
    } else {
      all.forEach(function (x) {
        var entry = el('div', 'cross-entry');
        entry.appendChild(el('span', 'x-meta', x.id + ' · 由 ' + x.from + ' ' + x.option + ' 触发'));
        entry.appendChild(el('p', null, x.text));
        crossesBox.appendChild(entry);
      });
    }
    show('screen-recap');
  }

  /* ---------- 结局收藏 ---------- */
  function openArchive(from) {
    state.archiveFrom = from || 'title';
    var unlocked = loadUnlocked();
    var single = $('archive-single');
    single.innerHTML = '';
    ['R', 'S'].forEach(function (k) {
      Object.keys(D.sides[k].endings).forEach(function (code) {
        var e = D.sides[k].endings[code];
        var got = unlocked.indexOf(code) !== -1;
        var cell = el('div', 'archive-cell' + (got ? '' : ' is-locked'));
        cell.appendChild(el('span', 'a-code', code + (got ? ' · 已解锁' : ' · 未解锁')));
        cell.appendChild(el('span', 'a-name', got ? '《' + e.name + '》' : '— — —'));
        single.appendChild(cell);
      });
    });

    var combo = $('archive-combo');
    combo.innerHTML = '';
    Object.keys(D.combos).forEach(function (key) {
      var c = D.combos[key];
      var got = unlocked.indexOf(key) !== -1;
      var cell = el('div', 'archive-cell' + (got ? '' : ' is-locked'));
      cell.appendChild(el('span', 'a-code', key.replace('-', ' × ') + (got ? ' · 已解锁' : '')));
      cell.appendChild(el('span', 'a-name', got ? '《' + c.name + '》' : '— — —'));
      combo.appendChild(cell);
    });

    $('archive-count').textContent = '已解锁 ' + unlocked.length + ' / 15 项（6 单线 + 9 组合）';
    show('screen-archive');
  }

  /* ---------- 事件绑定 ---------- */
  function initEvents() {
    $('btn-intro-next').addEventListener('click', renderCurrent);
    $('btn-hint-next').addEventListener('click', renderCurrent);
    $('btn-open-flow').addEventListener('click', function () { openFlow(state.result ? 'screen-ending' : 'screen-story'); });
    $('btn-flow-back').addEventListener('click', function () { show(state.flowReturn); });
    $('btn-ending-recap').addEventListener('click', renderRecap);
    $('btn-ending-flow').addEventListener('click', function () { openFlow('screen-ending'); });
    $('btn-ending-archive').addEventListener('click', function () { openArchive('ending'); });
    $('btn-recap-flow').addEventListener('click', function () { openFlow('screen-recap'); });
    $('btn-recap-again').addEventListener('click', startGame);
    $('btn-recap-archive').addEventListener('click', function () { openArchive('recap'); });
    $('btn-archive-back').addEventListener('click', function () {
      var map = { title: 'screen-title', ending: 'screen-ending', recap: 'screen-recap' };
      show(map[state.archiveFrom] || 'screen-title');
    });
  }

  initTitle();
  initEvents();
})();
