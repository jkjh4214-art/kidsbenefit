/* ==========================================================================
   아이플랜 — 아이 지원금 계산 엔진 (engine.js)
   2026년 12월 기준 전국 공통 확정 금액만 계산합니다.
   - 부모급여 / 어린이집 보육료 / 부모급여 차액
   - 가정양육수당
   - 아동수당 (2026년 만 9세 미만, 2030년 만 13세 미만까지 단계 확대)
   - 첫만남이용권
   지자체 추가 지원금은 사용자가 직접 입력한 금액만 별도로 더합니다.
   의존성 없음. 브라우저(window.KidsBenefit)와 Node(module.exports) 모두에서 동작.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KidsBenefit = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------------
     RULES — 2026년 확정 기준
     출처 표시는 UI의 '계산 근거' 섹션에 그대로 노출된다.
     ------------------------------------------------------------------------ */
  var RULES = {
    version: '2026.12',
    asOf: '2026-12-13',

    // 부모급여: 만 2세 미만(0~23개월). 2026년 전년 동일.
    parentBenefit: { m0to11: 1000000, m12to23: 500000 },

    // 영유아보육료(부모보육료) 기본보육 단가 — 2026년 1월 이용분부터
    daycareFee: { a0: 584000, a1: 515000, a2: 426000, a3to5: 280000 },

    // 유아학비 — 2026학년도(2026.3.1.~2027.2.28.)
    kindergartenFee: { public: 100000, private: 280000 },

    // 가정양육수당: 24개월 이상 ~ 초등학교 취학 전(최대 86개월 미만), 월 10만원
    homeCareAllowance: { amount: 100000, fromMonth: 24, toMonthExclusive: 86 },

    // 아동수당: 월 10만원, 지급 연령 상한은 해마다 1세씩 상향
    // 2026년 만 9세 미만 → 2030년 만 13세 미만
    childAllowance: {
      amount: 100000,
      firstCeilingYear: 2026,
      firstCeilingAge: 9,
      maxCeilingAge: 13,
      ceilingByYear: function (year) {
        if (year <= 2025) return 8;
        return Math.min(
          RULES.childAllowance.maxCeilingAge,
          RULES.childAllowance.firstCeilingAge + (year - RULES.childAllowance.firstCeilingYear)
        );
      }
    },

    // 첫만남이용권: 첫째 200만원, 둘째 이상 300만원 (2024.1.1. 이후 출생아), 사용기한 2년
    firstMeet: { first: 2000000, second: 3000000, expiryYears: 2 },

    // 계산 창(기본): 0~107개월 = 만 0~8세
    horizonMonths: 108,

    careTypes: ['home', 'daycare', 'kg-public', 'kg-private']
  };

  var CARE_LABEL = {
    home: '가정양육',
    daycare: '어린이집',
    'kg-public': '유치원(국·공립)',
    'kg-private': '유치원(사립)'
  };

  /* ------------------------------------------------------------------------
     도우미
     ------------------------------------------------------------------------ */
  function yearMonthAt(birthYear, birthMonth, m) {
    var idx = birthYear * 12 + (birthMonth - 1) + m;
    return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
  }

  // 초등학교 입학 월(개월 인덱스). 같은 해 출생아는 모두 다음다음 해 3월에 입학한다.
  // 예) 2026년 3월생 → 2033년 3월 입학(만 7세), 2026년 12월생 → 2033년 3월(75개월).
  function schoolStartMonth(birthMonth) {
    return 87 - birthMonth; // 84 + (3 - birthMonth)
  }

  // 취학 전 마지막 지원 월 (초등 입학 전 2월까지)
  function preSchoolEndMonth(birthMonth) {
    return schoolStartMonth(birthMonth) - 1;
  }

  function daycareFeeAt(m) {
    if (m < 12) return RULES.daycareFee.a0;
    if (m < 24) return RULES.daycareFee.a1;
    if (m < 36) return RULES.daycareFee.a2;
    return RULES.daycareFee.a3to5;
  }

  function institutionFeeAt(care, m) {
    if (care === 'daycare') return daycareFeeAt(m);
    if (care === 'kg-public') return m < 36 ? 0 : RULES.kindergartenFee.public;
    if (care === 'kg-private') return m < 36 ? 0 : RULES.kindergartenFee.private;
    return 0;
  }

  function childAllowanceEligible(birthYear, birthMonth, m) {
    var ym = yearMonthAt(birthYear, birthMonth, m);
    var ceiling = RULES.childAllowance.ceilingByYear(ym.year);
    return m < ceiling * 12;
  }

  // 아동수당 마지막 지급 월(개월 인덱스)
  function childAllowanceLastMonth(birthYear, birthMonth) {
    for (var m = 0; m <= 240; m++) {
      if (!childAllowanceEligible(birthYear, birthMonth, m)) return m - 1;
    }
    return 240;
  }

  function ageBandLabel(m) {
    if (m < 12) return '0세';
    if (m < 24) return '1세';
    if (m < 36) return '2세';
    if (m < 48) return '3세';
    if (m < 60) return '4세';
    if (m < 72) return '5세';
    if (m < 84) return '6세';
    if (m < 96) return '7세';
    return '8세';
  }

  /* ------------------------------------------------------------------------
     핵심 계산
     opts: {
       birthYear, birthMonth,
       parity: 'first' | 'second',
       care: 'home'|'daycare'|'kg-public'|'kg-private',
       switchMonth: null | number(0~107),
       switchCare: care type,
       localGrant: 원 단위 숫자 (기본 0)
     }
     ------------------------------------------------------------------------ */
  function calcPlan(opts) {
    var birthYear = Number(opts.birthYear);
    var birthMonth = Number(opts.birthMonth);
    var parity = opts.parity === 'second' ? 'second' : 'first';
    var care0 = RULES.careTypes.indexOf(opts.care) >= 0 ? opts.care : 'home';
    var switchMonth = (opts.switchMonth === null || opts.switchMonth === undefined || opts.switchMonth === '')
      ? null : Number(opts.switchMonth);
    var switchCare = RULES.careTypes.indexOf(opts.switchCare) >= 0 ? opts.switchCare : care0;
    if (switchMonth !== null && (!isFinite(switchMonth) || switchMonth < 0 || switchMonth > 107)) {
      switchMonth = null;
    }
    if (switchMonth !== null && switchMonth < 1) switchMonth = null;
    // 유치원은 만 3세(36개월)부터 → 그 전에 바꾸려 하면 36개월로 맞춘다
    if (switchMonth !== null && (switchCare === 'kg-public' || switchCare === 'kg-private') && switchMonth < 36) {
      switchMonth = 36;
    }
    var localGrant = Math.max(0, Number(opts.localGrant) || 0);

    // 보육료·유아학비·양육수당을 받는 마지막 달 (초등 입학 전 2월, 최대 85개월)
    var supportEnd = Math.min(preSchoolEndMonth(birthMonth), RULES.homeCareAllowance.toMonthExclusive - 1);

    var rows = [];
    var bands = {};
    var totals = {
      cashParent: 0, cashChild: 0, cashHome: 0, cash: 0,
      voucher: 0, firstMeet: 0, localGrant: localGrant,
      grand: 0
    };

    var careStart = 0;
    if (switchMonth !== null) careStart = switchMonth;

    for (var m = 0; m < RULES.horizonMonths; m++) {
      var care = (switchMonth !== null && m >= switchMonth) ? switchCare : care0;
      var notes = [];

      // 유치원은 만 3세(36개월)부터 → 그 전은 가정양육으로 계산
      var effectiveCare = care;
      if ((care === 'kg-public' || care === 'kg-private') && m < 36) {
        effectiveCare = 'home';
        notes.push('유치원은 만 3세부터 다닐 수 있어 그 전은 가정양육으로 계산');
      }

      var ym = yearMonthAt(birthYear, birthMonth, m);
      var cashParent = 0;
      var voucher = 0;
      var cashHome = 0;

      if (m < 24) {
        var base = m < 12 ? RULES.parentBenefit.m0to11 : RULES.parentBenefit.m12to23;
        if (effectiveCare === 'daycare') {
          var fee = daycareFeeAt(m);
          voucher = fee;
          cashParent = Math.max(0, base - fee);
          if (cashParent > 0) notes.push('부모급여 ' + fmt(base) + ' − 보육료 ' + fmt(fee) + ' = 차액 현금');
          else notes.push('보육료가 부모급여보다 커서 현금 차액 없음');
        } else {
          cashParent = base;
        }
      } else if (m <= supportEnd) {
        if (effectiveCare === 'home') {
          cashHome = RULES.homeCareAllowance.amount;
        } else {
          voucher = institutionFeeAt(effectiveCare, m);
        }
      } else if (m === supportEnd + 1) {
        notes.push('초등학교 입학 전(2월)까지 지원이 끝나 이 달부터는 기관 지원·양육수당이 없습니다');
      }

      var cashChild = childAllowanceEligible(birthYear, birthMonth, m) ? RULES.childAllowance.amount : 0;
      var firstMeet = m === 0 ? (parity === 'second' ? RULES.firstMeet.second : RULES.firstMeet.first) : 0;
      var local = m === 0 ? localGrant : 0;

      var row = {
        m: m,
        year: ym.year,
        month: ym.month,
        band: ageBandLabel(m),
        care: effectiveCare,
        careRequested: care,
        cashParent: cashParent,
        cashHome: cashHome,
        cashChild: cashChild,
        cash: cashParent + cashHome + cashChild,
        voucher: voucher,
        firstMeet: firstMeet,
        local: local,
        notes: notes
      };
      rows.push(row);

      totals.cashParent += row.cashParent;
      totals.cashChild += row.cashChild;
      totals.cashHome += row.cashHome;
      totals.cash += row.cash;
      totals.voucher += row.voucher;
      totals.firstMeet += row.firstMeet;

      if (!bands[row.band]) {
        bands[row.band] = {
          band: row.band, cash: 0, cashParent: 0, cashHome: 0, cashChild: 0,
          voucher: 0, firstMeet: 0, local: 0, months: 0, firstM: m
        };
      }
      var b = bands[row.band];
      b.cash += row.cash;
      b.cashParent += row.cashParent;
      b.cashHome += row.cashHome;
      b.cashChild += row.cashChild;
      b.voucher += row.voucher;
      b.firstMeet += row.firstMeet;
      b.local += row.local;
      b.months += 1;
    }

    totals.grand = totals.cash + totals.voucher + totals.firstMeet + totals.localGrant;

    var bandList = [];
    var bandOrder = ['0세', '1세', '2세', '3세', '4세', '5세', '6세', '7세', '8세'];
    for (var i = 0; i < bandOrder.length; i++) {
      if (bands[bandOrder[i]]) bandList.push(bands[bandOrder[i]]);
    }

    // 아동수당 확대 구간 (108개월 이후 ~ 만 13세 미만)
    var lastChildMonth = childAllowanceLastMonth(birthYear, birthMonth);
    var extendedMonths = Math.max(0, lastChildMonth - (RULES.horizonMonths - 1));
    var extendedAmount = extendedMonths * RULES.childAllowance.amount;
    var extended = {
      fromMonth: RULES.horizonMonths,
      lastMonth: lastChildMonth,
      months: extendedMonths,
      amount: extendedAmount,
      fromYM: yearMonthAt(birthYear, birthMonth, RULES.horizonMonths),
      lastYM: lastChildMonth >= RULES.horizonMonths ? yearMonthAt(birthYear, birthMonth, lastChildMonth) : null,
      lastAge: Math.floor(lastChildMonth / 12)
    };

    return {
      input: {
        birthYear: birthYear, birthMonth: birthMonth, parity: parity,
        care: care0, switchMonth: switchMonth, switchCare: switchCare,
        localGrant: localGrant
      },
      rows: rows,
      bands: bandList,
      totals: totals,
      extended: extended,
      supportEnd: supportEnd,
      schoolStart: schoolStartMonth(birthMonth),
      lifetime: {
        childAllowance: totals.cashChild + extendedAmount,
        all: totals.grand + extendedAmount
      },
      rules: RULES
    };
  }

  function fmt(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ------------------------------------------------------------------------
     결과 요약 텍스트 (복사용)
     ------------------------------------------------------------------------ */
  function summaryText(plan, opts) {
    opts = opts || {};
    var t = plan.totals;
    var i = plan.input;
    var lines = [];
    var birth = i.birthYear + '년 ' + i.birthMonth + '월생';
    var parity = i.parity === 'second' ? '둘째 이상' : '첫째';
    var careText = CARE_LABEL[i.care] || '가정양육';
    if (i.switchMonth !== null) {
      careText = (i.switchMonth) + '개월까지 ' + (CARE_LABEL[i.care] || '가정양육') +
        ' → 이후 ' + (CARE_LABEL[i.switchCare] || '가정양육');
    }
    lines.push('[아이플랜] 0~8세 아이 지원금 타임라인 (2026년 기준)');
    lines.push('· 아이: ' + birth + ' / ' + parity + ' / ' + careText);
    lines.push('· 0~8세 통장에 들어오는 현금: ' + fmt(t.cash) + '원');
    lines.push('   - 부모급여(현금·차액) ' + fmt(t.cashParent) + '원 · 양육수당 ' + fmt(t.cashHome) +
      '원 · 아동수당 ' + fmt(t.cashChild) + '원');
    lines.push('· 기관에 가는 바우처(보육료·유아학비): ' + fmt(t.voucher) + '원');
    lines.push('· 첫만남이용권: ' + fmt(t.firstMeet) + '원 (국민행복카드 바우처)');
    if (t.localGrant > 0) lines.push('· 지자체 출산지원금(직접 입력): ' + fmt(t.localGrant) + '원');
    lines.push('· 합계: ' + fmt(t.grand) + '원');
    lines.push('· 아동수당은 ' + plan.extended.lastAge + '세까지 이어져 ' + fmt(plan.extended.months) +
      '개월 더 = ' + fmt(plan.extended.amount) + '원 (2026년 개정: 2030년 만 13세 미만까지 단계 확대)');
    lines.push('· 아동수당 포함 전체: ' + fmt(plan.lifetime.all) + '원');
    if (opts.url) lines.push('· 내 조건으로 다시 계산: ' + opts.url);
    lines.push('※ 2026년 12월 기준 전국 공통 금액입니다. 지자체 추가 지원·기관별 추가 비용은 별도입니다.');
    return lines.join('\n');
  }

  return {
    RULES: RULES,
    CARE_LABEL: CARE_LABEL,
    calcPlan: calcPlan,
    summaryText: summaryText,
    yearMonthAt: yearMonthAt,
    schoolStartMonth: schoolStartMonth,
    preSchoolEndMonth: preSchoolEndMonth,
    childAllowanceEligible: childAllowanceEligible,
    childAllowanceLastMonth: childAllowanceLastMonth,
    daycareFeeAt: daycareFeeAt,
    institutionFeeAt: institutionFeeAt,
    fmt: fmt
  };
});
