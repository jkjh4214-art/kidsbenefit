/* ==========================================================================
   아이플랜 — 아이 지원금 계산 엔진 (engine.js)
   두 가지 기준을 계산합니다.
   - scheme '2026'(기본값): 2026년 12월 기준 전국 공통 확정 금액
       부모급여 / 어린이집 보육료 / 부모급여 차액 / 가정양육수당 /
       아동수당(2026 만 9세 미만 → 2030 만 13세 미만) / 첫만남이용권
   - scheme '2027': 「2027년 개편안 미리보기」(2027년 1월 1일 이후 출생아)
       아동기본수당(기본 20만·우대 30만, 절반 현금·절반 지역사랑상품권) /
       가정보육 가산금(0~1세 월 30만) / 아이맞이지원금(첫째 1,000만·둘째 1,200만·
       셋째 이상 1,500만, 우대지역 +500만)
     개편안은 2026-12-03 보건복지부 보도자료(예산 확정) 기준이고, 근거 법률은
     국회 보건복지위원회 통과(2026-12-07) 후 법사위·본회의·공포 전이며, 세부 금액과
     기본/우대지역 구분은 대통령령·고시에 위임되어 아직 확정되지 않았습니다.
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

  // 2027년 개편안(2027-01-01 이후 출생아) 대상 여부
  function isReformEligible(birthYear, birthMonth) {
    birthYear = Number(birthYear);
    birthMonth = Number(birthMonth) || 1;
    return birthYear > RULES_2027.applyFromYear ||
      (birthYear === RULES_2027.applyFromYear && birthMonth >= RULES_2027.applyFromMonth);
  }

  function normalizeParity(p) {
    if (p === 'second' || p === 'third') return p;
    return 'first';
  }

  // 아동기본수당 월액과 현금/상품권 분해
  function kidsBasicMonthly(region) {
    var kb = RULES_2027.kidsBasic;
    var monthly = region === 'preferred' ? kb.preferred : kb.basic;
    var cash = Math.round(monthly * kb.cashNumer / kb.cashDenom);
    return { monthly: monthly, cash: cash, voucher: monthly - cash };
  }

  // 아이맞이지원금 총액(우대지역 +500만원)
  function meetGrantTotal(parity, region) {
    var mg = RULES_2027.meetGrant;
    var base = mg.basic[parity] || mg.basic.first;
    return base + (region === 'preferred' ? mg.preferredExtra : 0);
  }

  /* ------------------------------------------------------------------------
     RULES_2027 — 2027년 개편안 미리보기 (확정 전)
     출처: 보건복지부 「보건복지부, 2027년 예산 153조 3,397억 원 확정」 보도참고자료
           (2026-12-03, 붙임2 「2027년 양육지원급여 개편방안」)
           국회 본회의 2027년도 예산 의결 2026-12-02 / 「아동수당법」 일부개정법률안(대안)
           보건복지위원회 의결 2026-12-07 (법사위·본회의·공포 전, 시행령 미제정)
     ※ 화면에는 항상 「2027년 개편안 미리보기 (공포·시행령 확인 중)」 배지와 함께 노출합니다.
     ------------------------------------------------------------------------ */
  var RULES_2027 = {
    version: '2027.1-preview',
    asOf: '2026-12-15',
    label: '2027년 개편안 미리보기',
    badge: '2027년 개편안 미리보기 (공포·시행령 확인 중)',
    status: '예산 확정 2026-12-02 · 법률 복지위 통과 2026-12-07(법사위·본회의·공포 전) · 시행령 미제정',

    // 2027년 1월 1일 이후 출생아 소급 적용 (법 시행일은 2027-07-01)
    applyFromYear: 2027,
    applyFromMonth: 1,
    lawEffective: '2027-07-01',

    // 아동기본수당: 13세 생일이 도래하는 달의 전달까지 매월
    //   기본지역 월 20만원 / 우대지역 월 30만원
    //   절반은 현금, 나머지 절반은 지역사랑상품권 등
    kidsBasic: {
      basic: 200000,
      preferred: 300000,
      cashNumer: 1,        // 절반 현금
      cashDenom: 2,
      months: 156,         // 0~155개월 = 만 13세 생일 전달까지
      maxAge: 13
    },

    // 가정보육 가산금: 어린이집 등을 이용하지 않고 가정에서 보육하는 0~1세에 월 30만원 현금
    homeCareBonus: { amount: 300000, fromMonth: 0, toMonthExclusive: 24 },

    // 아이맞이지원금: 출생 1회, 분기별 4회 지급, 우대지역은 500만원 추가
    meetGrant: {
      basic: { first: 10000000, second: 12000000, third: 15000000 },
      preferredExtra: 5000000,
      installments: 4,
      installmentGap: 3
    },

    // 기존 제도(부모급여·아동수당·첫만남이용권)는 2027년 개편 대상 아동에게는 지급하지 않습니다.
    // 어린이집 보육료·유아학비·가정양육수당은 이번 개편(현금성 급여 통합)의 대상이 아니어서
    // 2026년 확정 단가를 그대로 사용합니다(2027년 보육료 단가는 고시 전).
    institutionAsOf: '2026 단가 그대로 (2027년 고시 전)',

    regions: { basic: '기본지역', preferred: '우대지역(지방우대지수, 미확정)' }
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
    opts = opts || {};
    if (opts.scheme === '2027') return calcPlan2027(opts);
    var birthYear = Number(opts.birthYear);
    var birthMonth = Number(opts.birthMonth);
    var parity = opts.parity === 'second' || opts.parity === 'third' ? 'second' : 'first';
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
      careBonus: 0, childVoucher: 0, meetGrant: 0,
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
        careBonus: 0,
        childVoucher: 0,
        meetGrant: 0,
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
          voucher: 0, firstMeet: 0, local: 0, months: 0, firstM: m,
          careBonus: 0, childVoucher: 0, meetGrant: 0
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
      b.meetGrant += 0;
      b.childVoucher += 0;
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
      scheme: '2026',
      region: 'basic',
      input: {
        birthYear: birthYear, birthMonth: birthMonth, parity: parity,
        care: care0, switchMonth: switchMonth, switchCare: switchCare,
        localGrant: localGrant, scheme: '2026', region: 'basic'
      },
      rows: rows,
      bands: bandList,
      totals: totals,
      extended: extended,
      supportEnd: supportEnd,
      schoolStart: schoolStartMonth(birthMonth),
      lifetime: {
        childAllowance: totals.cashChild + extendedAmount,
        kidsBasic: 0,
        all: totals.grand + extendedAmount
      },
      // 「현행 vs 개편」 비교용: 부모급여 + 아동수당(전 기간) + 첫만남이용권
      reformSum: totals.cashParent + totals.cashChild + extendedAmount + totals.firstMeet,
      notes: [],
      rules: RULES
    };
  }

  /* ------------------------------------------------------------------------
     2027년 개편안 계산 (2027-01-01 이후 출생아)
     - 아동기본수당: 0~155개월(156개월), 기본 20만·우대 30만, 절반 현금·절반 상품권
     - 가정보육 가산금: 어린이집 미이용 0~23개월 월 30만원 현금
     - 아이맞이지원금: 첫째 1,000만 / 둘째 1,200만 / 셋째 이상 1,500만 (+우대 500만), 분기 4회
     - 부모급여·아동수당·첫만남이용권은 개편 대상 아동에게 지급되지 않음
     - 어린이집 보육료·유아학비·가정양육수당은 2026년 단가 사용(2027년 고시 전)
     ------------------------------------------------------------------------ */
  function calcPlan2027(opts) {
    var birthYear = Number(opts.birthYear);
    var birthMonth = Number(opts.birthMonth);
    var parity = normalizeParity(opts.parity);
    var region = opts.region === 'preferred' ? 'preferred' : 'basic';
    var care0 = RULES.careTypes.indexOf(opts.care) >= 0 ? opts.care : 'home';
    var switchMonth = (opts.switchMonth === null || opts.switchMonth === undefined || opts.switchMonth === '')
      ? null : Number(opts.switchMonth);
    var switchCare = RULES.careTypes.indexOf(opts.switchCare) >= 0 ? opts.switchCare : care0;
    if (switchMonth !== null && (!isFinite(switchMonth) || switchMonth < 0 || switchMonth > 107)) switchMonth = null;
    if (switchMonth !== null && switchMonth < 1) switchMonth = null;
    if (switchMonth !== null && (switchCare === 'kg-public' || switchCare === 'kg-private') && switchMonth < 36) switchMonth = 36;
    var localGrant = Math.max(0, Number(opts.localGrant) || 0);

    var kb = kidsBasicMonthly(region);
    var bonus = RULES_2027.homeCareBonus;
    var mg = RULES_2027.meetGrant;
    var meetTotal = meetGrantTotal(parity, region);
    var installAmount = Math.round(meetTotal / mg.installments);
    var installLastMonth = mg.installmentGap * mg.installments; // 12 → 0·3·6·9개월 4회

    var supportEnd = Math.min(preSchoolEndMonth(birthMonth), RULES.homeCareAllowance.toMonthExclusive - 1);
    var notes = [];
    if (isReformEligible(birthYear, birthMonth) === false) {
      notes.push('2027년 개편안은 2027년 1월 1일 이후 출생아부터 적용됩니다.');
    }
    if (birthYear === 2027 && birthMonth <= 6) {
      notes.push('2027년 1~6월 출생아는 출생월부터 기존 급여를 먼저 받고, 7월에 개편 급여와의 차액을 일괄 정산합니다(총액은 아래 개편안 금액과 같습니다).');
    }
    if (care0 === 'daycare' || (switchMonth !== null && switchCare === 'daycare')) {
      notes.push('개편 후 0~1세 어린이집 보육료를 어떤 방식으로 지원하는지는 아직 공표되지 않아, 보육료 바우처를 2026년 단가로 계산했습니다.');
    }

    var rows = [];
    var bands = {};
    var totals = {
      cashParent: 0, cashChild: 0, cashHome: 0, cash: 0,
      voucher: 0, firstMeet: 0, localGrant: localGrant,
      careBonus: 0, childVoucher: 0, meetGrant: 0,
      grand: 0
    };

    for (var m = 0; m < RULES.horizonMonths; m++) {
      var care = (switchMonth !== null && m >= switchMonth) ? switchCare : care0;
      var rowNotes = [];
      var effectiveCare = care;
      if ((care === 'kg-public' || care === 'kg-private') && m < 36) {
        effectiveCare = 'home';
        rowNotes.push('유치원은 만 3세부터 다닐 수 있어 그 전은 가정양육으로 계산');
      }

      var cashChild = kb.cash;
      var childVoucher = kb.voucher;
      var careBonus = 0;
      var cashHome = 0;
      var voucher = 0;

      if (m < bonus.toMonthExclusive) {
        if (effectiveCare === 'daycare') {
          voucher = daycareFeeAt(m);
          rowNotes.push('어린이집 보육료 ' + fmt(voucher) + '원 바우처 · 가정보육 가산금 없음');
        } else {
          careBonus = bonus.amount;
        }
      } else if (m <= supportEnd) {
        if (effectiveCare === 'home') {
          cashHome = RULES.homeCareAllowance.amount;
        } else {
          voucher = institutionFeeAt(effectiveCare, m);
        }
      } else if (m === supportEnd + 1) {
        rowNotes.push('초등학교 입학 전(2월)까지 지원이 끝나 이 달부터는 기관 지원·양육수당이 없습니다');
      }

      var meet = 0;
      if (m % mg.installmentGap === 0 && m < installLastMonth) {
        meet = installAmount;
        rowNotes.push('아이맞이지원금 ' + (m / mg.installmentGap + 1) + '/4 · ' + fmt(meet) + '원');
      }

      if (m === 0) {
        rowNotes.unshift('출생');
        rowNotes.push('아동기본수당은 현금 ' + fmt(kb.cash) + '원 + 상품권 ' + fmt(kb.voucher) + '원');
      } else if (m === 12) {
        rowNotes.push(careBonus > 0 ? '가정보육 가산금 1세 구간 계속' : '가정보육 가산금 없음(어린이집 이용)');
      } else if (m === bonus.toMonthExclusive) {
        rowNotes.push('가정보육 가산금 종료(0~1세)');
      } else if (m === 24 && cashHome > 0) {
        rowNotes.push('가정양육수당 시작');
      } else if (m === 36 && (effectiveCare === 'kg-public' || effectiveCare === 'kg-private')) {
        rowNotes.push('유아학비 시작');
      } else if (switchMonth !== null && m === switchMonth) {
        rowNotes.push('보육 형태 전환');
      } else if (care !== effectiveCare) {
        rowNotes.push('가정양육으로 계산');
      }

      var local = m === 0 ? localGrant : 0;
      var ym = yearMonthAt(birthYear, birthMonth, m);
      var row = {
        m: m,
        year: ym.year,
        month: ym.month,
        band: ageBandLabel(m),
        care: effectiveCare,
        careRequested: care,
        cashParent: 0,
        cashHome: cashHome,
        cashChild: cashChild,
        cash: cashChild + careBonus + cashHome,
        voucher: voucher,
        firstMeet: 0,
        local: local,
        careBonus: careBonus,
        childVoucher: childVoucher,
        meetGrant: meet,
        notes: rowNotes
      };
      rows.push(row);

      totals.cashChild += row.cashChild;
      totals.cashHome += row.cashHome;
      totals.careBonus += row.careBonus;
      totals.cash += row.cash;
      totals.voucher += row.voucher;
      totals.childVoucher += row.childVoucher;
      totals.meetGrant += row.meetGrant;

      if (!bands[row.band]) {
        bands[row.band] = {
          band: row.band, cash: 0, cashParent: 0, cashHome: 0, cashChild: 0,
          voucher: 0, firstMeet: 0, local: 0, months: 0, firstM: m,
          careBonus: 0, childVoucher: 0, meetGrant: 0
        };
      }
      var b = bands[row.band];
      b.cash += row.cash;
      b.cashChild += row.cashChild;
      b.careBonus += row.careBonus;
      b.cashHome += row.cashHome;
      b.voucher += row.voucher;
      b.childVoucher += row.childVoucher;
      b.meetGrant += row.meetGrant;
      b.local += row.local;
      b.months += 1;
    }

    totals.grand = totals.cash + totals.childVoucher + totals.voucher + totals.meetGrant + totals.localGrant;

    var bandList = [];
    var bandOrder = ['0세', '1세', '2세', '3세', '4세', '5세', '6세', '7세', '8세'];
    for (var i = 0; i < bandOrder.length; i++) {
      if (bands[bandOrder[i]]) bandList.push(bands[bandOrder[i]]);
    }

    // 만 8세 이후: 아동기본수당 108~155개월(48개월)
    var extMonths = Math.max(0, RULES_2027.kidsBasic.months - RULES.horizonMonths);
    var extAmount = extMonths * kb.monthly;
    var extCash = extMonths * kb.cash;
    var extVoucher = extMonths * kb.voucher;
    var lastMonth = RULES_2027.kidsBasic.months - 1;
    var extended = {
      fromMonth: RULES.horizonMonths,
      lastMonth: lastMonth,
      months: extMonths,
      amount: extAmount,
      cash: extCash,
      voucher: extVoucher,
      monthly: kb.monthly,
      fromYM: yearMonthAt(birthYear, birthMonth, RULES.horizonMonths),
      lastYM: yearMonthAt(birthYear, birthMonth, lastMonth),
      lastAge: RULES_2027.kidsBasic.maxAge - 1
    };

    return {
      scheme: '2027',
      region: region,
      input: {
        birthYear: birthYear, birthMonth: birthMonth, parity: parity,
        care: care0, switchMonth: switchMonth, switchCare: switchCare,
        localGrant: localGrant, scheme: '2027', region: region
      },
      rows: rows,
      bands: bandList,
      totals: totals,
      extended: extended,
      supportEnd: supportEnd,
      schoolStart: schoolStartMonth(birthMonth),
      monthly: { kidsBasic: kb.monthly, kidsBasicCash: kb.cash, kidsBasicVoucher: kb.voucher, careBonus: bonus.amount },
      meetGrant: { total: meetTotal, installment: installAmount, installments: mg.installments },
      lifetime: {
        childAllowance: 0,
        kidsBasic: RULES_2027.kidsBasic.months * kb.monthly,
        all: totals.grand + extAmount
      },
      // 「현행 vs 개편」 비교용: 아동기본수당(전 기간) + 가정보육 가산금 + 아이맞이지원금
      reformSum: RULES_2027.kidsBasic.months * kb.monthly + totals.careBonus + totals.meetGrant,
      eligible: isReformEligible(birthYear, birthMonth),
      notes: notes,
      rules: RULES_2027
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
    if (plan.scheme === '2027') return summaryText2027(plan, opts);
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

  /* ------------------------------------------------------------------------
     결과 요약 텍스트 — 2027년 개편안 (복사용)
     ------------------------------------------------------------------------ */
  function summaryText2027(plan, opts) {
    var t = plan.totals;
    var i = plan.input;
    var lines = [];
    var birth = i.birthYear + '년 ' + i.birthMonth + '월생';
    var parity = i.parity === 'third' ? '셋째 이상' : (i.parity === 'second' ? '둘째' : '첫째');
    var careText = CARE_LABEL[i.care] || '가정양육';
    if (i.switchMonth !== null) {
      careText = i.switchMonth + '개월까지 ' + (CARE_LABEL[i.care] || '가정양육') +
        ' → 이후 ' + (CARE_LABEL[i.switchCare] || '가정양육');
    }
    lines.push('[아이플랜] 「2027년 개편안 미리보기」 0~8세 아이 지원금 타임라인');
    lines.push('· 아이: ' + birth + ' / ' + parity + ' / ' + careText + ' / ' + RULES_2027.regions[plan.region]);
    lines.push('· 0~8세 통장에 들어오는 현금: ' + fmt(t.cash) + '원');
    lines.push('   - 아동기본수당 현금분 ' + fmt(t.cashChild) + '원 · 가정보육 가산금 ' + fmt(t.careBonus) +
      '원 · 양육수당 ' + fmt(t.cashHome) + '원');
    lines.push('· 지역사랑상품권(아동기본수당 상품권분): ' + fmt(t.childVoucher) + '원');
    lines.push('· 기관에 가는 바우처(보육료·유아학비): ' + fmt(t.voucher) + '원');
    lines.push('· 아이맞이지원금: ' + fmt(t.meetGrant) + '원 (분기 ' + RULES_2027.meetGrant.installments + '회 지급)');
    if (t.localGrant > 0) lines.push('· 지자체 출산지원금(직접 입력): ' + fmt(t.localGrant) + '원');
    lines.push('· 0~8세 합계: ' + fmt(t.grand) + '원');
    lines.push('· 아동기본수당은 만 13세 생일 전달까지 ' + RULES_2027.kidsBasic.months + '개월 = ' +
      fmt(plan.lifetime.kidsBasic) + '원 (월 ' + fmt(plan.monthly.kidsBasic) + '원 · 현금 ' +
      fmt(plan.monthly.kidsBasicCash) + '원 + 상품권 ' + fmt(plan.monthly.kidsBasicVoucher) + '원)');
    lines.push('· 만 13세까지 전체: ' + fmt(plan.lifetime.all) + '원');
    if (opts.currentPlan) {
      var diff = plan.reformSum - opts.currentPlan.reformSum;
      lines.push('· 현행 2026년 제도가 그대로 유지될 때와 비교(부모급여·아동수당·첫만남이용권 ↔ 아동기본수당·아이맞이지원금·가정보육 가산금): ' +
        (diff >= 0 ? '+' : '−') + fmt(Math.abs(diff)) + '원 (' + fmt(opts.currentPlan.reformSum) +
        '원 → ' + fmt(plan.reformSum) + '원)');
    }
    if (opts.url) lines.push('· 내 조건으로 다시 계산: ' + opts.url);
    lines.push('※ 「2027년 개편안 미리보기 (공포·시행령 확인 중)」 — 2026-12-02 국회 예산 의결·2026-12-07 복지위 통과 기준이며, 법사위·본회의·공포와 시행령(기본/우대지역 구분 등)이 남아 있어 금액이 바뀔 수 있습니다.');
    return lines.join('\n');
  }

  return {
    RULES: RULES,
    RULES_2027: RULES_2027,
    CARE_LABEL: CARE_LABEL,
    REGION_LABEL: RULES_2027.regions,
    calcPlan: calcPlan,
    calcPlan2027: calcPlan2027,
    isReformEligible: isReformEligible,
    kidsBasicMonthly: kidsBasicMonthly,
    meetGrantTotal: meetGrantTotal,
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
