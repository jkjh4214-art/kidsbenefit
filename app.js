/* ==========================================================================
   아이플랜 — 화면 로직 (app.js)
   계산은 engine.js. 이 파일은 입력·표시·복사·URL 상태만 담당한다.
   두 가지 계산 기준: scheme '2026'(현행) / '2027'(2027년 개편안 미리보기)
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
    localGrantMan: 0,
    scheme: '2026',
    region: 'basic'
  };

  var $ = function (id) { return document.getElementById(id); };
  var fmt = E.fmt;

  var PARITY_LABEL = { first: '첫째', second: '둘째', third: '셋째 이상' };

  /* ── URL ─────────────────────────────────────────────── */
  function readUrl() {
    var q = new URLSearchParams(location.search);
    var y = parseInt(q.get('y'), 10);
    var m = parseInt(q.get('m'), 10);
    if (y >= YEAR_MIN && y <= YEAR_MAX) state.birthYear = y;
    if (m >= 1 && m <= 12) state.birthMonth = m;
    var parity = q.get('parity');
    if (parity === 'second' || parity === 'third' || parity === 'first') state.parity = parity;
    var care = q.get('care');
    if (E.RULES.careTypes.indexOf(care) >= 0) state.care = care;
    var sw = parseInt(q.get('sw'), 10);
    if (sw >= 1 && sw <= 107) { state.switchOn = true; state.switchMonth = sw; }
    var sc = q.get('sc');
    if (E.RULES.careTypes.indexOf(sc) >= 0) state.switchCare = sc;
    var lg = parseInt(q.get('local'), 10);
    if (lg > 0 && lg <= 100000) state.localGrantMan = lg;
    if (q.get('v') === '2027') state.scheme = '2027';
    if (q.get('r') === 'pref') state.region = 'preferred';
  }

  function writeUrl() {
    var p = new URLSearchParams();
    p.set('y', state.birthYear);
    p.set('m', state.birthMonth);
    if (state.parity !== 'first') p.set('parity', state.parity);
    if (state.care !== 'home') p.set('care', state.care);
    if (state.switchOn) { p.set('sw', state.switchMonth); p.set('sc', state.switchCare); }
    if (state.localGrantMan > 0) p.set('local', state.localGrantMan);
    if (state.scheme === '2027') p.set('v', '2027');
    if (state.scheme === '2027' && state.region === 'preferred') p.set('r', 'pref');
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

  function setPressed(groupId, attr, value) {
    var el = $(groupId);
    if (!el) return;
    var btns = el.querySelectorAll('[data-' + attr + ']');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', String(btns[i].dataset[attr] === value));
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

    setPressed('parity-group', 'parity', state.parity);
    setPressed('care-group', 'care', state.care);
    setPressed('scheme-group', 'scheme', state.scheme);
    setPressed('region-group', 'region', state.region);

    // 화면에 실제로 개편안 금액이 나오는 경우에만 배지·지역 선택·캡션을 바꾼다
    var reform = state.scheme === '2027' && E.isReformEligible(state.birthYear, state.birthMonth);
    $('scheme-badge').hidden = !reform;
    $('region-field').hidden = !reform;
    $('region-note').hidden = !reform;

    // 출생 순위·보육 형태 캡션은 기준에 따라 달라진다
    var paritySub = {
      first: reform ? '아이맞이 1,000만원' : '첫만남 200만원',
      second: reform ? '아이맞이 1,200만원' : '첫만남 300만원',
      third: reform ? '아이맞이 1,500만원' : '첫만남 300만원'
    };
    ['first', 'second', 'third'].forEach(function (k) {
      var el = document.querySelector('[data-parity-sub="' + k + '"]');
      if (el) el.textContent = paritySub[k];
    });
    var careSub = {
      home: reform ? '아동기본수당·가정보육 가산금' : '부모급여·양육수당',
      daycare: reform ? '보육료 바우처' : '보육료 바우처',
      'kg-private': '유아학비 28만',
      'kg-public': '유아학비 10만'
    };
    Object.keys(careSub).forEach(function (k) {
      var el = document.querySelector('[data-care-sub="' + k + '"]');
      if (el) el.textContent = careSub[k];
    });
  }

  /* ── 렌더 ────────────────────────────────────────────── */
  var CARE_LABEL = E.CARE_LABEL;

  function planFromState(scheme) {
    return E.calcPlan({
      birthYear: state.birthYear,
      birthMonth: state.birthMonth,
      parity: state.parity,
      care: state.care,
      switchMonth: state.switchOn ? state.switchMonth : null,
      switchCare: state.switchCare,
      localGrant: state.localGrantMan * 10000,
      scheme: scheme,
      region: state.region
    });
  }

  function money(n) { return fmt(n) + '원'; }
  // 비교 카드용 만원 단위 표기 (10만원 미만은 소수 첫째 자리까지)
  function manWon(n) {
    var v = Math.round((n / 10000) * 10) / 10;
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만';
  }
  function zeroDash(n) { return n === 0 ? '–' : fmt(n); }
  function bandTotal(b) {
    return b.cash + b.voucher + b.firstMeet + (+b.childVoucher || 0) + (+b.meetGrant || 0) + (+b.local || 0);
  }
  function monthlyIn(plan, m) {
    var r = plan.rows[m];
    if (!r) return 0;
    return r.cash + (+r.childVoucher || 0);
  }

  function rangeText(rows, key) {
    var vals = [];
    rows.forEach(function (r) { if (vals.indexOf(r[key]) < 0) vals.push(r[key]); });
    vals.sort(function (a, b) { return a - b; });
    if (vals.length === 1) return vals[0] === 0 ? '–' : money(vals[0]);
    return fmt(vals[0]) + '~' + fmt(vals[vals.length - 1]) + '원';
  }

  var lastPlan = null;
  var lastCurrentPlan = null;

  function render() {
    var currentPlan = planFromState('2026');
    var reformPlan = planFromState('2027');
    var reformOn = state.scheme === '2027';
    var reformShown = reformOn && reformPlan.eligible;
    var plan = reformShown ? reformPlan : currentPlan;

    lastPlan = plan;
    lastCurrentPlan = currentPlan;

    var t = plan.totals;
    var i = plan.input;

    var careText = i.switchMonth !== null
      ? (CARE_LABEL[i.care] + ' → ' + i.switchMonth + '개월부터 ' + CARE_LABEL[i.switchCare])
      : CARE_LABEL[i.care];
    $('result-sub').textContent = i.birthYear + '년 ' + i.birthMonth + '월생 · ' +
      PARITY_LABEL[i.parity] + ' · ' + careText +
      (reformShown ? ' · ' + E.REGION_LABEL[i.region] : '');

    /* ── 안내 배지·플래그 ── */
    var flag = $('reform-flag');
    if (reformShown) {
      flag.hidden = false;
      flag.className = 'flag flag-reform';
      flag.innerHTML = '<span><b>2027년 개편안 미리보기 (공포·시행령 확인 중)</b> — 2026-12-02 국회 예산 의결·12-07 보건복지위 통과 기준입니다. ' +
        '법사위·본회의·공포와 시행령(기본·우대지역 구분, 지급 세부)이 남아 있어 금액이 바뀔 수 있습니다.</span>';
    } else if (reformOn && !reformPlan.eligible) {
      flag.hidden = false;
      flag.className = 'flag flag-warn';
      flag.innerHTML = '<span><b>2027년 개편안은 2027년 1월 1일 이후 출생아부터</b> 적용됩니다. 지금 조건(' +
        i.birthYear + '년 ' + i.birthMonth + '월생)은 개편 대상이 아니어서 현행 2026년 기준으로 계산했습니다. ' +
        '<button type="button" class="link-btn" data-jump="2027-01">2027년 1월생으로 보기</button></span>';
    } else if (state.birthYear === 2025) {
      flag.hidden = false;
      flag.className = 'flag flag-warn';
      flag.innerHTML = '<span><b>2025년 출생아</b>는 2026년 기준 금액을 그대로 적용한 추정치입니다. 2025년 실제 부모급여·보육료 단가와는 차이가 있을 수 있습니다.</span>';
    } else if (state.birthYear === 2027) {
      flag.hidden = false;
      flag.className = 'flag flag-warn';
      flag.innerHTML = '<span><b>2027년 출생아</b>를 현행 2026년 기준으로 계산했습니다. 2027년 1월 1일 이후 출생아는 「2027년 개편안」 적용 대상입니다. ' +
        '<button type="button" class="link-btn" data-jump="reform">개편안 미리보기로 보기</button></span>';
    } else {
      flag.hidden = true;
      flag.innerHTML = '';
    }

    /* ── KPI ── */
    $('label-cash').innerHTML = '<span class="dot cash"></span>통장에 들어오는 현금';
    $('kpi-cash').textContent = money(t.cash);
    $('kpi-cash-sub').textContent = reformShown
      ? '아동기본수당 현금분·가정보육 가산금·양육수당'
      : '부모급여·양육수당·아동수당';

    var giftCard = $('kpi-gift-card');
    giftCard.hidden = !reformShown;
    if (reformShown) {
      $('kpi-gift').textContent = money(t.childVoucher);
      $('kpi-gift-sub').textContent = '아동기본수당의 절반(월 ' + fmt(plan.monthly.kidsBasicVoucher) + '원)';
    }

    $('kpi-voucher').textContent = money(t.voucher);
    $('kpi-voucher-sub').textContent = reformShown ? '보육료·유아학비 (2026 단가)' : '보육료·유아학비';

    $('kpi-one').textContent = money(reformShown ? t.meetGrant : t.firstMeet);
    $('label-one').innerHTML = '<span class="dot one"></span>' + (reformShown ? '아이맞이지원금' : '첫만남이용권');
    $('kpi-one-sub').textContent = reformShown ? '분기 4회 · 출생 후 1년' : '국민행복카드 포인트';

    $('kpi-total').textContent = money(t.grand);
    $('kpi-total-sub').textContent = t.localGrant > 0
      ? '지자체 지원금 ' + fmt(t.localGrant) + '원 포함'
      : (reformShown ? '0~8세 · 만 13세분 제외' : '아동수당 확대분 제외');

    $('life-label').textContent = reformShown
      ? '지금부터 만 13세까지 아동기본수당까지 더하면'
      : '지금부터 만 13세까지 아동수당까지 더하면';
    $('kpi-life').textContent = money(plan.lifetime.all);
    $('kpi-life-sub').textContent = reformShown
      ? '아동기본수당 ' + fmt(plan.lifetime.kidsBasic) + '원 포함 (156개월)'
      : '아동수당 ' + fmt(plan.lifetime.childAllowance) + '원 포함 (만 ' + plan.extended.lastAge + '세까지)';

    /* ── 비교 카드 ── */
    renderCompare(currentPlan, reformPlan, reformShown);

    /* ── 안내 문구 ── */
    var notesEl = $('plan-notes');
    var notes = plan.notes || [];
    if (notes.length) {
      notesEl.hidden = false;
      notesEl.innerHTML = '<ul class="note-list">' + notes.map(function (n) {
        return '<li>' + n + '</li>';
      }).join('') + '</ul>';
    } else {
      notesEl.hidden = true;
      notesEl.innerHTML = '';
    }

    renderChart(plan, reformShown);
    renderBands(plan, reformShown);
    renderExtend(plan, reformShown);
    renderMonths(plan, reformShown);

    $('updated-note').textContent = reformShown
      ? '2026년 12월 15일 확인 · 개편안 ' + E.RULES_2027.version +
        ' · 보건복지부 2026-12-03 보도자료(예산 확정) 기준, 전국 공통 금액만 계산합니다.'
      : '2026년 12월 13일 기준 · ' + E.RULES.version +
        ' · 전국 공통 금액만 계산하며, 지자체·기관별 추가분은 포함하지 않습니다.';
  }

  function diffChip(diff) {
    if (diff === 0) return '<span class="cmp-diff same">변동 없음</span>';
    var cls = diff > 0 ? 'up' : 'down';
    return '<span class="cmp-diff ' + cls + '">' + (diff > 0 ? '+' : '−') + manWon(Math.abs(diff)) + '</span>';
  }

  function renderCompare(currentPlan, reformPlan, reformShown) {
    var card = $('compare-card');
    if (!reformShown) { card.hidden = true; return; }

    var rows = [
      { label: '0세 월 수령', a: monthlyIn(currentPlan, 0), b: monthlyIn(reformPlan, 0), unit: '월' },
      { label: '1세 월 수령', a: monthlyIn(currentPlan, 12), b: monthlyIn(reformPlan, 12), unit: '월' },
      { label: '2세 월 수령', a: monthlyIn(currentPlan, 24), b: monthlyIn(reformPlan, 24), unit: '월' },
      { label: '3세 월 수령', a: monthlyIn(currentPlan, 36), b: monthlyIn(reformPlan, 36), unit: '월' },
      { label: '0~8세 합계', a: currentPlan.totals.grand, b: reformPlan.totals.grand, unit: '총' },
      { label: '만 13세까지', a: currentPlan.lifetime.all, b: reformPlan.lifetime.all, unit: '총' }
    ];

    var html = '<div class="cmp-head"><span>항목</span><span>현행 2026</span><span>2027 개편안</span><span>차액</span></div>';
    rows.forEach(function (r) {
      html += '<div class="cmp-row">' +
        '<span class="cmp-label">' + r.label + '</span>' +
        '<span class="cmp-val num">' + manWon(r.a) + '</span>' +
        '<span class="cmp-val num strong">' + manWon(r.b) + '</span>' +
        diffChip(r.b - r.a) +
        '</div>';
    });

    var bonus = (reformPlan.reformSum - currentPlan.reformSum);
    html += '<div class="cmp-sum">' +
      '<span>부모급여·아동수당·첫만남 ↔ 아동기본수당·아이맞이·가정보육 가산금</span>' +
      '<span class="num">' + manWon(currentPlan.reformSum) + ' → ' + manWon(reformPlan.reformSum) + '</span>' +
      diffChip(bonus) +
      '</div>';

    $('compare-body').innerHTML = html;
    card.hidden = false;
  }

  function renderChart(plan, reformShown) {
    var chart = $('chart');
    chart.innerHTML = '';
    var max = 0;
    plan.bands.forEach(function (b) {
      var v = bandTotal(b);
      if (v > max) max = v;
    });
    if (max <= 0) max = 1;

    var legendGift = $('legend-gift');
    if (legendGift) legendGift.hidden = !reformShown;

    plan.bands.forEach(function (b) {
      var total = bandTotal(b);
      var row = document.createElement('div');
      row.className = 'chart-row';

      var age = document.createElement('span');
      age.className = 'c-age';
      age.textContent = b.band;

      var bar = document.createElement('span');
      bar.className = 'c-bar';
      var cashPct = (b.cash / max) * 100;
      var giftPct = ((+b.childVoucher || 0) / max) * 100;
      var vouchPct = (b.voucher / max) * 100;
      var onePct = ((b.firstMeet + (+b.meetGrant || 0)) / max) * 100;
      bar.innerHTML =
        '<i class="seg-cash" style="width:' + cashPct.toFixed(2) + '%"></i>' +
        '<i class="seg-gift" style="width:' + giftPct.toFixed(2) + '%"></i>' +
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

  function renderBands(plan, reformShown) {
    var body = $('band-body');
    var thead = document.querySelector('#band-table thead tr');
    // 기관 바우처가 0원인 조건(가정양육)에서는 빈 열을 빼서 모바일 폭을 아낀다
    var showVoucher = plan.totals.voucher > 0;
    if (thead) {
      thead.innerHTML = '<th scope="col">연령</th><th scope="col">현금/월</th>' +
        (reformShown ? '<th scope="col">상품권/월</th>' : '') +
        (showVoucher ? '<th scope="col">바우처/월</th>' : '') +
        '<th scope="col">이 구간 합계</th><th scope="col">누적 합계</th>';
    }
    body.innerHTML = '';
    var cumulative = 0;
    plan.bands.forEach(function (b) {
      var rows = plan.rows.filter(function (r) { return r.band === b.band; });
      var cashMonth = rangeText(rows, 'cash');
      var vouchMonth = rangeText(rows, 'voucher');
      var giftMonth = rangeText(rows, 'childVoucher');
      var total = bandTotal(b);
      cumulative += total;

      var tr = document.createElement('tr');
      tr.innerHTML = '<td>' + b.band + '</td>' +
        '<td class="num' + (b.cash === 0 ? ' zero' : '') + '">' + cashMonth + '</td>' +
        (reformShown ? '<td class="num' + ((b.childVoucher || 0) === 0 ? ' zero' : '') + '">' + giftMonth + '</td>' : '') +
        (showVoucher ? '<td class="num' + (b.voucher === 0 ? ' zero' : '') + '">' + vouchMonth + '</td>' : '') +
        '<td class="num">' + (total ? fmt(total) + '원' : '–') + '</td>' +
        '<td class="num dim">' + fmt(cumulative) + '원</td>';
      body.appendChild(tr);
    });
    var trSum = document.createElement('tr');
    trSum.className = 'sum-row';
    trSum.innerHTML = '<td>합계</td>' +
      '<td class="num">' + fmt(plan.totals.cash) + '원</td>' +
      (reformShown ? '<td class="num">' + fmt(plan.totals.childVoucher) + '원</td>' : '') +
      (showVoucher ? '<td class="num">' + fmt(plan.totals.voucher) + '원</td>' : '') +
      '<td class="num">' + fmt(plan.totals.grand) + '원</td>' +
      '<td class="num">' + fmt(plan.totals.grand) + '원</td>';
    body.appendChild(trSum);
  }

  function renderExtend(plan, reformShown) {
    var el = $('extend-card');
    var ex = plan.extended;
    el.hidden = false;
    if (reformShown) {
      el.innerHTML =
        '<h3>만 8세 이후에도 아동기본수당이 계속 들어옵니다</h3>' +
        '<p>2027년 개편안은 아동기본수당을 <b>13세 생일이 도래하는 달의 전달까지</b> 지급합니다. ' +
        '이 아이는 <b>' + ex.fromMonth + '~' + ex.lastMonth + '개월</b>(' +
        ex.fromYM.year + '년 ' + ex.fromYM.month + '월 ~ ' + ex.lastYM.year + '년 ' + ex.lastYM.month + '월) ' +
        '<b>' + ex.months + '개월</b> 동안 <span class="ext-num">' + fmt(ex.amount) + '원</span>을 더 받습니다' +
        '(월 ' + fmt(ex.monthly) + '원 · 현금 ' + fmt(ex.cash / ex.months) + '원 + 상품권 ' + fmt(ex.voucher / ex.months) + '원).</p>';
      return;
    }
    if (ex.months <= 0) {
      el.innerHTML = '<h3>아동수당은 여기서 끝나지 않습니다</h3><p>2026년 개정으로 지급 연령이 매년 한 살씩 올라, 이 아이는 만 ' +
        ex.lastAge + '세 생일 전달까지 계속 받습니다. 자세한 구간은 아래 월별 타임라인 기준으로 복지로에서 확인하세요.</p>';
      return;
    }
    el.innerHTML =
      '<h3>만 8세 이후에도 아동수당이 계속 들어옵니다</h3>' +
      '<p>2026년 3월 「아동수당법」 개정으로 지급 연령이 2030년 만 13세 미만까지 매년 한 살씩 올라갑니다. ' +
      '이 아이는 <b>' + ex.fromMonth + '~' + ex.lastMonth + '개월</b>(' +
      ex.fromYM.year + '년 ' + ex.fromYM.month + '월 ~ ' + (ex.lastYM ? ex.lastYM.year + '년 ' + ex.lastYM.month + '월' : '') +
      ') <b>' + ex.months + '개월</b> 동안 아동수당 <span class="ext-num">' + fmt(ex.amount) + '원</span>을 더 받습니다.</p>';
  }

  function renderMonths(plan, reformShown) {
    var wrap = $('monthly-details');
    var openBands = {};
    var existing = wrap.querySelectorAll('details[open]');
    for (var k = 0; k < existing.length; k++) openBands[existing[k].dataset.band] = true;
    var firstRender = wrap.children.length === 0;

    wrap.innerHTML = '';
    var supportEnd = plan.supportEnd;
    var monthVoucher = plan.totals.voucher > 0;

    plan.bands.forEach(function (b) {
      var rows = plan.rows.filter(function (r) { return r.band === b.band; });
      var det = document.createElement('details');
      det.className = 'age-group';
      det.dataset.band = b.band;
      if (firstRender ? (b.band === '0세' || b.band === '1세') : openBands[b.band]) det.open = true;

      var sum = bandTotal(b);
      var summary = document.createElement('summary');
      summary.innerHTML =
        '<span>' + b.band + ' <span class="chev">›</span></span>' +
        '<span class="sum-right">' + (sum ? fmt(sum) + '원' : '–') + '</span>';
      det.appendChild(summary);

      var scroller = document.createElement('div');
      scroller.className = 'table-scroll';
      var table = document.createElement('table');
      table.className = 'month-table';
      table.innerHTML = '<thead><tr><th>월령</th><th>시기</th><th>형태</th><th>현금</th>' +
        (reformShown ? '<th>상품권</th>' : '') +
        (monthVoucher ? '<th>바우처</th>' : '') +
        '<th>메모</th></tr></thead>';
      var tb = document.createElement('tbody');

      rows.forEach(function (r) {
        var note;
        if (reformShown) {
          note = (r.notes || []).join(' · ');
        } else {
          note = '';
          if (r.m === 0) note = '출생';
          else if (r.m === 12) note = '부모급여 1세 구간';
          else if (r.m === 24) note = '양육수당 시작';
          else if (r.m === supportEnd + 1) note = '취학 전 지원 종료';
          else if (plan.input.switchMonth !== null && r.m === plan.input.switchMonth) note = '보육 형태 전환';
          else if (r.m === 36 && (r.care === 'kg-public' || r.care === 'kg-private')) note = '유아학비 시작';
          else if (r.careRequested !== r.care) note = '가정양육으로 계산';
        }

        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td class="num">' + r.m + '</td>' +
          '<td class="dim">' + r.year + '.' + (r.month < 10 ? '0' + r.month : r.month) + '</td>' +
          '<td class="dim">' + CARE_LABEL[r.care] + '</td>' +
          '<td class="num' + (r.cash === 0 ? ' zero' : '') + '">' + zeroDash(r.cash) + '</td>' +
          (reformShown ? '<td class="num' + ((r.childVoucher || 0) === 0 ? ' zero' : '') + '">' + zeroDash(r.childVoucher || 0) + '</td>' : '') +
          (monthVoucher ? '<td class="num' + (r.voucher === 0 ? ' zero' : '') + '">' + zeroDash(r.voucher) + '</td>' : '') +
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
      switch: state.switchOn ? 1 : 0,
      scheme: state.scheme
    });
  }

  function bind() {
    $('birth-year').addEventListener('change', onChange);
    $('birth-month').addEventListener('change', onChange);
    $('switch-enable').addEventListener('change', onChange);
    $('switch-month').addEventListener('change', onChange);
    $('switch-care').addEventListener('change', onChange);
    $('local-grant').addEventListener('change', onChange);

    $('scheme-group').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-scheme]');
      if (!btn) return;
      state.scheme = btn.dataset.scheme === '2027' ? '2027' : '2026';
      syncControls();
      writeUrl();
      render();
      track('scheme_switch', { scheme: state.scheme });
    });

    $('region-group').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-region]');
      if (!btn) return;
      state.region = btn.dataset.region === 'preferred' ? 'preferred' : 'basic';
      syncControls();
      writeUrl();
      render();
      track('region_switch', { region: state.region });
    });

    $('parity-group').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-parity]');
      if (!btn) return;
      state.parity = btn.dataset.parity;
      syncControls();
      writeUrl();
      render();
      track('calc_run', { parity: state.parity, care: state.care, scheme: state.scheme });
    });

    $('care-group').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-care]');
      if (!btn) return;
      state.care = btn.dataset.care;
      syncControls();
      writeUrl();
      render();
      track('calc_run', { parity: state.parity, care: state.care, scheme: state.scheme });
    });

    $('switch-panel').addEventListener('click', function (ev) {
      var chip = ev.target.closest('[data-set-month]');
      if (!chip) return;
      state.switchMonth = parseInt(chip.dataset.setMonth, 10);
      $('switch-month').value = String(state.switchMonth);
      writeUrl();
      render();
    });

    // 안내 문구 안의 바로가기 버튼 (동적 HTML이라 위임 처리)
    document.addEventListener('click', function (ev) {
      var jump = ev.target.closest('[data-jump]');
      if (jump) {
        if (jump.dataset.jump === 'reform') {
          state.scheme = '2027';
        } else if (jump.dataset.jump === '2027-01') {
          state.scheme = '2027';
          state.birthYear = 2027;
          state.birthMonth = 1;
          $('birth-year').value = '2027';
          $('birth-month').value = '1';
        }
        syncControls();
        writeUrl();
        render();
        track('scheme_switch', { scheme: state.scheme, via: 'jump' });
        return;
      }
      var a = ev.target.closest('a[href^="http"]');
      if (!a) return;
      if (a.hostname !== location.hostname) {
        track('outbound_click', { link_url: a.href, link_text: (a.textContent || '').trim().slice(0, 60) });
      }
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
      var txt = E.summaryText(lastPlan, { url: location.href, currentPlan: lastCurrentPlan });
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
