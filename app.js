/* ==========================================================================
   아이플랜 — 화면 로직 (app.js)
   계산은 engine.js. 이 파일은 입력·표시·복사·URL 상태만 담당한다.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.KidsBenefit;
  if (!E) return;

  var YEAR_MIN = 2025;
  var YEAR_MAX = 2027;

  var state = {
    birthYear: 2026,
    birthMonth: 12,
    parity: 'first',
    care: 'home',
    switchOn: false,
    switchMonth: 12,
    switchCare: 'daycare',
    localGrantMan: 0
  };

  var $ = function (id) { return document.getElementById(id); };
  var fmt = E.fmt;

  /* ── URL ─────────────────────────────────────────────── */
  function readUrl() {
    var q = new URLSearchParams(location.search);
    var y = parseInt(q.get('y'), 10);
    var m = parseInt(q.get('m'), 10);
    if (y >= YEAR_MIN && y <= YEAR_MAX) state.birthYear = y;
    if (m >= 1 && m <= 12) state.birthMonth = m;
    if (q.get('parity') === 'second') state.parity = 'second';
    var care = q.get('care');
    if (E.RULES.careTypes.indexOf(care) >= 0) state.care = care;
    var sw = parseInt(q.get('sw'), 10);
    if (sw >= 1 && sw <= 107) { state.switchOn = true; state.switchMonth = sw; }
    var sc = q.get('sc');
    if (E.RULES.careTypes.indexOf(sc) >= 0) state.switchCare = sc;
    var lg = parseInt(q.get('local'), 10);
    if (lg > 0 && lg <= 100000) state.localGrantMan = lg;
  }

  function writeUrl() {
    var p = new URLSearchParams();
    p.set('y', state.birthYear);
    p.set('m', state.birthMonth);
    if (state.parity !== 'first') p.set('parity', state.parity);
    if (state.care !== 'home') p.set('care', state.care);
    if (state.switchOn) { p.set('sw', state.switchMonth); p.set('sc', state.switchCare); }
    if (state.localGrantMan > 0) p.set('local', state.localGrantMan);
    var url = location.pathname + '?' + p.toString();
    try { history.replaceState(null, '', url); } catch (err) { /* file:// 등 */ }
  }

  /* ── DOM 준비 ────────────────────────────────────────── */
  function fillSelects() {
    var ys = $('birth-year');
    var ms = $('birth-month');
    for (var y = YEAR_MAX; y >= YEAR_MIN; y--) {
      var o = document.createElement('option');
      o.value = String(y);
      o.textContent = y + '년';
      ys.appendChild(o);
    }
    for (var m = 1; m <= 12; m++) {
      var om = document.createElement('option');
      om.value = String(m);
      om.textContent = m + '월';
      ms.appendChild(om);
    }
    ys.value = String(state.birthYear);
    ms.value = String(state.birthMonth);
  }

  function normalizeSwitch() {
    if (state.switchMonth < 1) state.switchMonth = 1;
    if (state.switchMonth > 107) state.switchMonth = 107;
    if ((state.switchCare === 'kg-public' || state.switchCare === 'kg-private') && state.switchMonth < 36) {
      state.switchMonth = 36;
    }
  }

  function syncControls() {
    $('birth-year').value = String(state.birthYear);
    $('birth-month').value = String(state.birthMonth);
    $('switch-enable').checked = state.switchOn;
    $('switch-panel').hidden = !state.switchOn;
    $('switch-month').value = String(state.switchMonth);
    $('switch-care').value = state.switchCare;
    $('local-grant').value = state.localGrantMan > 0 ? String(state.localGrantMan) : '0';

    var parityBtns = $('parity-group').querySelectorAll('[data-parity]');
    for (var i = 0; i < parityBtns.length; i++) {
      parityBtns[i].setAttribute('aria-pressed', String(parityBtns[i].dataset.parity === state.parity));
    }
    var careBtns = $('care-group').querySelectorAll('[data-care]');
    for (var j = 0; j < careBtns.length; j++) {
      careBtns[j].setAttribute('aria-pressed', String(careBtns[j].dataset.care === state.care));
    }
  }

  /* ── 렌더 ────────────────────────────────────────────── */
  var CARE_LABEL = E.CARE_LABEL;

  function planFromState() {
    return E.calcPlan({
      birthYear: state.birthYear,
      birthMonth: state.birthMonth,
      parity: state.parity,
      care: state.care,
      switchMonth: state.switchOn ? state.switchMonth : null,
      switchCare: state.switchCare,
      localGrant: state.localGrantMan * 10000
    });
  }

  function money(n) { return fmt(n) + '원'; }
  function zeroDash(n) { return n === 0 ? '–' : fmt(n); }

  function rangeText(rows, key) {
    var vals = [];
    rows.forEach(function (r) { if (vals.indexOf(r[key]) < 0) vals.push(r[key]); });
    vals.sort(function (a, b) { return a - b; });
    if (vals.length === 1) return vals[0] === 0 ? '–' : money(vals[0]);
    return fmt(vals[0]) + '~' + fmt(vals[vals.length - 1]) + '원';
  }

  var lastPlan = null;

  function render() {
    var plan = planFromState();
    lastPlan = plan;
    var t = plan.totals;
    var i = plan.input;

    var careText = i.switchMonth !== null
      ? (CARE_LABEL[i.care] + ' → ' + i.switchMonth + '개월부터 ' + CARE_LABEL[i.switchCare])
      : CARE_LABEL[i.care];
    $('result-sub').textContent = i.birthYear + '년 ' + i.birthMonth + '월생 · ' +
      (i.parity === 'second' ? '둘째 이상' : '첫째') + ' · ' + careText;

    var flag = $('past-flag');
    if (i.birthYear === 2025) {
      flag.hidden = false;
      flag.innerHTML = '<span><b>2025년 출생아</b>는 2026년 기준 금액을 그대로 적용한 추정치입니다. 2025년 실제 부모급여·보육료 단가와는 차이가 있을 수 있습니다.</span>';
    } else if (i.birthYear === 2027) {
      flag.hidden = false;
      flag.innerHTML = '<span><b>2027년 출생아</b>는 아직 확정되지 않은 단가를 2026년 기준으로 계산했습니다. 2027년 보육료 인상이 예고되어 실제 금액은 더 커질 수 있습니다.</span>';
    } else {
      flag.hidden = true;
    }

    $('kpi-cash').textContent = money(t.cash);
    $('kpi-voucher').textContent = money(t.voucher);
    $('kpi-one').textContent = money(t.firstMeet);
    $('kpi-total').textContent = money(t.grand);
    $('kpi-total-sub').textContent = t.localGrant > 0
      ? '지자체 지원금 ' + fmt(t.localGrant) + '원 포함'
      : '아동수당 확대분 제외';
    $('kpi-life').textContent = money(plan.lifetime.all);
    $('kpi-life-sub').textContent = '아동수당 ' + fmt(plan.lifetime.childAllowance) + '원 포함 (만 ' + plan.extended.lastAge + '세까지)';

    renderChart(plan);
    renderBands(plan);
    renderExtend(plan);
    renderMonths(plan);

    $('updated-note').textContent = '2026년 12월 13일 기준 · ' + E.RULES.version +
      ' · 전국 공통 금액만 계산하며, 지자체·기관별 추가분은 포함하지 않습니다.';
  }

  function renderChart(plan) {
    var chart = $('chart');
    chart.innerHTML = '';
    var max = 0;
    plan.bands.forEach(function (b) {
      var v = b.cash + b.voucher + b.firstMeet;
      if (v > max) max = v;
    });
    if (max <= 0) max = 1;

    plan.bands.forEach(function (b) {
      var total = b.cash + b.voucher + b.firstMeet;
      var row = document.createElement('div');
      row.className = 'chart-row';

      var age = document.createElement('span');
      age.className = 'c-age';
      age.textContent = b.band;

      var bar = document.createElement('span');
      bar.className = 'c-bar';
      var cashPct = (b.cash / max) * 100;
      var vouchPct = (b.voucher / max) * 100;
      var onePct = (b.firstMeet / max) * 100;
      bar.innerHTML =
        '<i class="seg-cash" style="width:' + cashPct.toFixed(2) + '%"></i>' +
        '<i class="seg-voucher" style="width:' + vouchPct.toFixed(2) + '%"></i>' +
        '<i class="seg-one" style="width:' + onePct.toFixed(2) + '%"></i>';

      var val = document.createElement('span');
      val.className = 'c-val num';
      val.textContent = total > 0 ? fmt(total) + '원' : '–';

      row.appendChild(age);
      row.appendChild(bar);
      row.appendChild(val);
      chart.appendChild(row);
    });
  }

  function renderBands(plan) {
    var body = $('band-body');
    body.innerHTML = '';
    var cumulative = 0;
    plan.bands.forEach(function (b) {
      var rows = plan.rows.filter(function (r) { return r.band === b.band; });
      var cashMonth = rangeText(rows, 'cash');
      var vouchMonth = rangeText(rows, 'voucher');
      var bandTotal = b.cash + b.voucher + b.firstMeet + b.local;
      cumulative += bandTotal;

      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' + b.band + '</td>' +
        '<td class="num' + (b.cash === 0 ? ' zero' : '') + '">' + cashMonth + '</td>' +
        '<td class="num' + (b.voucher === 0 ? ' zero' : '') + '">' + vouchMonth + '</td>' +
        '<td class="num">' + (bandTotal ? fmt(bandTotal) + '원' : '–') + '</td>' +
        '<td class="num dim">' + fmt(cumulative) + '원</td>';
      body.appendChild(tr);
    });
    var trSum = document.createElement('tr');
    trSum.className = 'sum-row';
    trSum.innerHTML =
      '<td>합계</td>' +
      '<td class="num">' + fmt(plan.totals.cash) + '원</td>' +
      '<td class="num">' + fmt(plan.totals.voucher) + '원</td>' +
      '<td class="num">' + fmt(plan.totals.grand) + '원</td>' +
      '<td class="num">' + fmt(plan.totals.grand) + '원</td>';
    body.appendChild(trSum);
  }

  function renderExtend(plan) {
    var el = $('extend-card');
    var ex = plan.extended;
    if (ex.months <= 0) {
      el.hidden = false;
      el.innerHTML = '<h3>아동수당은 여기서 끝나지 않습니다</h3><p>2026년 개정으로 지급 연령이 매년 한 살씩 올라, 이 아이는 만 ' +
        ex.lastAge + '세 생일 전달까지 계속 받습니다. 자세한 구간은 아래 월별 타임라인 기준으로 복지로에서 확인하세요.</p>';
      return;
    }
    el.hidden = false;
    el.innerHTML =
      '<h3>만 8세 이후에도 아동수당이 계속 들어옵니다</h3>' +
      '<p>2026년 3월 「아동수당법」 개정으로 지급 연령이 2030년 만 13세 미만까지 매년 한 살씩 올라갑니다. ' +
      '이 아이는 <b>' + ex.fromMonth + '~' + ex.lastMonth + '개월</b>(' +
      ex.fromYM.year + '년 ' + ex.fromYM.month + '월 ~ ' + (ex.lastYM ? ex.lastYM.year + '년 ' + ex.lastYM.month + '월' : '') +
      ') <b>' + ex.months + '개월</b> 동안 아동수당 <span class="ext-num">' + fmt(ex.amount) + '원</span>을 더 받습니다.</p>';
  }

  function renderMonths(plan) {
    var wrap = $('monthly-details');
    var openBands = {};
    var existing = wrap.querySelectorAll('details[open]');
    for (var k = 0; k < existing.length; k++) openBands[existing[k].dataset.band] = true;
    var firstRender = wrap.children.length === 0;

    wrap.innerHTML = '';
    var supportEnd = plan.supportEnd;

    plan.bands.forEach(function (b) {
      var rows = plan.rows.filter(function (r) { return r.band === b.band; });
      var det = document.createElement('details');
      det.className = 'age-group';
      det.dataset.band = b.band;
      if (firstRender ? (b.band === '0세' || b.band === '1세') : openBands[b.band]) det.open = true;

      var sum = b.cash + b.voucher + b.firstMeet + b.local;
      var summary = document.createElement('summary');
      summary.innerHTML =
        '<span>' + b.band + ' <span class="chev">›</span></span>' +
        '<span class="sum-right">' + (sum ? fmt(sum) + '원' : '–') + '</span>';
      det.appendChild(summary);

      var scroller = document.createElement('div');
      scroller.className = 'table-scroll';
      var table = document.createElement('table');
      table.className = 'month-table';
      table.innerHTML =
        '<thead><tr><th>월령</th><th>시기</th><th>형태</th><th>현금</th><th>바우처</th><th>메모</th></tr></thead>';
      var tb = document.createElement('tbody');

      rows.forEach(function (r) {
        var note = '';
        if (r.m === 0) note = '출생';
        else if (r.m === 12) note = '부모급여 1세 구간';
        else if (r.m === 24) note = '양육수당 시작';
        else if (r.m === supportEnd + 1) note = '취학 전 지원 종료';
        else if (plan.input.switchMonth !== null && r.m === plan.input.switchMonth) note = '보육 형태 전환';
        else if (r.m === 36 && (r.care === 'kg-public' || r.care === 'kg-private')) note = '유아학비 시작';
        else if (r.careRequested !== r.care) note = '가정양육으로 계산';

        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td class="num">' + r.m + '</td>' +
          '<td class="dim">' + r.year + '.' + (r.month < 10 ? '0' + r.month : r.month) + '</td>' +
          '<td class="dim">' + CARE_LABEL[r.care] + '</td>' +
          '<td class="num' + (r.cash === 0 ? ' zero' : '') + '">' + zeroDash(r.cash) + '</td>' +
          '<td class="num' + (r.voucher === 0 ? ' zero' : '') + '">' + zeroDash(r.voucher) + '</td>' +
          '<td class="dim">' + note + '</td>';
        tb.appendChild(tr);
      });

      table.appendChild(tb);
      scroller.appendChild(table);
      det.appendChild(scroller);
      wrap.appendChild(det);
    });
  }

  /* ── 복사 ────────────────────────────────────────────── */
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text, okMsg) {
    var done = function () {
      toast(okMsg);
      track('copy', { type: okMsg });
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (err) { toast('복사에 실패했습니다. 직접 선택해 주세요.'); }
    document.body.removeChild(ta);
  }

  function track(name, params) {
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  }

  /* ── 이벤트 ──────────────────────────────────────────── */
  function onChange() {
    state.birthYear = parseInt($('birth-year').value, 10) || 2026;
    state.birthMonth = parseInt($('birth-month').value, 10) || 1;
    state.switchOn = $('switch-enable').checked;
    var sm = parseInt($('switch-month').value, 10);
    if (sm >= 1 && sm <= 107) state.switchMonth = sm;
    state.switchCare = $('switch-care').value;
    normalizeSwitch();
    var lg = parseInt($('local-grant').value, 10);
    state.localGrantMan = (lg > 0 && lg <= 100000) ? lg : 0;

    syncControls();
    writeUrl();
    render();
    track('calc_run', {
      birth_year: state.birthYear,
      parity: state.parity,
      care: state.care,
      switch: state.switchOn ? 1 : 0
    });
  }

  function bind() {
    $('birth-year').addEventListener('change', onChange);
    $('birth-month').addEventListener('change', onChange);
    $('switch-enable').addEventListener('change', onChange);
    $('switch-month').addEventListener('change', onChange);
    $('switch-care').addEventListener('change', onChange);
    $('local-grant').addEventListener('change', onChange);

    $('parity-group').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-parity]');
      if (!btn) return;
      state.parity = btn.dataset.parity;
      syncControls();
      writeUrl();
      render();
      track('calc_run', { parity: state.parity, care: state.care });
    });

    $('care-group').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-care]');
      if (!btn) return;
      state.care = btn.dataset.care;
      syncControls();
      writeUrl();
      render();
      track('calc_run', { parity: state.parity, care: state.care });
    });

    $('switch-panel').addEventListener('click', function (ev) {
      var chip = ev.target.closest('[data-set-month]');
      if (!chip) return;
      state.switchMonth = parseInt(chip.dataset.setMonth, 10);
      $('switch-month').value = String(state.switchMonth);
      writeUrl();
      render();
    });

    $('reset-btn').addEventListener('click', function (ev) {
      ev.preventDefault();
      state.parity = 'first';
      state.care = 'home';
      state.switchOn = false;
      state.switchMonth = 12;
      state.switchCare = 'daycare';
      state.localGrantMan = 0;
      syncControls();
      writeUrl();
      render();
      toast('처음 상태로 되돌렸습니다.');
    });

    $('copy-summary').addEventListener('click', function () {
      if (!lastPlan) return;
      var txt = E.summaryText(lastPlan, { url: location.href });
      copyText(txt, '결과 요약을 복사했습니다.');
    });

    $('copy-link').addEventListener('click', function () {
      copyText(location.href, '이 조건의 링크를 복사했습니다.');
    });

    $('theme-toggle').addEventListener('click', function () {
      var order = ['auto', 'light', 'dark'];
      var cur = document.documentElement.getAttribute('data-theme') || 'auto';
      var next = order[(order.indexOf(cur) + 1) % order.length];
      if (next === 'auto') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('kidsplan-theme', next); } catch (e) {}
      toast(next === 'auto' ? '시스템 설정을 따릅니다.' : (next === 'light' ? '밝은 화면' : '어두운 화면'));
    });

    document.addEventListener('click', function (ev) {
      var a = ev.target.closest('a[href^="http"]');
      if (!a) return;
      if (a.hostname !== location.hostname) {
        track('outbound_click', { link_url: a.href, link_text: (a.textContent || '').trim().slice(0, 60) });
      }
    });
  }

  /* ── 부트 ────────────────────────────────────────────── */
  function boot() {
    var saved = null;
    try { saved = localStorage.getItem('kidsplan-theme'); } catch (e) {}
    if (saved && saved !== 'auto') document.documentElement.setAttribute('data-theme', saved);

    readUrl();
    normalizeSwitch();
    fillSelects();
    syncControls();
    writeUrl();
    render();
    bind();

    // 기본값: 지금 달(범위 안에서)
    var now = new Date();
    if (!location.search) {
      var y = now.getFullYear();
      if (y >= YEAR_MIN && y <= YEAR_MAX) {
        state.birthYear = y;
        state.birthMonth = now.getMonth() + 1;
        syncControls();
        writeUrl();
        render();
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
