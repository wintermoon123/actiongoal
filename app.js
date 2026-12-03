/* 《七日密令》V3 前端流程控制 · 单阵营选择 + 流程图回溯 */
(function () {
  'use strict';

  var D = window.GAME_DATA;
  var E = window.GameEngine;
  var STORE_KEY = 'qimi_dual_endings_v1'; /* 沿用旧键，保留已有解锁记录 */
  var SAVE_KEY = 'qimi_save_v3';

  var state = {
    side: null,
    game: null,
    fullHistory: [],
    result: null,
    archiveFrom: 'title',
    flowReturn: 'screen-story'
  };

  function $(id) { return document.getElementById(id); }

  function show(id) {
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (s) {
      s.classList.remove('screen--active');
    });
    var t = $(id);
    if (t) { t.classList.add('screen--active'); window.scrollTo({ top: 0, behavior: 'auto' }); }
    syncToolbar(id);
    refreshSaveButtons();
  }

  function syncToolbar(screenId) {
    var hidden = ['screen-title', 'screen-intro', 'screen-archive'].indexOf(screenId) !== -1;
    var showBar = state.game && !hidden;
    $('toolbar').hidden = !showBar;
    if (!showBar) return;
    var item = E.flowOf(state.game)[state.game.flowIndex];
    var status;
    if (state.result) status = '终章 · ' + state.result.name;
    else if (item) {
      status = '第' + ['一','二','三','四'][item.act - 1] + '幕 · ' + D.sides[state.side].name + ' · ' + item.actName;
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
  function saveCode(code) {
    try {
      var arr = loadUnlocked();
      if (arr.indexOf(code) === -1) arr.push(code);
      localStorage.setItem(STORE_KEY, JSON.stringify(arr));
    } catch (e) { /* 隐私模式忽略 */ }
  }

  /* ---------- 进度存档 / 读档 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  function stamp(iso) {
    var dt = iso ? new Date(iso) : new Date();
    if (isNaN(dt.getTime())) return '';
    function p(n) { return n < 10 ? '0' + n : String(n); }
    return p(dt.getMonth() + 1) + '/' + p(dt.getDate()) + ' ' + p(dt.getHours()) + ':' + p(dt.getMinutes());
  }

  function readSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (!d || d.version !== 3 || !d.game || !d.side || !D.flows[d.side]) return null;
      return d;
    } catch (e) { return null; }
  }

  function saveLabel(d) {
    if (!d) return '';
    var side = D.sides[d.side] ? D.sides[d.side].name : '';
    var total = D.flows[d.side].length;
    var progress = d.result ? '结局 ' + d.result.key
      : '第 ' + ((d.game.flowIndex || 0) + 1) + ' / ' + total + ' 决策点';
    return side + ' · ' + progress + ' · ' + stamp(d.savedAt);
  }

  function refreshSaveButtons() {
    var d = readSave();
    var has = !!d;
    var label = has ? '读取存档：' + saveLabel(d) : '暂无存档';
    $('btn-load').disabled = !has;
    $('btn-load-title').disabled = !has;
    $('btn-load').title = label;
    $('btn-load-title').title = label;
    $('btn-resume-title').hidden = !state.game;
  }

  function saveProgress() {
    if (!state.game) { toast('尚未开始游戏'); return; }
    var data = {
      version: 3, savedAt: new Date().toISOString(),
      side: state.side, game: state.game,
      fullHistory: state.fullHistory, result: state.result
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      toast('已存档 · ' + saveLabel(data));
      refreshSaveButtons();
    } catch (e) { toast('存档失败：浏览器存储不可用'); }
  }

  function loadProgress() {
    var d = readSave();
    if (!d) { toast('暂无存档'); return; }
    if (state.game && !window.confirm('读取存档将覆盖当前进度，继续？')) return;
    state.side = d.side;
    state.game = d.game;
    state.fullHistory = d.fullHistory || [];
    state.result = d.result || null;
    state.flowReturn = 'screen-story';
    if (state.result) renderEnding();
    else renderCurrent();
    toast('已读档 · ' + saveLabel(d));
    refreshSaveButtons();
  }

  function goHome() {
    show('screen-title');
    toast('已返回主界面，进度可用「继续游戏」恢复');
  }

  function resumeGame() {
    if (!state.game) return;
    if (state.result) renderEnding();
    else renderCurrent();
  }

  /* ---------- 标题与阵营选择 ---------- */
  function initTitle() {
    $('title-disclaimer').textContent = D.meta.disclaimer;
    $('title-hint').textContent = D.meta.hint;
    $('btn-start').addEventListener('click', renderIntro);
    $('btn-resume-title').addEventListener('click', resumeGame);
    $('btn-load-title').addEventListener('click', loadProgress);
    $('btn-archive-title').addEventListener('click', function () { openArchive('title'); });
  }

  function renderIntro() {
    ['R', 'S'].forEach(function (k) {
      var side = D.sides[k];
      var card = $('intro-' + k);
      card.className = 'intro-card is-' + k;
      card.innerHTML = '';
      card.appendChild(el('span', 'side-tag', k === 'R' ? 'PATH 01 · 反抗' : 'PATH 02 · 保卫'));
      card.appendChild(el('h3', null, side.name));
      card.appendChild(el('p', 'intro-tagline', side.tagline));
      side.intro.forEach(function (p) { card.appendChild(el('p', null, p)); });
      card.appendChild(el('span', 'intro-pick', k === 'R' ? '选择反抗线 →' : '选择保卫线 →'));
      card.addEventListener('click', function () { selectSide(k); });
    });
    show('screen-intro');
  }

  function selectSide(k) {
    state.side = k;
    state.game = E.createGame(k);
    state.fullHistory = [];
    state.result = null;
    renderCurrent();
  }

  /* ---------- 节点渲染 ---------- */
  function currentItem() { return E.flowOf(state.game)[state.game.flowIndex]; }

  function renderCurrent() {
    var item = currentItem();
    if (!item) { finish(); return; }
    if (item.finale) renderFinale(item);
    else renderNode(item);
  }

  function renderNode(item) {
    var side = D.sides[state.side];
    var node = E.nodeOf(state.side, item.node);
    var flow = E.flowOf(state.game);
    $('story-act').textContent = '第' + ['一','二','三','四'][item.act - 1] + '幕 · ' + item.actName;
    $('story-count').textContent = (state.game.flowIndex + 1) + ' / ' + flow.length;
    var badge = $('story-line-badge');
    badge.className = 'line-badge is-' + state.side;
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
        E.applyChoice(state.game, item, opt);
        state.fullHistory.push({
          flow: state.game.flowIndex - 1, side: state.side,
          node: item.node, option: opt.key, label: opt.label
        });
        showHint(item, opt);
      }));
    });
    show('screen-story');
  }

  function renderFinale(item) {
    var side = D.sides[state.side];
    var fin = side.finale;
    var flow = E.flowOf(state.game);
    $('story-act').textContent = '第四幕 · 行动日与收网';
    $('story-count').textContent = (state.game.flowIndex + 1) + ' / ' + flow.length;
    var badge = $('story-line-badge');
    badge.className = 'line-badge is-' + state.side;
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
          flow: state.game.flowIndex - 1, side: state.side,
          node: item.node, option: opt.key, label: opt.label, finale: true
        });
        showHint(item, opt);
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

  /* ---------- 幕间提示与选项即时反馈 ---------- */
  function showHint(item, opt) {
    $('hint-eyebrow').textContent = D.sides[state.side].name + ' · 第' + ['一','二','三','四'][item.act - 1] + '幕';
    var box = $('hint-feedback');
    if (opt && opt.feedback) {
      $('hint-feedback-text').textContent = opt.feedback;
      box.hidden = false;
    } else {
      $('hint-feedback-text').textContent = '';
      box.hidden = true;
    }
    $('hint-text').textContent = E.getHint(state.game.line, state.side);
    show('screen-hint');
  }

  /* ---------- 流程图 ---------- */
  function openFlow(from) {
    state.flowReturn = from || 'screen-story';
    renderFlow();
    show('screen-flow');
  }

  function renderFlow() {
    var flow = E.flowOf(state.game);
    $('flow-lead').textContent = '已完成 ' + state.game.flowIndex + ' / ' + flow.length +
      ' 个决策点。点击已走过的节点即可从那里重选。';
    var board = $('flow-board');
    board.innerHTML = '';
    var lastAct = 0, rows = null;

    flow.forEach(function (item, idx) {
      if (item.act !== lastAct) {
        lastAct = item.act;
        var actBox = el('div', 'flow-act');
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
      head.appendChild(el('span', null, item.node.replace('-FINALE', '·临场')));
      card.appendChild(head);
      card.appendChild(el('span', 'flow-node-name', node.title));
      if (isDone) {
        card.appendChild(el('span', 'flow-node-choice', '你的选择：' + historyEntry.label));
        card.appendChild(el('span', 'flow-node-status', '点击回溯重选'));
        card.addEventListener('click', function () { rewind(idx); });
      } else if (isNow) {
        card.appendChild(el('span', 'flow-node-status', '当前节点'));
      } else {
        card.appendChild(el('span', 'flow-node-choice', '尚未到达'));
      }
      rows.appendChild(card);
    });
  }

  function rewind(flowIndex) {
    if (!window.confirm('从该决策点重选？此后所有抉择与这条线的状态都会回退。')) return;
    state.result = null;
    state.game = E.rewindTo(state.fullHistory, flowIndex, state.side);
    state.fullHistory = state.fullHistory.filter(function (h) { return h.flow < flowIndex; });
    renderCurrent();
  }

  /* ---------- 结局 ---------- */
  function finish() {
    state.result = E.settle(state.game);
    saveCode(state.result.key);
    renderEnding();
  }

  function renderEnding() {
    var r = state.result;
    var side = D.sides[state.side];
    $('ending-title').textContent = side.name + ' · 结局 ' + r.key;
    var text = E.buildEndingText(state.side, r.key, state.game.line);
    var panel = $('ending-panel');
    panel.className = 'ending-panel is-' + state.side;
    panel.innerHTML = '';
    panel.appendChild(el('p', 'ending-label', '《' + text.name + '》'));
    panel.appendChild(el('p', 'ending-tone', text.tone));
    text.paragraphs.forEach(function (p) { panel.appendChild(el('p', null, p)); });
    show('screen-ending');
  }

  /* ---------- 通关回顾 ---------- */
  function renderRecap() {
    var r = state.result;
    var side = D.sides[state.side];
    $('recap-summary').textContent = side.name + ' · 结局《' + r.name + '》 · ' + r.key;

    var box = $('recap-line');
    box.className = 'recap-line is-' + state.side;
    box.innerHTML = '';
    box.appendChild(el('h3', 'recap-line-title', side.name + '《' + r.name + '》 · ' + r.key));

    var grid = el('div', 'recap-grid');
    side.dims.forEach(function (d) {
      var cell = el('div', 'recap-cell');
      cell.appendChild(el('span', 'dim-name', side.dimNames[d]));
      cell.appendChild(el('span', 'dim-tier', E.tier(r.scores[d])));
      grid.appendChild(cell);
    });
    box.appendChild(grid);
    var meta = side.flagLabel + ' ' + r.flags + ' 次' +
      (r.flags ? '（' + r.flagLog.join('、') + '）' : '') +
      (state.game.line.pendingResolved ? '；此前隐患已核实。' : '。');
    box.appendChild(el('p', 'recap-meta', meta));
    box.appendChild(el('p', 'recap-meta', '临场处置：' + (r.finaleLabel || '—') +
      '；结算依据：' + r.reason + '。'));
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
    $('archive-count').textContent = '已解锁 ' + unlocked.length + ' / 6 项（反抗 3 + 保卫 3）';
    show('screen-archive');
  }

  /* ---------- 事件绑定 ---------- */
  function initEvents() {
    $('btn-save').addEventListener('click', saveProgress);
    $('btn-load').addEventListener('click', loadProgress);
    $('btn-home').addEventListener('click', goHome);
    $('btn-hint-next').addEventListener('click', renderCurrent);
    $('btn-open-flow').addEventListener('click', function () { openFlow(state.result ? 'screen-ending' : 'screen-story'); });
    $('btn-flow-back').addEventListener('click', function () { show(state.flowReturn); });
    $('btn-ending-recap').addEventListener('click', renderRecap);
    $('btn-ending-flow').addEventListener('click', function () { openFlow('screen-ending'); });
    $('btn-ending-archive').addEventListener('click', function () { openArchive('ending'); });
    $('btn-recap-flow').addEventListener('click', function () { openFlow('screen-recap'); });
    $('btn-recap-again').addEventListener('click', function () { show('screen-intro'); });
    $('btn-recap-archive').addEventListener('click', function () { openArchive('recap'); });
    $('btn-archive-back').addEventListener('click', function () {
      var map = { title: 'screen-title', ending: 'screen-ending', recap: 'screen-recap' };
      show(map[state.archiveFrom] || 'screen-title');
    });
  }

  initTitle();
  initEvents();
  refreshSaveButtons();
})();
