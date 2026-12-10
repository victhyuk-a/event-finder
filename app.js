import { createAppliedStore } from './applied-sync.js?v=20261209v7';
import { mountPersonalBoards } from './personal.js?v=2';

(() => {
  'use strict';

  const STORAGE_BOOKMARKS_KEY = 'eventFinder.bookmarks.v1';
  const STORAGE_HUB_KEY = 'eventFinder.hub.v1';
  const STORAGE_MONEY_KEY = 'awesomePickle.hiddenMoney.v1';
  const EVENTS_URL = 'data/events.json';
  const HUB_URL = 'data/hub.json';
  const KST_TZ = 'Asia/Seoul';
  const NO_DEADLINE = Infinity;
  const OVERVIEW_ITEM_LIMIT = 4;
  const PULL_REFRESH_DISTANCE = 72;
  const DEFAULT_EVENT_TAB = 'unapplied';
  // Let the iOS Home Screen app present out-of-scope links with its Done button.
  const officialApplicationTarget = navigator.standalone === true ? '_self' : '_blank';
  const SECTION_IDS = ['quizzes', 'trials', 'gov24', 'attend', 'events', 'money', 'saved', 'panels', 'contests'];
  const VALID_SECTIONS = ['all', ...SECTION_IDS];

  const CATEGORY_META = {
    survey: { label: '웹 설문', className: 'cat-survey' },
    youtube: { label: '유튜브 댓글', className: 'cat-youtube' },
    quiz: { label: '온라인 퀴즈', className: 'cat-quiz' },
  };

  const state = {
    activeSection: getInitialSection(),
    events: [],
    updatedAt: null,
    refreshing: false,
    hasLoadedData: false,
    dataLoadFailed: false,
    showAllDeadlineGroups: false,
    activeTab: DEFAULT_EVENT_TAB,
    searchQuery: '',
    showExpired: false,
    openQuizGuides: {},
    showTrialsTable: false,
    bookmarks: loadJson(STORAGE_BOOKMARKS_KEY, {}),
    todayDeadlineOnly: false,
    openCardDetails: new Set(),
    hubBase: { gov24Guide: null, trialsNotice: '', attend: [], trials: [], gov24: [], refundSources: [] },
    hubUser: loadJson(STORAGE_HUB_KEY, {
      attend: {},
      trials: {},
      gov24: {},
      custom: { attend: [], trials: [], gov24: [] },
    }),
    hubFilters: { quizzes: true, attend: false, trials: false, gov24: false },
    openAddForm: { attend: false, trials: false, gov24: false },
    confirmDeleteId: null,
    moneySubTab: 'recurring',
    money: loadMoneyState(),
    moneyPendingDeleteId: null,
    latestInsCalc: { valid: false, payout: 0, note: '' },
    toastTimer: null,
    lastAction: null,
  };

  const els = {
    kstDateBadge: document.getElementById('kstDateBadge'),
    sectionTabs: document.getElementById('sectionTabs'),
    deadlineOverview: document.getElementById('deadlineOverview'),
    deadlineGroups: document.getElementById('deadlineGroups'),
    toggleDeadlinesBtn: document.getElementById('toggleDeadlinesBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    refreshBtnLabel: document.getElementById('refreshBtnLabel'),
    refreshStatus: document.getElementById('refreshStatus'),
    pullRefreshHint: document.getElementById('pullRefreshHint'),
    summaryBar: document.getElementById('summaryBar'),
    homeDashboard: document.getElementById('homeDashboard'),
    kpiLabel0: document.getElementById('kpiLabel0'),
    kpiLabel1: document.getElementById('kpiLabel1'),
    kpiLabel2: document.getElementById('kpiLabel2'),
    kpiLabel3: document.getElementById('kpiLabel3'),
    kpiVal0: document.getElementById('kpiVal0'),
    kpiVal1: document.getElementById('kpiVal1'),
    kpiVal2: document.getElementById('kpiVal2'),
    kpiVal3: document.getElementById('kpiVal3'),
    verifiedQuizList: document.getElementById('verifiedQuizList'),
    quizzesOnlyPending: document.getElementById('quizzesOnlyPending'),
    trialsNoticeText: document.getElementById('trialsNoticeText'),
    toggleTrialsTableBtn: document.getElementById('toggleTrialsTableBtn'),
    trialsTableWrap: document.getElementById('trialsTableWrap'),
    trialsComparisonBody: document.getElementById('trialsComparisonBody'),
    govGuidePublic: document.getElementById('govGuidePublic'),
    govGuideAuth: document.getElementById('govGuideAuth'),
    govGuideUpdate: document.getElementById('govGuideUpdate'),
    searchInput: document.getElementById('searchInput'),
    searchClearBtn: document.getElementById('searchClearBtn'),
    filterTabs: document.getElementById('filterTabs'),
    resultMeta: document.getElementById('resultMeta'),
    eventList: document.getElementById('eventList'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyDesc: document.getElementById('emptyDesc'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    toggleExpiredBtn: document.getElementById('toggleExpiredBtn'),
    attendList: document.getElementById('attendList'),
    trialsList: document.getElementById('trialsList'),
    gov24List: document.getElementById('gov24List'),
    attendOnlyPending: document.getElementById('attendOnlyPending'),
    trialsOnlyPending: document.getElementById('trialsOnlyPending'),
    govOnlyPending: document.getElementById('govOnlyPending'),
    attendAddWrap: document.getElementById('attendAddWrap'),
    trialsAddWrap: document.getElementById('trialsAddWrap'),
    gov24AddWrap: document.getElementById('gov24AddWrap'),
    moneySubTabs: document.getElementById('moneySubTabs'),
    moneyExportCsvBtn: document.getElementById('moneyExportCsvBtn'),
    addRecurringForm: document.getElementById('addRecurringForm'),
    recKind: document.getElementById('recKind'),
    recName: document.getElementById('recName'),
    recAmount: document.getElementById('recAmount'),
    recCountText: document.getElementById('recCountText'),
    recurringList: document.getElementById('recurringList'),
    refundList: document.getElementById('refundList'),
    insDate: document.getElementById('insDate'),
    insCost: document.getElementById('insCost'),
    insDeductible: document.getElementById('insDeductible'),
    insResultBox: document.getElementById('insResultBox'),
    saveInsToSummaryBtn: document.getElementById('saveInsToSummaryBtn'),
    nextReviewBadge: document.getElementById('nextReviewBadge'),
    summaryTableBody: document.getElementById('summaryTableBody'),
    lastUpdatedText: document.getElementById('lastUpdatedText'),
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toastMessage'),
    toastUndoBtn: document.getElementById('toastUndoBtn'),
    todayOverview: document.getElementById('todayOverview'),
    todayDeadlineCount: document.getElementById('todayDeadlineCount'),
    todayAttendCount: document.getElementById('todayAttendCount'),
    todayUnappliedCount: document.getElementById('todayUnappliedCount'),
    deadlineHeading: document.getElementById('deadlineHeading'),
    deadlineLoadStatus: document.getElementById('deadlineLoadStatus'),
    clearTodayDeadlineBtn: document.getElementById('clearTodayDeadlineBtn'),
    retryDashboardBtn: document.getElementById('retryDashboardBtn'),
    homeQuizzesCount: document.getElementById('homeQuizzesCount'),
    homeEventsCount: document.getElementById('homeEventsCount'),
    homeTrialsCount: document.getElementById('homeTrialsCount'),
    homeGovCount: document.getElementById('homeGovCount'),
    homeAttendCount: document.getElementById('homeAttendCount'),
    mobileMoreBtn: document.getElementById('mobileMoreBtn'),
    savedList: document.getElementById('savedList'),
    syncStatus: document.getElementById('syncStatus'),
    syncSetup: document.getElementById('syncSetup'),
    syncConnected: document.getElementById('syncConnected'),
    createSyncBtn: document.getElementById('createSyncBtn'),
    copySyncBtn: document.getElementById('copySyncBtn'),
    disconnectSyncBtn: document.getElementById('disconnectSyncBtn'),
    joinSyncForm: document.getElementById('joinSyncForm'),
    joinSyncCode: document.getElementById('joinSyncCode'),
  };

  const appliedRecords = createAppliedStore((recordsChanged) => {
    renderSyncUi();
    if (recordsChanged) renderAll();
  });

  function getInitialSection() {
    const hash = window.location.hash.replace(/^#/, '').trim();
    return VALID_SECTIONS.includes(hash) ? hash : 'all';
  }

  function loadJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  function loadMoneyState() {
    const parsed = loadJson(STORAGE_MONEY_KEY, null);
    if (!parsed) {
      return { recurring: [], refunds: [], insuranceEstimate: 0, insuranceNote: '' };
    }
    return {
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : [],
      refunds: Array.isArray(parsed.refunds) ? parsed.refunds : [],
      insuranceEstimate: Number(parsed.insuranceEstimate) || 0,
      insuranceNote: parsed.insuranceNote || '',
    };
  }

  function saveHubUser() {
    saveJson(STORAGE_HUB_KEY, state.hubUser);
  }

  function saveMoneyState() {
    saveJson(STORAGE_MONEY_KEY, state.money);
  }

  function getKstTodayString(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: KST_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  }

  function formatKstHeaderDate(now = new Date()) {
    const parts = new Intl.DateTimeFormat('ko-KR', {
      timeZone: KST_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(now);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    return `${get('year')}.${get('month')}.${get('day')} (${get('weekday')}) KST`;
  }

  function formatKstDateTime(isoString) {
    if (!isoString) return '-';
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return isoString;
    return (
      new Intl.DateTimeFormat('ko-KR', {
        timeZone: KST_TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(dt) + ' KST'
    );
  }

  function diffDaysFromKstToday(dateStr, todayKstStr) {
    const deadline = parseDeadline(dateStr);
    if (deadline === null) return NO_DEADLINE;
    return (deadline.getTime() - Date.parse(`${todayKstStr}T00:00:00Z`)) / 86400000;
  }

  function parseDeadline(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const date = new Date(`${dateStr}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr) return null;
    return date;
  }

  function compareDeadlineDays(a, b) {
    if (a === b) return 0;
    if ((a < 0) !== (b < 0)) return a < 0 ? 1 : -1;
    return a < 0 ? b - a : a - b;
  }

  function cardDetails(key, label, content) {
    return `<details class="card-details" data-details-key="${escapeHtml(key)}" ${state.openCardDetails.has(key) ? 'open' : ''}>
      <summary>${escapeHtml(label)}</summary>
      <div class="card-details-content">${content}</div>
    </details>`;
  }

  function bookmarkButton(section, id) {
    const key = `${section}:${id}`;
    const saved = Object.hasOwn(state.bookmarks, key);
    return `<button type="button" class="bookmark-button" data-bookmark="${escapeHtml(key)}" aria-label="${saved ? '저장 취소' : '항목 저장'}" aria-pressed="${saved}">
      <span aria-hidden="true">${saved ? '★' : '☆'}</span>
    </button>`;
  }

  function getHubListByDeadline(section, todayKst) {
    return getMergedHubList(section).sort((a, b) => compareDeadlineDays(
      diffDaysFromKstToday(a.deadline, todayKst),
      diffDaysFromKstToday(b.deadline, todayKst)
    ));
  }

  function formatKoreanShortDate(dateStr) {
    const date = parseDeadline(dateStr);
    if (date === null) return '연중 상시';
    const weekday = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'UTC',
      weekday: 'short',
    }).format(date);
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}(${weekday})`;
  }

  function getDdayBadgeInfo(diffDays) {
    if (diffDays === NO_DEADLINE) return { text: '상시', className: 'is-normal', isExpired: false };
    if (diffDays < 0) return { text: '마감', className: 'is-expired', isExpired: true };
    if (diffDays === 0) return { text: 'D-Day', className: 'is-today', isExpired: false };
    if (diffDays <= 3) return { text: `D-${diffDays}`, className: 'is-soon', isExpired: false };
    if (diffDays <= 7) return { text: `D-${diffDays}`, className: 'is-week', isExpired: false };
    return { text: `D-${diffDays}`, className: 'is-normal', isExpired: false };
  }

  function fmtWon(n) {
    return `${(Number(n) || 0).toLocaleString('ko-KR')}원`;
  }

  function fmtShortWon(n) {
    const num = Number(n) || 0;
    if (num >= 10000) {
      const man = Math.round((num / 10000) * 10) / 10;
      return `${man}만원`;
    }
    return `${num.toLocaleString('ko-KR')}원`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, undoPayload) {
    clearTimeout(state.toastTimer);
    els.toastMessage.textContent = message;
    state.lastAction = undoPayload || null;
    els.toastUndoBtn.hidden = !undoPayload;
    els.toast.hidden = false;
    state.toastTimer = setTimeout(() => {
      els.toast.hidden = true;
      state.lastAction = null;
    }, undoPayload ? 9000 : 3200);
  }

  function setKpiBar(items) {
    items.forEach((it, idx) => {
      els[`kpiLabel${idx}`].textContent = it.label;
      els[`kpiVal${idx}`].textContent = it.value;
      els[`kpiVal${idx}`].className = `summary-value ${it.tone || ''}`.trim();
      const btn = document.getElementById(`kpiBtn${idx}`);
      if (btn && it.jump) {
        btn.setAttribute('data-jump-section', it.jump);
      }
    });
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast(`정답 입력값 "${text}" 복사 완료 — 공식 페이지에 붙여넣으세요.`))
        .catch(() => showToast(`복사할 정답: ${text}`));
    } else {
      showToast(`복사할 정답: ${text}`);
    }
  }

  /* ==========================================
     DATA MERGE HELPERS
     ========================================== */
  function getMergedHubList(section) {
    const base = Array.isArray(state.hubBase[section]) ? state.hubBase[section] : [];
    const custom = Array.isArray(state.hubUser.custom?.[section]) ? state.hubUser.custom[section] : [];
    const overrides = state.hubUser[section] || {};
    return [...custom, ...base].map((item) => ({
      ...item,
      ...(overrides[item.id] || {}),
      isCustom: String(item.id).startsWith('custom-'),
    }));
  }

  function getMonthAttendCount(item, todayStr) {
    const ym = todayStr.slice(0, 7);
    const dates = Array.isArray(item.checkedDates) ? item.checkedDates : [];
    const monthChecks = dates.filter((d) => d.startsWith(ym)).length;
    return Math.max(0, monthChecks + (Number(item.manualBonusDays) || 0));
  }

  function computeMoneyTotals() {
    const monthlySaved = state.money.recurring
      .filter((i) => i.decision === 'cancel' || i.decision === 'canceled')
      .reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
    const refundTotal = state.money.refunds.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
    const onetimeTotal = refundTotal + (Number(state.money.insuranceEstimate) || 0);
    const checkedCount =
      state.money.recurring.filter((i) => i.decision === 'canceled').length +
      state.money.refunds.filter((r) => r.checked).length;
    return { monthlySaved, yearlySaved: monthlySaved * 12, onetimeTotal, checkedCount };
  }

  function enrichEvents(rawEvents, todayKst) {
    return rawEvents
      .map((ev) => {
        const diffDays = diffDaysFromKstToday(ev.deadline, todayKst);
        const badge = getDdayBadgeInfo(diffDays);
        const applied = appliedRecords.has(ev.id);
        return {
          ...ev,
          diffDays,
          ddayText: badge.text,
          ddayClass: badge.className,
          isExpired: badge.isExpired,
          isApplied: applied,
        };
      })
      .sort((a, b) => compareDeadlineDays(a.diffDays, b.diffDays) || a.title.localeCompare(b.title, 'ko'));
  }

  /* ==========================================
     SECTION 1: VERIFIED NO-LOGIN QUIZZES
     ========================================== */
  function createQuizGuideHtml(ev, defaultOpen = false) {
    if (!Array.isArray(ev.qaList) || ev.qaList.length === 0) return '';
    const stateKey = `${defaultOpen ? 'sec1' : 'sec5'}-${ev.id}`;
    const isOpen =
      state.openQuizGuides[stateKey] !== undefined ? Boolean(state.openQuizGuides[stateKey]) : defaultOpen;

    return `
      <div class="quiz-guide">
        <button
          type="button"
          class="quiz-guide-toggle"
          data-action="toggle-quiz-guide"
          data-key="${escapeHtml(stateKey)}"
          aria-expanded="${isOpen ? 'true' : 'false'}"
        >
          <span>
            예상 정답 · 공식 근거 (${ev.qaList.length}문항)
            <span class="quiz-guide-pill">비로그인 검증 완료</span>
          </span>
          <span class="quiz-guide-chevron">${isOpen ? '접기 ▲' : '보기 ▼'}</span>
        </button>
        <div class="quiz-guide-body" ${isOpen ? '' : 'hidden'}>
          ${
            ev.cost || ev.eligibility || ev.submission
              ? `<div class="quiz-meta-box">
                  ${ev.cost ? `<div><strong>비용:</strong> ${escapeHtml(ev.cost)}</div>` : ''}
                  ${ev.eligibility ? `<div><strong>신청 자격:</strong> ${escapeHtml(ev.eligibility)}</div>` : ''}
                  ${ev.submission ? `<div><strong>제출 항목:</strong> ${escapeHtml(ev.submission)}</div>` : ''}
                </div>`
              : ''
          }
          ${ev.qaList
            .map(
              (qa) => `
                <div class="qa-item">
                  <p class="qa-question">${escapeHtml(qa.q)}</p>
                  <div class="qa-answer-row">
                    <span class="qa-answer-badge">${escapeHtml(qa.answerLabel)}</span>
                    <button
                      type="button"
                      class="btn-copy-ans"
                      data-action="copy-answer"
                      data-copy="${escapeHtml(qa.copyText)}"
                    >
                      입력값 복사 (${escapeHtml(qa.copyText)})
                    </button>
                  </div>
                  <p class="qa-basis"><strong>공식 근거:</strong> ${escapeHtml(qa.basis)}</p>
                  ${
                    qa.basisUrl
                      ? `<a href="${escapeHtml(qa.basisUrl)}" target="_blank" rel="noopener noreferrer" class="source-link">
                          근거 원문 확인: ${escapeHtml(qa.basisTitle || '공식 페이지')} ↗
                        </a>`
                      : ''
                  }
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function createEventCardHtml(ev, defaultOpenQuiz = false) {
    const cat = CATEGORY_META[ev.category] || { label: ev.category, className: 'cat-survey' };
    const cardClasses = [
      'event-card',
      ev.isApplied ? 'is-applied' : '',
      ev.isExpired ? 'is-expired' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const showSourceRow = ev.sourceUrl && ev.sourceUrl !== ev.applyUrl;
    const announceInfo = ev.announceNote || (ev.announceDate ? `${ev.announceDate} 예정` : '');
    const detailKey = `${defaultOpenQuiz ? 'quiz' : 'event'}:${ev.id}`;

    return `
      <article class="${cardClasses}" data-event-id="${escapeHtml(ev.id)}">
        <div class="card-badges">
          <div class="badge-group">
            <span class="dday-badge ${ev.ddayClass}">${escapeHtml(ev.ddayText)}</span>
            <span class="cat-badge ${cat.className}">${escapeHtml(cat.label)}</span>
            <span class="org-type-tag">${escapeHtml(ev.organizerType)}</span>
          </div>
          ${
            ev.isApplied
              ? `<span class="applied-pill">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                  응모 완료
                </span>`
              : ''
          }
        </div>

        <p class="card-organizer">${escapeHtml(ev.organizer)}</p>
        <div class="card-heading-row"><h3 class="card-title">${escapeHtml(ev.title)}</h3>${bookmarkButton('events', ev.id)}</div>

        <div class="card-prize">
          <span class="prize-label">경품</span>
          <span class="prize-text">${escapeHtml(ev.prize)}</span>
        </div>

        <div class="card-dates">
          <span class="date-item">마감 <strong>${escapeHtml(formatKoreanShortDate(ev.deadline))}</strong></span>
        </div>

        <div class="card-actions">
          <a
            href="${escapeHtml(ev.applyUrl)}"
            target="${officialApplicationTarget}"
            rel="noopener noreferrer"
            class="btn-apply"
          >
            <span>${ev.isExpired ? '링크 확인' : '공식 응모 바로가기'}</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M7 17 17 7"></path>
              <path d="M7 7h10v10"></path>
            </svg>
          </a>

          <button
            type="button"
            class="btn-check ${ev.isApplied ? 'is-checked' : ''}"
            data-action="toggle-apply"
            data-id="${escapeHtml(ev.id)}"
            aria-pressed="${ev.isApplied ? 'true' : 'false'}"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              ${
                ev.isApplied
                  ? '<path d="M20 6 9 17l-5-5"/>'
                  : '<rect x="3" y="3" width="18" height="18" rx="4"/>'
              }
            </svg>
            <span>${ev.isApplied ? '완료됨' : '응모 체크'}</span>
          </button>
        </div>

        ${cardDetails(detailKey, ev.qaList?.length ? '정답·응모 조건 보기' : '참여 조건·발표 보기', `
          <p class="card-summary">${escapeHtml(ev.summary)}</p>
          ${announceInfo ? `<p class="card-summary">발표 ${escapeHtml(announceInfo)}</p>` : ''}
          ${createQuizGuideHtml(ev, true)}
          ${
          showSourceRow
            ? `<div class="card-source-row">
                <span>공식 공지 원문에서 세부 안내 확인</span>
                <a href="${escapeHtml(ev.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="source-link">
                  공식 공지 ↗
                </a>
              </div>`
            : ''
          }
        `)}
      </article>
    `;
  }

  function renderVerifiedQuizzesSection(enriched) {
    const verifiedQuizzes = enriched.filter(
      (ev) => !ev.isExpired && Array.isArray(ev.qaList) && ev.qaList.length > 0
    );
    const unapplied = verifiedQuizzes.filter((ev) => !ev.isApplied);
    const list = state.hubFilters.quizzes ? unapplied : verifiedQuizzes;

    if (list.length === 0) {
      const allApplied = verifiedQuizzes.length > 0;
      let message = '진행 중인 검증 퀴즈가 없습니다.';
      if (!state.hasLoadedData) {
        message = state.dataLoadFailed ? '퀴즈를 불러오지 못했습니다. 새로고침해 주세요.' : '퀴즈를 불러오는 중입니다.';
      } else if (allApplied) {
        message = '진행 중인 검증 퀴즈에 모두 응모했어요.';
      }
      els.verifiedQuizList.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">${message}</h3>
          ${allApplied ? '<p class="empty-desc">‘미응모만’을 해제하면 응모한 퀴즈도 볼 수 있습니다.</p>' : ''}
        </div>`;
    } else {
      els.verifiedQuizList.innerHTML = list.map((ev) => createEventCardHtml(ev, true)).join('');
    }

    return {
      total: verifiedQuizzes.length,
      unapplied: unapplied.length,
      done: verifiedQuizzes.length - unapplied.length,
    };
  }

  /* ==========================================
     SECTION 5: FULL GIVEAWAY EVENTS BOARD
     ========================================== */
  function matchesSearch(ev, query) {
    if (!query) return true;
    const catLabel = CATEGORY_META[ev.category]?.label || '';
    const qaText = Array.isArray(ev.qaList)
      ? ev.qaList.map((q) => `${q.q} ${q.answerLabel} ${q.basis}`).join(' ')
      : '';
    const haystack = [
      ev.title,
      ev.organizer,
      ev.organizerType,
      ev.prize,
      ev.summary,
      ev.eligibility,
      catLabel,
      ev.deadline,
      qaText,
    ]
      .join(' ')
      .toLowerCase();
    return query
      .split(/\s+/)
      .filter(Boolean)
      .every((term) => haystack.includes(term));
  }

  function matchesTab(ev, tab) {
    if (tab === 'applied') return ev.isApplied;
    if (tab === 'all') return true;
    if (tab === 'unapplied') return !ev.isApplied;
    return ev.category === tab;
  }

  function renderEventsView(enriched) {
    if (!state.hasLoadedData) {
      if (state.dataLoadFailed) {
        els.eventList.innerHTML = '';
        els.emptyState.hidden = false;
        els.emptyTitle.textContent = '데이터를 불러오지 못했습니다';
        els.emptyDesc.textContent = '잠시 후 다시 시도해 주세요.';
        els.resetFiltersBtn.textContent = '다시 불러오기';
        els.resultMeta.textContent = '불러오기 오류';
      }
      return { active: 0, urgent: 0, unapplied: 0, applied: 0 };
    }
    const active = enriched.filter((e) => !e.isExpired);
    const urgent = active.filter((e) => e.diffDays <= 3);
    const unapplied = active.filter((e) => !e.isApplied);
    const appliedAll = enriched.filter((e) => e.isApplied);

    const counts = {
      all: active.length,
      unapplied: unapplied.length,
      survey: active.filter((e) => e.category === 'survey').length,
      youtube: active.filter((e) => e.category === 'youtube').length,
      quiz: active.filter((e) => e.category === 'quiz').length,
      applied: appliedAll.length,
    };

    Object.entries(counts).forEach(([key, val]) => {
      const badge = document.getElementById(`count-${key}`);
      if (badge) badge.textContent = String(val);
    });

    const query = state.searchQuery.trim().toLowerCase();
    const matching = enriched.filter((ev) => matchesTab(ev, state.activeTab) && matchesSearch(ev, query));
    const expiredCount = matching.filter((ev) => ev.isExpired).length;
    const includeExpired = state.showExpired || state.activeTab === 'applied';
    const filtered = includeExpired ? matching : matching.filter((ev) => !ev.isExpired);

    els.toggleExpiredBtn.hidden = expiredCount === 0 || state.activeTab === 'applied';
    els.toggleExpiredBtn.setAttribute('aria-pressed', String(state.showExpired));
    els.toggleExpiredBtn.textContent = state.showExpired
      ? `마감 항목 숨기기 (${expiredCount})`
      : `마감 항목 포함 (${expiredCount})`;

    const tabLabels = {
      all: '전체',
      unapplied: '미응모',
      survey: '웹 설문',
      youtube: '유튜브 댓글',
      quiz: '온라인 퀴즈',
      applied: '응모 완료',
    };

    const currentLabel = tabLabels[state.activeTab] || '전체';
    els.resultMeta.textContent = query
      ? `'${state.searchQuery.trim()}' 검색 결과 ${filtered.length}건`
      : `${currentLabel} ${filtered.length}건`;

    if (filtered.length === 0) {
      els.eventList.innerHTML = '';
      els.emptyState.hidden = false;
      els.resetFiltersBtn.dataset.tab = DEFAULT_EVENT_TAB;
      els.resetFiltersBtn.hidden = false;
      if (state.activeTab === 'applied' && !query) {
        els.emptyTitle.textContent = '아직 응모 완료로 체크한 이벤트가 없어요';
        els.emptyDesc.textContent = '이벤트 카드에서 ‘응모 체크’를 누르면 여기에 표시됩니다.';
        els.resetFiltersBtn.textContent = '미응모 이벤트 보기';
      } else if (state.activeTab === DEFAULT_EVENT_TAB && !query) {
        els.emptyTitle.textContent = active.length ? '진행 중인 이벤트에 모두 응모했어요.' : '진행 중인 이벤트가 없습니다.';
        els.emptyDesc.textContent = expiredCount ? '위에서 마감 항목을 포함해 지난 이벤트를 볼 수 있습니다.' : '새 이벤트가 등록되면 여기에 표시됩니다.';
        els.resetFiltersBtn.textContent = '응모 완료 보기';
        els.resetFiltersBtn.dataset.tab = 'applied';
        els.resetFiltersBtn.hidden = appliedAll.length === 0;
      } else {
        els.emptyTitle.textContent = '조건에 맞는 이벤트가 없습니다';
        els.emptyDesc.textContent = expiredCount ? '검색 조건에 맞는 마감 항목이 있습니다.' : '검색어를 지우거나 다른 탭을 선택해 보세요.';
        els.resetFiltersBtn.textContent = '필터 초기화';
      }
    } else {
      els.emptyState.hidden = true;
      const openQuizzesInBoard = state.activeTab === 'quiz';
      els.eventList.innerHTML = filtered.map((ev) => createEventCardHtml(ev, openQuizzesInBoard)).join('');
    }

    return {
      active: active.length,
      urgent: urgent.length,
      unapplied: unapplied.length,
      applied: appliedAll.length,
    };
  }

  /* ==========================================
     ATTEND / TRIALS / GOV24 VIEWS
     ========================================== */
  function renderAddFormHtml(section) {
    const titleMap = {
      attend: '출석체크 항목 직접 추가',
      trials: '무료 체험단 직접 추가',
      gov24: '정부24 지원금 직접 추가',
    };
    const phBenefit =
      section === 'attend'
        ? '혜택 (예: 매일 포인트·10일 출석 기프티콘)'
        : section === 'trials'
        ? '비용·혜택 (예: 0원 / 본품 증정)'
        : '지원 내용 (예: 월 20만 원 지원)';
    return `
      <div class="add-card-head">
        <h3>${titleMap[section]}</h3>
        <button type="button" class="btn-link-muted" data-close-add="${section}">닫기 ✕</button>
      </div>
      <form class="add-form-grid" data-add-form="${section}">
        <input name="org" required type="text" class="form-control" placeholder="기관 / 브랜드명 *" />
        <input name="deadline" type="date" class="form-control" aria-label="마감일" />
        <input name="title" required type="text" class="form-control span-2" placeholder="공고 또는 이벤트 제목 *" />
        <input name="benefit" type="text" class="form-control span-2" placeholder="${phBenefit}" />
        <input name="url" required type="url" class="form-control span-2" placeholder="공식 링크 URL (https://...) *" />
        <input name="note" type="text" class="form-control span-2" placeholder="자격 · 제출 항목 메모" />
        <div class="span-2" style="display:flex;justify-content:flex-end;gap:6px;">
          <button type="submit" class="btn-primary-sm">저장하기</button>
        </div>
      </form>
    `;
  }

  function renderCustomDeleteHtml(section, id) {
    const confirming = state.confirmDeleteId === id;
    return `
      <div class="custom-del-row">
        ${
          confirming
            ? `<span style="color:var(--urgent-text);font-weight:600;">삭제할까요?</span>
               <button type="button" class="btn-link-danger" data-action="confirm-hub-del" data-section="${section}" data-id="${escapeHtml(id)}">삭제 확정</button>
               <button type="button" class="btn-link-muted" data-action="cancel-hub-del">취소</button>`
            : `<button type="button" class="btn-link-muted" data-action="ask-hub-del" data-id="${escapeHtml(id)}">직접 추가 항목 삭제</button>`
        }
      </div>
    `;
  }

  function renderAttendView(todayKst) {
    const all = getHubListByDeadline('attend', todayKst);
    const doneToday = all.filter((i) => (i.checkedDates || []).includes(todayKst)).length;
    const totalMonthChecks = all.reduce((sum, i) => sum + getMonthAttendCount(i, todayKst), 0);
    const goalReached = all.filter((i) => getMonthAttendCount(i, todayKst) >= (i.targetDays || 10)).length;

    els.attendAddWrap.hidden = !state.openAddForm.attend;
    if (state.openAddForm.attend && !els.attendAddWrap.innerHTML) {
      els.attendAddWrap.innerHTML = renderAddFormHtml('attend');
    }

    const pendingToday = all.filter((i) =>
      diffDaysFromKstToday(i.deadline, todayKst) >= 0 && !(i.checkedDates || []).includes(todayKst)
    );
    const list = state.hubFilters.attend ? pendingToday : all;

    if (list.length === 0) {
      els.attendList.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">오늘 예정된 출석체크를 모두 마쳤어요!</h3>
          <p class="empty-desc">내일 00:00(KST)에 ‘오늘 출석 체크’ 버튼이 자동으로 다시 열립니다.</p>
        </div>`;
    } else {
      els.attendList.innerHTML = list
        .map((item) => {
          const checkedToday = (item.checkedDates || []).includes(todayKst);
          const totalDays = getMonthAttendCount(item, todayKst);
          const target = item.targetDays || 10;
          const pct = Math.min(100, Math.round((totalDays / target) * 100));
          const dday = getDdayBadgeInfo(diffDaysFromKstToday(item.deadline, todayKst));

          return `
            <article class="event-card ${checkedToday ? 'is-applied' : ''}" data-hub-id="${escapeHtml(item.id)}">
              <div class="card-badges">
                <div class="badge-group">
                  <span class="dday-badge ${dday.className}">${escapeHtml(dday.text)}</span>
                  <span class="cat-badge ${checkedToday ? 'cat-quiz' : 'cat-survey'}">${checkedToday ? '오늘 출석 완료' : '오늘 미출석'}</span>
                </div>
                <span class="org-type-tag">${escapeHtml(item.org)}</span>
              </div>

              <div class="card-heading-row"><h3 class="card-title">${escapeHtml(item.title)}</h3>${bookmarkButton('attend', item.id)}</div>

              <div class="attend-progress-box">
                <div class="attend-progress-top">
                  <span>이번 달 누적 <strong>${totalDays}일</strong> / 목표 ${target}일 (${pct}%)</span>
                  <div class="attend-adjust">
                    <span>기존 일수 보정</span>
                    <button type="button" class="btn-step" data-action="adjust-attend" data-id="${escapeHtml(item.id)}" data-delta="-1">-</button>
                    <button type="button" class="btn-step" data-action="adjust-attend" data-id="${escapeHtml(item.id)}" data-delta="1">+</button>
                  </div>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
              </div>

              <div class="detail-dl">
                <div class="detail-row"><span class="detail-key">비용</span><span class="detail-val"><strong>${escapeHtml(item.cost || '0원 (무료)')}</strong></span></div>
                <div class="detail-row"><span class="detail-key">자격</span><span class="detail-val">${escapeHtml(item.eligibility || '공식 링크 참조')}</span></div>
                <div class="detail-row"><span class="detail-key">혜택</span><span class="detail-val">${escapeHtml(item.benefit || '-')}</span></div>
              </div>

              <div class="card-dates">
                <span class="date-item">마감 <strong>${escapeHtml(formatKoreanShortDate(item.deadline))}</strong></span>
                ${item.announceDate ? `<span class="date-item">발표 <strong>${escapeHtml(item.announceDate)}</strong></span>` : ''}
              </div>

              <div class="card-actions">
                <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="btn-apply">
                  <span>공식 출석 페이지</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
                </a>
                <button type="button" class="btn-check ${checkedToday ? 'is-checked' : ''}" data-action="toggle-attend" data-id="${escapeHtml(item.id)}">
                  <span>${checkedToday ? '✓ 오늘 완료' : '오늘 출석 체크'}</span>
                </button>
              </div>
              ${cardDetails(`attend:${item.id}`, '출석 조건·발표 보기', `
                <p>출석 방식: ${escapeHtml(item.submission || '매일 출석 클릭')}</p>
                ${item.announceDate ? `<p>발표: ${escapeHtml(item.announceDate)}</p>` : ''}
              `)}
              ${item.isCustom ? renderCustomDeleteHtml('attend', item.id) : ''}
            </article>
          `;
        })
        .join('');
    }

    return { doneToday, total: all.length, totalMonthChecks, goalReached, pendingToday: pendingToday.length };
  }

  function renderTrialsView(todayKst) {
    if (state.hubBase.trialsNotice) {
      els.trialsNoticeText.textContent = state.hubBase.trialsNotice;
    }

    const all = getHubListByDeadline('trials', todayKst);
    const unapplied = all.filter((i) => (i.status || 'unapplied') === 'unapplied').length;
    const waiting = all.filter((i) => i.status === 'applied' || i.status === 'won_review_due').length;
    const done = all.filter((i) => i.status === 'review_done').length;

    els.trialsTableWrap.hidden = !state.showTrialsTable;
    els.toggleTrialsTableBtn.textContent = state.showTrialsTable ? '비교표 접기' : '한눈에 비교표 보기';

    if (state.showTrialsTable) {
      els.trialsComparisonBody.innerHTML = all
        .map(
          (t) => `
            <tr>
              <td>
                <strong>${escapeHtml(t.title)}</strong><br/>
                <span style="color:var(--text-muted);font-size:0.75rem;">${escapeHtml(t.org)}</span>
              </td>
              <td>${escapeHtml(t.cost || '0원')}</td>
              <td><strong>${escapeHtml(t.deadline || '상시')}</strong></td>
              <td>${escapeHtml(t.eligibility || '-')}</td>
              <td>
                <strong>[신청]</strong> ${escapeHtml(t.applyFields || '-')}<br/>
                <strong>[선정 후]</strong> ${escapeHtml(t.reviewFields || '-')}
              </td>
            </tr>
          `
        )
        .join('');
    }

    els.trialsAddWrap.hidden = !state.openAddForm.trials;
    if (state.openAddForm.trials && !els.trialsAddWrap.innerHTML) {
      els.trialsAddWrap.innerHTML = renderAddFormHtml('trials');
    }

    const list = state.hubFilters.trials
      ? all.filter((i) => (i.status || 'unapplied') === 'unapplied' || i.status === 'won_review_due')
      : all;

    if (list.length === 0) {
      els.trialsList.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">표시할 무료 체험단이 없습니다</h3>
          <p class="empty-desc">필터를 해제하거나 [+ 체험단 추가]로 관심 공고를 직접 등록해 보세요.</p>
        </div>`;
    } else {
      const statusBadge = {
        unapplied: { label: '미신청', cls: 'cat-survey' },
        applied: { label: '신청 완료 (발표 대기)', cls: 'cat-survey' },
        won_review_due: { label: '선정됨 · 후기 대기', cls: 'cat-youtube' },
        review_done: { label: '후기·미션 완료', cls: 'cat-quiz' },
        closed: { label: '미선정·종료', cls: 'is-expired' },
      };

      els.trialsList.innerHTML = list
        .map((item) => {
          const st = item.status || 'unapplied';
          const sb = statusBadge[st] || statusBadge.unapplied;
          const dday = getDdayBadgeInfo(diffDaysFromKstToday(item.deadline, todayKst));
          const isDone = st === 'review_done';

          return `
            <article class="event-card ${isDone ? 'is-applied' : ''} ${dday.isExpired ? 'is-expired' : ''}" data-hub-id="${escapeHtml(item.id)}">
              <div class="card-badges">
                <div class="badge-group">
                  <span class="dday-badge ${dday.className}">${escapeHtml(dday.text)}</span>
                  <span class="cat-badge ${sb.cls}">${sb.label}</span>
                </div>
                <span class="org-type-tag">${escapeHtml(item.org)}</span>
              </div>

              <div class="card-heading-row"><h3 class="card-title">${escapeHtml(item.title)}</h3>${bookmarkButton('trials', item.id)}</div>

              <div class="card-prize">
                <span class="prize-label">비용</span>
                <span class="prize-text">${escapeHtml(item.cost || '0원 (무료)')}</span>
              </div>

              <div class="detail-dl">
                <div class="detail-row"><span class="detail-key">신청 자격</span><span class="detail-val">${escapeHtml(item.eligibility || '공고 참조')}</span></div>
              </div>

              <div class="card-dates">
                <span class="date-item">마감 <strong>${escapeHtml(formatKoreanShortDate(item.deadline))}</strong></span>
                ${item.announceDate ? `<span class="date-item">발표 <strong>${escapeHtml(item.announceDate)}</strong></span>` : ''}
              </div>

              <div class="card-actions">
                <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="btn-apply">
                  <span>공식 공고 바로가기</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
                </a>
                <select class="status-select" aria-label="체험단 참여 상태" data-action="hub-status" data-section="trials" data-id="${escapeHtml(item.id)}">
                  <option value="unapplied" ${st === 'unapplied' ? 'selected' : ''}>미신청</option>
                  <option value="applied" ${st === 'applied' ? 'selected' : ''}>신청 완료</option>
                  <option value="won_review_due" ${st === 'won_review_due' ? 'selected' : ''}>선정(후기대기)</option>
                  <option value="review_done" ${st === 'review_done' ? 'selected' : ''}>후기 완료</option>
                  <option value="closed" ${st === 'closed' ? 'selected' : ''}>미선정·종료</option>
                </select>
              </div>

              ${cardDetails(`trials:${item.id}`, '제출 항목·후기 조건 보기', `
                <p>신청 제출: ${escapeHtml(item.applyFields || '공고 참조')}</p>
                <p>선정 후 후기: ${escapeHtml(item.reviewFields || '선정 안내 참조')}</p>
              `)}

              ${
                item.subUrl
                  ? `<div class="card-source-row">
                      <span>상세 모집 안내 보조 링크</span>
                      <a href="${escapeHtml(item.subUrl)}" target="_blank" rel="noopener noreferrer" class="source-link">보조 공고 ↗</a>
                    </div>`
                  : ''
              }

              <input
                type="text"
                class="memo-input"
                data-action="hub-memo"
                data-section="trials"
                data-id="${escapeHtml(item.id)}"
                value="${escapeHtml(item.memo || '')}"
                placeholder="개인 메모 (신청일, 배송 조회, 후기 마감일 등 입력 시 자동 저장)"
              />
              ${item.isCustom ? renderCustomDeleteHtml('trials', item.id) : ''}
            </article>
          `;
        })
        .join('');
    }

    return { total: all.length, unapplied, waiting, done };
  }

  function renderGov24View(todayKst) {
    if (state.hubBase.gov24Guide) {
      els.govGuidePublic.textContent = state.hubBase.gov24Guide.publicScope || '';
      els.govGuideAuth.textContent = state.hubBase.gov24Guide.authScope || '';
      els.govGuideUpdate.textContent = state.hubBase.gov24Guide.dec2026Update || '';
    }

    const all = getHubListByDeadline('gov24', todayKst);
    const unchecked = all.filter((i) => (i.status || 'unchecked') === 'unchecked').length;
    const eligible = all.filter((i) => i.status === 'eligible').length;
    const activeDone = all.filter((i) => i.status === 'applied' || i.status === 'received').length;

    els.gov24AddWrap.hidden = !state.openAddForm.gov24;
    if (state.openAddForm.gov24 && !els.gov24AddWrap.innerHTML) {
      els.gov24AddWrap.innerHTML = renderAddFormHtml('gov24');
    }

    const list = state.hubFilters.gov24
      ? all.filter((i) => (i.status || 'unchecked') === 'unchecked' || i.status === 'eligible')
      : all;

    if (list.length === 0) {
      els.gov24List.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">표시할 정부24 지원금 항목이 없습니다</h3>
          <p class="empty-desc">필터를 해제하거나 [+ 지원금 추가]로 관심 지자체 지원금을 기록해 보세요.</p>
        </div>`;
    } else {
      const stMeta = {
        unchecked: { label: '미확인', cls: 'is-normal' },
        eligible: { label: '대상 해당 (신청 예정)', cls: 'cat-survey' },
        applied: { label: '신청 완료', cls: 'cat-quiz' },
        received: { label: '수급·이용 중', cls: 'cat-quiz' },
        ineligible: { label: '비대상', cls: 'is-expired' },
      };

      els.gov24List.innerHTML = list
        .map((item) => {
          const st = item.status || 'unchecked';
          const sm = stMeta[st] || stMeta.unchecked;
          const dday = getDdayBadgeInfo(diffDaysFromKstToday(item.deadline, todayKst));
          const isDone = st === 'applied' || st === 'received';

          return `
            <article class="event-card ${isDone ? 'is-applied' : ''} ${st === 'ineligible' ? 'is-expired' : ''}" data-hub-id="${escapeHtml(item.id)}">
              <div class="card-badges">
                <div class="badge-group">
                  <span class="dday-badge ${dday.className}">${escapeHtml(dday.text)}</span>
                  <span class="cat-badge ${sm.cls}">${sm.label}</span>
                </div>
                <span class="org-type-tag">${escapeHtml(item.org)}</span>
              </div>

              <div class="card-heading-row"><h3 class="card-title">${escapeHtml(item.title)}</h3>${bookmarkButton('gov24', item.id)}</div>

              <div class="card-prize">
                <span class="prize-label">지원</span>
                <span class="prize-text">${escapeHtml(item.benefit || '-')}</span>
              </div>

              <div class="detail-dl">
                <div class="detail-row"><span class="detail-key">신청 자격</span><span class="detail-val">${escapeHtml(item.eligibility || '공고 참조')}</span></div>
                <div class="detail-row"><span class="detail-key">신청 기한</span><span class="detail-val"><strong>${escapeHtml(item.deadline || '연중 상시')}</strong></span></div>
              </div>

              <div class="card-actions">
                <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="btn-apply">
                  <span>공식 조회·신청 페이지</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
                </a>
                <select class="status-select" aria-label="지원금 상태" data-action="hub-status" data-section="gov24" data-id="${escapeHtml(item.id)}">
                  <option value="unchecked" ${st === 'unchecked' ? 'selected' : ''}>미확인</option>
                  <option value="eligible" ${st === 'eligible' ? 'selected' : ''}>대상 해당</option>
                  <option value="applied" ${st === 'applied' ? 'selected' : ''}>신청 완료</option>
                  <option value="received" ${st === 'received' ? 'selected' : ''}>수급·이용 중</option>
                  <option value="ineligible" ${st === 'ineligible' ? 'selected' : ''}>비대상</option>
                </select>
              </div>
              ${item.isCustom ? renderCustomDeleteHtml('gov24', item.id) : ''}
            </article>
          `;
        })
        .join('');
    }

    return { total: all.length, unchecked, eligible, activeDone };
  }

  /* ==========================================
     HIDDEN MONEY VIEW
     ========================================== */
  function mergeRefundSources() {
    const sources = Array.isArray(state.hubBase.refundSources) ? state.hubBase.refundSources : [];
    const savedMap = new Map(state.money.refunds.map((r) => [r.id, r]));
    state.money.refunds = sources.map((src) => {
      const saved = savedMap.get(src.id);
      return {
        ...src,
        checked: Boolean(saved?.checked),
        amount: Number(saved?.amount) || 0,
      };
    });
  }

  function getThreeMonthsLaterStr() {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().slice(0, 10);
  }

  function renderMoneyView() {
    const totals = computeMoneyTotals();

    ['recurring', 'refunds', 'insurance', 'summary'].forEach((sub) => {
      const panel = document.getElementById(`money-panel-${sub}`);
      if (panel) panel.hidden = state.moneySubTab !== sub;
    });
    els.moneySubTabs.querySelectorAll('[data-money-tab]').forEach((btn) => {
      const active = btn.dataset.moneyTab === state.moneySubTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    els.recCountText.textContent = `${state.money.recurring.length}건`;
    if (state.money.recurring.length === 0) {
      els.recurringList.innerHTML =
        '<div class="money-row-card"><span class="money-row-sub">등록된 고정지출이 없습니다. 위 입력칸에 정기결제·통신 부가서비스를 추가해 보세요.</span></div>';
    } else {
      els.recurringList.innerHTML = state.money.recurring
        .map((item) => {
          const isDel = state.moneyPendingDeleteId === item.id;
          return `
            <div class="money-row-card">
              <div class="money-row-main">
                <div class="money-row-title">[${escapeHtml(item.kind)}] ${escapeHtml(item.name)}</div>
                <div class="money-row-sub">월 ${fmtWon(item.amount)} (연 ${fmtWon(item.amount * 12)})</div>
              </div>
              <div class="money-row-actions">
                <select class="status-select" style="height:36px;" data-money-decision="${escapeHtml(item.id)}">
                  <option value="keep" ${item.decision === 'keep' ? 'selected' : ''}>유지</option>
                  <option value="check" ${item.decision === 'check' ? 'selected' : ''}>약정 확인</option>
                  <option value="cancel" ${item.decision === 'cancel' ? 'selected' : ''}>해지 예정</option>
                  <option value="canceled" ${item.decision === 'canceled' ? 'selected' : ''}>해지 완료</option>
                </select>
                ${
                  isDel
                    ? `<button type="button" class="btn-link-danger" data-money-action="confirm-del" data-id="${escapeHtml(item.id)}">삭제 확인</button>
                       <button type="button" class="btn-link-muted" data-money-action="cancel-del">취소</button>`
                    : `<button type="button" class="btn-link-muted" data-money-action="ask-del" data-id="${escapeHtml(item.id)}">삭제</button>`
                }
              </div>
            </div>
          `;
        })
        .join('');
    }

    els.refundList.innerHTML = state.money.refunds
      .map(
        (r) => `
          <div class="money-row-card">
            <label class="money-row-main" style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;">
              <input type="checkbox" data-refund-check="${escapeHtml(r.id)}" ${r.checked ? 'checked' : ''} style="margin-top:3px;accent-color:var(--accent-primary);" />
              <div>
                <div class="money-row-title ${r.checked ? 'is-checked' : ''}">${escapeHtml(r.title)}</div>
                <div class="money-row-sub">${escapeHtml(r.where)}</div>
              </div>
            </label>
            <div class="money-row-actions">
              <input
                type="number"
                min="0"
                step="100"
                value="${r.amount || ''}"
                placeholder="회수액(원)"
                data-refund-amount="${escapeHtml(r.id)}"
                class="amount-input"
              />
              ${
                r.url
                  ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" class="btn-secondary-sm">조회 ↗</a>`
                  : ''
              }
            </div>
          </div>
        `
      )
      .join('');

    const nextDate = getThreeMonthsLaterStr();
    els.nextReviewBadge.textContent = `3개월 뒤 재점검: ${nextDate}`;
    const rows = [];
    state.money.recurring
      .filter((i) => i.decision !== 'keep')
      .forEach((item) => {
        rows.push({
          name: `[${item.kind}] ${item.name}`,
          monthly: item.decision === 'check' ? '—' : fmtWon(item.amount),
          onetime: '—',
          status:
            item.decision === 'canceled'
              ? '해지 완료'
              : item.decision === 'cancel'
              ? '해지 예정'
              : '약정·할인 확인',
          next: nextDate,
        });
      });
    state.money.refunds
      .filter((r) => r.checked || r.amount > 0)
      .forEach((r) => {
        rows.push({
          name: r.title,
          monthly: '—',
          onetime: fmtWon(r.amount),
          status: r.checked ? '조회 완료' : '금액 기록됨',
          next: '—',
        });
      });
    if (state.money.insuranceEstimate > 0) {
      rows.push({
        name: `보험 청구 (${state.money.insuranceNote || '3년 시효 내'})`,
        monthly: '—',
        onetime: `약 ${fmtWon(state.money.insuranceEstimate)}`,
        status: '서류 준비·접수 대기',
        next: '입금 확인 시까지',
      });
    }

    if (rows.length === 0) {
      els.summaryTableBody.innerHTML =
        '<tr><td colspan="5" class="empty-cell">아직 집계된 절감·회수 항목이 없습니다. 앞 단계 탭에서 항목을 추가하거나 금액을 입력해 보세요.</td></tr>';
    } else {
      els.summaryTableBody.innerHTML = rows
        .map(
          (row) => `
            <tr>
              <td><strong>${escapeHtml(row.name)}</strong></td>
              <td class="num">${escapeHtml(row.monthly)}</td>
              <td class="num">${escapeHtml(row.onetime)}</td>
              <td>${escapeHtml(row.status)}</td>
              <td>${escapeHtml(row.next)}</td>
            </tr>
          `
        )
        .join('');
    }

    return totals;
  }

  function updateInsuranceCalc() {
    const dateVal = els.insDate.value;
    const cost = Number(els.insCost.value) || 0;
    const rate = Number(els.insDeductible.value) || 0.25;

    if (!dateVal) {
      state.latestInsCalc = { valid: false, payout: 0, note: '' };
      els.insResultBox.textContent = '사고일과 비용을 입력하면 청구 시효 잔여일과 예상 회수액을 계산합니다.';
      return;
    }

    const accident = new Date(`${dateVal}T00:00:00+09:00`);
    const expiry = new Date(accident);
    expiry.setFullYear(expiry.getFullYear() + 3);
    const remainingDays = Math.floor((expiry - new Date()) / 86400000);
    const deductibleAmt = Math.round(cost * rate);
    const expectedPayout = Math.max(0, cost - deductibleAmt);

    if (remainingDays < 0) {
      state.latestInsCalc = { valid: false, payout: 0, note: '' };
      els.insResultBox.innerHTML = `
        <div class="ins-result-expired">소멸시효 3년 경과 (${expiry.toISOString().slice(0, 10)} 만료)</div>
        <div>일반 청구권 시효(3년)가 지났습니다. 약관상 예외 사유가 있는지 보험사에 별도 확인이 필요합니다.</div>
      `;
    } else {
      state.latestInsCalc = { valid: true, payout: expectedPayout, note: `${dateVal} 건` };
      els.insResultBox.innerHTML = `
        <div class="ins-result-ok">청구 가능 기간 내 — 시효 만료(${expiry.toISOString().slice(0, 10)})까지 ${remainingDays}일 남음</div>
        <div>총 비용 ${fmtWon(cost)} − 예상 자기부담금 ${fmtWon(deductibleAmt)} = <strong>예상 회수액 약 ${fmtWon(expectedPayout)}</strong></div>
      `;
    }
  }

  function exportMoneyCsv() {
    const lines = [['구분', '항목명', '월 금액(원)', '1회 회수액(원)', '상태']];
    state.money.recurring.forEach((i) => {
      lines.push([i.kind, i.name, String(i.amount), '0', i.decision]);
    });
    state.money.refunds.forEach((r) => {
      lines.push(['미환급금·포인트', r.title, '0', String(r.amount || 0), r.checked ? '조회완료' : '미조회']);
    });
    if (state.money.insuranceEstimate > 0) {
      lines.push(['보험청구', state.money.insuranceNote || '보험 청구 예상', '0', String(state.money.insuranceEstimate), '접수대기']);
    }
    const csv =
      '\uFEFF' +
      lines
        .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hidden-money-check.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('놓친 돈 점검 CSV 파일을 다운로드했습니다.');
  }

  /* ==========================================
     MASTER RENDER & SECTION SWITCHING
     ========================================== */
  function getDeadlineItems(enriched, todayKst) {
    const events = enriched.filter((event) => !event.isApplied).map((event) => ({
      id: event.id,
      section: event.qaList?.length ? 'quizzes' : 'events',
      title: event.title,
      label: event.qaList?.length ? '퀴즈' : '경품',
      deadline: event.deadline,
      days: event.diffDays,
    }));
    const deadlineSections = { trials: '무료 체험단', gov24: '지원금', attend: '출석체크' };
    const hubItems = Object.entries(deadlineSections).flatMap(([section, label]) =>
      getMergedHubList(section).map((item) => ({
        id: item.id,
        section,
        title: item.title,
        label,
        deadline: item.deadline,
        days: diffDaysFromKstToday(item.deadline, todayKst),
      }))
    );
    return [...events, ...hubItems]
      .filter((item) => Number.isFinite(item.days) && item.days >= 0)
      .sort((a, b) => a.days - b.days);
  }

  function renderDeadlineOverview(items) {
    if (state.activeSection !== 'all') return;
    els.deadlineHeading.textContent = state.todayDeadlineOnly ? '오늘 마감 일정' : '다가오는 마감 일정';
    els.clearTodayDeadlineBtn.hidden = !state.todayDeadlineOnly;
    els.retryDashboardBtn.hidden = state.hasLoadedData || !state.dataLoadFailed;
    els.deadlineLoadStatus.hidden = state.hasLoadedData;
    els.deadlineLoadStatus.textContent = state.dataLoadFailed
      ? '일정을 불러오지 못했습니다.'
      : '일정을 불러오는 중입니다.';
    if (!state.hasLoadedData) return;

    const matchingItems = state.todayDeadlineOnly ? items.filter((item) => item.days === 0) : items;
    const canExpand = !state.todayDeadlineOnly && matchingItems.length > OVERVIEW_ITEM_LIMIT;
    const isExpanded = canExpand && state.showAllDeadlineGroups;
    const visibleItems = canExpand && !isExpanded ? matchingItems.slice(0, OVERVIEW_ITEM_LIMIT) : matchingItems;
    const groups = new Map();
    visibleItems.forEach((item) => {
      if (!groups.has(item.deadline)) groups.set(item.deadline, []);
      groups.get(item.deadline).push(item);
    });

    els.toggleDeadlinesBtn.hidden = !canExpand;
    els.toggleDeadlinesBtn.setAttribute('aria-expanded', String(isExpanded));
    els.toggleDeadlinesBtn.textContent = isExpanded ? '가까운 일정만 보기' : `전체 일정 ${matchingItems.length}건 보기`;

    if (groups.size === 0) {
      els.deadlineGroups.innerHTML = `<p class="deadline-empty">${state.todayDeadlineOnly ? '오늘 마감하는 일정이 없습니다.' : '예정된 마감 일정이 없습니다.'}</p>`;
      return;
    }

    els.deadlineGroups.innerHTML = [...groups].map(([deadline, items]) => {
      const badge = getDdayBadgeInfo(items[0].days);
      const rows = items.map((item) => `
        <li>
          <button type="button" class="deadline-entry" data-deadline-section="${item.section}" data-deadline-item="${escapeHtml(item.id)}">
            <span class="deadline-category">${escapeHtml(item.label)}</span>
            <span class="deadline-entry-title">${escapeHtml(item.title)}</span>
            <span class="dashboard-chevron" aria-hidden="true">›</span>
          </button>
        </li>`).join('');
      return `
        <div class="deadline-group">
          <h3><time datetime="${deadline}">${formatKoreanShortDate(deadline)}</time>
            <span class="dday-badge ${badge.className}">${items[0].days === 0 ? '오늘 마감' : badge.text}</span></h3>
          <ul>${rows}</ul>
        </div>`;
    }).join('');
  }

  function renderSavedList(todayKst) {
    if (state.activeSection !== 'saved') return;
    const entries = Object.entries(state.bookmarks).map(([key, snapshot]) => {
      const item = findBookmarkedItem(key) || snapshot;
      return { ...item, key, days: diffDaysFromKstToday(item.deadline, todayKst) };
    }).sort((a, b) => compareDeadlineDays(a.days, b.days));

    els.savedList.innerHTML = entries.length ? entries.map((item) => {
      const badge = getDdayBadgeInfo(item.days);
      const [section, id] = item.key.split(':');
      return `
        <article class="event-card">
          <div class="card-heading-row">
            <h3 class="card-title">${escapeHtml(item.title)}</h3>
            ${bookmarkButton(section, id)}
          </div>
          <div class="card-dates">
            <span class="dday-badge ${badge.className}">${badge.text}</span>
            <span class="date-item">${escapeHtml(formatKoreanShortDate(item.deadline))}</span>
          </div>
          ${/^https?:\/\//i.test(item.url || '') ? `<a class="source-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">공식 링크 ↗</a>` : ''}
        </article>`;
    }).join('') : '<p class="empty-state">관심 있는 항목에서 별을 눌러 여기에 저장하세요.</p>';
  }

  function findBookmarkedItem(key) {
    const [section, id] = key.split(':');
    if (section === 'events') {
      const item = state.events.find((event) => event.id === id);
      return item && { title: item.title, deadline: item.deadline, url: item.applyUrl };
    }
    const item = getMergedHubList(section).find((entry) => entry.id === id);
    return item && { title: item.title, deadline: item.deadline, url: item.url };
  }

  function renderAll() {
    const todayKst = getKstTodayString();
    els.kstDateBadge.textContent = formatKstHeaderDate();

    const showAll = state.activeSection === 'all';
    els.homeDashboard.hidden = !showAll;
    SECTION_IDS.forEach((sec) => {
      const view = document.getElementById(`view-${sec}`);
      if (view) view.hidden = sec !== state.activeSection;
    });

    VALID_SECTIONS.forEach((sec) => {
      const tab = document.getElementById(`sec-${sec}`);
      if (tab) {
        const active = sec === state.activeSection;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      }
    });

    const enriched = enrichEvents(state.events, todayKst);
    personalBoards.updateEvents(enriched, todayKst);
    const deadlineItems = getDeadlineItems(enriched, todayKst);
    renderDeadlineOverview(deadlineItems);
    renderSavedList(todayKst);
    const quizStats = renderVerifiedQuizzesSection(enriched);
    const trialsStats = renderTrialsView(todayKst);
    const govStats = renderGov24View(todayKst);
    const attendStats = renderAttendView(todayKst);
    const eventStats = renderEventsView(enriched);
    const moneyTotals = renderMoneyView();
    els.todayOverview.querySelectorAll('button').forEach((button) => { button.disabled = !state.hasLoadedData; });
    if (state.hasLoadedData) {
      els.todayDeadlineCount.textContent = `${deadlineItems.filter((item) => item.days === 0).length}건`;
      els.todayAttendCount.textContent = `${attendStats.pendingToday}건`;
      els.todayUnappliedCount.textContent = `${eventStats.unapplied}건`;
      els.homeQuizzesCount.textContent = `미응모 ${quizStats.unapplied}건`;
      els.homeEventsCount.textContent = `미응모 ${eventStats.unapplied}건`;
      els.homeTrialsCount.textContent = `등록 ${trialsStats.total}건`;
      els.homeGovCount.textContent = `등록 ${govStats.total}건`;
      els.homeAttendCount.textContent = `오늘 ${attendStats.doneToday} / ${attendStats.total} 완료`;
    }
    document.querySelector('[data-today-action="deadline"]').setAttribute('aria-pressed', String(state.todayDeadlineOnly));
    els.summaryBar.hidden = !['trials', 'gov24', 'attend', 'events', 'money'].includes(state.activeSection);
    document.querySelectorAll('.mobile-nav [data-navigate]').forEach((button) => {
      const current = button.dataset.navigate === state.activeSection;
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    els.mobileMoreBtn.classList.toggle('is-current', !['all', 'quizzes', 'events'].includes(state.activeSection));

    document.getElementById('secCount-quizzes').textContent = String(quizStats.total);
    document.getElementById('secCount-trials').textContent = String(trialsStats.total);
    document.getElementById('secCount-gov24').textContent = String(govStats.total);
    document.getElementById('secCount-attend').textContent = `${attendStats.doneToday}/${attendStats.total}`;
    document.getElementById('secCount-events').textContent = String(eventStats.active);
    document.getElementById('secCount-money').textContent = fmtShortWon(
      moneyTotals.yearlySaved + moneyTotals.onetimeTotal
    );

    if (state.activeSection === 'trials') {
      setKpiBar([
        { label: '전체 체험단', value: `${trialsStats.total}건`, jump: 'trials' },
        { label: '미신청', value: `${trialsStats.unapplied}건`, tone: 'is-accent', jump: 'trials' },
        { label: '발표·후기 대기', value: `${trialsStats.waiting}건`, tone: trialsStats.waiting > 0 ? 'is-urgent' : '', jump: 'trials' },
        { label: '후기 완료', value: `${trialsStats.done}건`, tone: 'is-done', jump: 'trials' },
      ]);
    } else if (state.activeSection === 'gov24') {
      setKpiBar([
        { label: '등록 지원금', value: `${govStats.total}건`, jump: 'gov24' },
        { label: '미확인', value: `${govStats.unchecked}건`, jump: 'gov24' },
        { label: '대상 해당', value: `${govStats.eligible}건`, tone: 'is-accent', jump: 'gov24' },
        { label: '신청·수급', value: `${govStats.activeDone}건`, tone: 'is-done', jump: 'gov24' },
      ]);
    } else if (state.activeSection === 'attend') {
      setKpiBar([
        { label: '오늘 출석', value: `${attendStats.doneToday}/${attendStats.total}`, tone: 'is-done', jump: 'attend' },
        { label: '오늘 미출석', value: `${attendStats.total - attendStats.doneToday}건`, tone: attendStats.total - attendStats.doneToday > 0 ? 'is-urgent' : '', jump: 'attend' },
        { label: `${Number(todayKst.slice(5, 7))}월 누적`, value: `${attendStats.totalMonthChecks}일`, tone: 'is-accent', jump: 'attend' },
        { label: '목표 달성', value: `${attendStats.goalReached}건`, tone: 'is-done', jump: 'attend' },
      ]);
    } else if (state.activeSection === 'events') {
      setKpiBar([
        { label: '진행 중', value: `${eventStats.active}건`, jump: 'events' },
        { label: '마감 임박 (D-3)', value: `${eventStats.urgent}건`, tone: 'is-urgent', jump: 'events' },
        { label: '미응모', value: `${eventStats.unapplied}건`, tone: 'is-accent', jump: 'events' },
        { label: '응모 완료', value: `${eventStats.applied}건`, tone: 'is-done', jump: 'events' },
      ]);
    } else if (state.activeSection === 'money') {
      setKpiBar([
        { label: '월 절감 예상', value: fmtShortWon(moneyTotals.monthlySaved), tone: 'is-done', jump: 'money' },
        { label: '연간 절감', value: fmtShortWon(moneyTotals.yearlySaved), jump: 'money' },
        { label: '1회 회수', value: fmtShortWon(moneyTotals.onetimeTotal), tone: 'is-accent', jump: 'money' },
        { label: '완료 항목', value: `${moneyTotals.checkedCount}건`, tone: 'is-done', jump: 'money' },
      ]);
    }
  }

  function getMenuHistoryIndex() {
    return history.state?.eventFinderMenuIndex ?? 0;
  }

  let latestMenuHistoryIndex = getMenuHistoryIndex();

  function switchSection(section, updateHash = true) {
    if (!VALID_SECTIONS.includes(section)) return;
    if (section !== state.activeSection) {
      if (section === 'events') resetEventFilters();
      if (section === 'quizzes') {
        state.hubFilters.quizzes = true;
        els.quizzesOnlyPending.checked = true;
      }
    }
    if (section !== 'all') state.todayDeadlineOnly = false;
    state.activeSection = section;
    if (updateHash) {
      const targetHash = section === 'all' ? '' : `#${section}`;
      if (window.location.hash !== targetHash) {
        latestMenuHistoryIndex = getMenuHistoryIndex() + 1;
        history.pushState({ eventFinderMenuIndex: latestMenuHistoryIndex }, '', targetHash || window.location.pathname + window.location.search);
      }
    }
    renderAll();
  }

  function toggleApplied(eventId) {
    if (appliedRecords.busy) {
      showToast('기기 연결이 끝난 뒤 다시 시도해 주세요.');
      return;
    }
    const prev = appliedRecords.has(eventId);
    appliedRecords.set(eventId, !prev);
    showToast(prev ? '응모 완료 체크를 해제했어요.' : '응모 완료로 체크했어요.', {
      eventId,
      previousState: prev,
    });
  }

  function renderSyncUi() {
    const code = appliedRecords.code;
    els.syncStatus.textContent = appliedRecords.status;
    els.syncSetup.hidden = Boolean(code);
    els.syncConnected.hidden = !code;
    els.createSyncBtn.disabled = appliedRecords.busy;
    els.joinSyncForm.querySelector('button').disabled = appliedRecords.busy;
  }

  function setEventTab(tab) {
    state.activeTab = tab;
    els.filterTabs.querySelectorAll('[data-tab]').forEach((el) => {
      const active = el.dataset.tab === tab;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', String(active));
    });
  }

  function clearEventSearch() {
    state.searchQuery = '';
    els.searchInput.value = '';
    els.searchClearBtn.hidden = true;
  }

  function resetEventFilters(tab = DEFAULT_EVENT_TAB) {
    setEventTab(tab);
    clearEventSearch();
    state.showExpired = false;
  }

  function openDeadlineItem(section, id) {
    if (section !== 'events' && section !== 'quizzes') {
      const filters = {
        trials: els.trialsOnlyPending,
        gov24: els.govOnlyPending,
        attend: els.attendOnlyPending,
      };
      if (!filters[section]) return;
      state.hubFilters[section] = false;
      filters[section].checked = false;
    }
    switchSection(section);
    const attribute = section === 'quizzes' || section === 'events' ? 'data-event-id' : 'data-hub-id';
    const card = document.getElementById(`view-${section}`).querySelector(`[${attribute}="${CSS.escape(id)}"]`);
    if (!card) {
      window.scrollTo(0, 0);
      return;
    }
    card.tabIndex = -1;
    card.scrollIntoView({ block: 'start' });
    card.focus({ preventScroll: true });
  }

  function bindEvents() {
    els.refreshBtn.addEventListener('click', () => refreshBoard());
    els.retryDashboardBtn.addEventListener('click', () => refreshBoard());
    els.toggleDeadlinesBtn.addEventListener('click', () => {
      state.showAllDeadlineGroups = !state.showAllDeadlineGroups;
      renderAll();
      if (!state.showAllDeadlineGroups) {
        els.deadlineOverview.scrollIntoView({ block: 'start' });
        els.deadlineHeading.focus({ preventScroll: true });
      }
    });
    els.clearTodayDeadlineBtn.addEventListener('click', () => {
      state.todayDeadlineOnly = false;
      renderAll();
      els.deadlineHeading.focus({ preventScroll: true });
    });
    els.deadlineGroups.addEventListener('click', (event) => {
      const item = event.target.closest('[data-deadline-item]');
      if (item) openDeadlineItem(item.dataset.deadlineSection, item.dataset.deadlineItem);
    });
    els.todayOverview.addEventListener('click', (event) => {
      const action = event.target.closest('[data-today-action]')?.dataset.todayAction;
      if (action === 'deadline') {
        state.todayDeadlineOnly = !state.todayDeadlineOnly;
        renderAll();
        els.deadlineOverview.scrollIntoView({ block: 'start' });
        els.deadlineHeading.focus({ preventScroll: true });
      } else if (action === 'attend') {
        state.hubFilters.attend = true;
        els.attendOnlyPending.checked = true;
        switchSection('attend');
        window.scrollTo(0, 0);
      } else if (action === 'unapplied') {
        switchSection('events');
        window.scrollTo(0, 0);
      }
    });
    document.addEventListener('toggle', (event) => {
      const key = event.target.dataset?.detailsKey;
      if (!key) return;
      if (event.target.open) state.openCardDetails.add(key);
      else state.openCardDetails.delete(key);
    }, true);
    document.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-close-dialog')) {
        button.closest('dialog')?.close();
      } else if (button.dataset.openDialog) {
        button.closest('dialog')?.close();
        document.getElementById(button.dataset.openDialog)?.showModal();
        if (button.dataset.openDialog === 'syncDialog') appliedRecords.sync();
      } else if (button.dataset.navigate) {
        button.closest('dialog')?.close();
        switchSection(button.dataset.navigate);
        window.scrollTo(0, 0);
      } else if (button.dataset.bookmark) {
        const key = button.dataset.bookmark;
        if (Object.hasOwn(state.bookmarks, key)) {
          delete state.bookmarks[key];
          showToast('저장 목록에서 삭제했습니다.');
        } else {
          const item = findBookmarkedItem(key);
          if (!item) return;
          state.bookmarks[key] = item;
          showToast('저장한 항목에 추가했습니다.');
        }
        saveJson(STORAGE_BOOKMARKS_KEY, state.bookmarks);
        renderAll();
        const replacement = [...document.querySelectorAll('[data-bookmark]')]
          .find((item) => item.dataset.bookmark === key && !item.closest('[hidden]'));
        replacement?.focus({ preventScroll: true });
      }
    });
    els.createSyncBtn.addEventListener('click', () => appliedRecords.connect());
    els.joinSyncForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await appliedRecords.connect(els.joinSyncCode.value.trim());
      if (appliedRecords.code) els.joinSyncCode.value = '';
    });
    els.copySyncBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(appliedRecords.code);
        els.syncStatus.textContent = '코드를 복사했습니다.';
      } catch {
        els.syncStatus.textContent = '복사할 코드: ' + appliedRecords.code;
      }
    });
    els.disconnectSyncBtn.addEventListener('click', () => appliedRecords.disconnect());
    document.getElementById('syncDialog').addEventListener('close', renderSyncUi);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) appliedRecords.sync();
    });
    window.addEventListener('online', () => appliedRecords.sync(true));
    window.addEventListener('pageshow', () => appliedRecords.sync());
    renderSyncUi();
    bindPullToRefresh();
    bindSwipeHistoryNavigation();

    els.sectionTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-section]');
      if (!btn) return;
      switchSection(btn.dataset.section);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    els.summaryBar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jump-section]');
      if (!btn) return;
      const target = btn.getAttribute('data-jump-section');
      document.getElementById(`view-${target}`)?.scrollIntoView({ block: 'start' });
    });

    const restoreSectionFromHistory = () => {
      latestMenuHistoryIndex = Math.max(latestMenuHistoryIndex, getMenuHistoryIndex());
      const next = getInitialSection();
      if (next !== state.activeSection) switchSection(next, false);
    };
    window.addEventListener('popstate', restoreSectionFromHistory);
    window.addEventListener('hashchange', restoreSectionFromHistory);

    els.toggleTrialsTableBtn.addEventListener('click', () => {
      state.showTrialsTable = !state.showTrialsTable;
      renderAll();
    });

    els.filterTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      const tab = btn.dataset.tab;
      if (tab === state.activeTab) return;
      setEventTab(tab);
      renderAll();
    });

    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      els.searchClearBtn.hidden = state.searchQuery.length === 0;
      renderAll();
    });

    els.searchClearBtn.addEventListener('click', () => {
      clearEventSearch();
      els.searchInput.focus();
      renderAll();
    });

    els.resetFiltersBtn.addEventListener('click', () => {
      if (state.dataLoadFailed && !state.hasLoadedData) {
        refreshBoard();
        return;
      }
      resetEventFilters(els.resetFiltersBtn.dataset.tab);
      renderAll();
    });

    els.toggleExpiredBtn.addEventListener('click', () => {
      state.showExpired = !state.showExpired;
      renderAll();
    });

    els.toastUndoBtn.addEventListener('click', () => {
      if (!state.lastAction) return;
      const { eventId, previousState } = state.lastAction;
      if (appliedRecords.busy) return;
      appliedRecords.set(eventId, previousState);
      els.toast.hidden = true;
      state.lastAction = null;
    });

    els.quizzesOnlyPending.addEventListener('change', (e) => {
      state.hubFilters.quizzes = e.target.checked;
      renderAll();
    });
    els.attendOnlyPending.addEventListener('change', (e) => {
      state.hubFilters.attend = e.target.checked;
      renderAll();
    });
    els.trialsOnlyPending.addEventListener('change', (e) => {
      state.hubFilters.trials = e.target.checked;
      renderAll();
    });
    els.govOnlyPending.addEventListener('change', (e) => {
      state.hubFilters.gov24 = e.target.checked;
      renderAll();
    });

    // Global delegated clicks for Event Cards, Quiz Guides, Attend, Trials, Gov24
    document.addEventListener('click', (e) => {
      const openAdd = e.target.closest('[data-open-add]');
      if (openAdd) {
        const sec = openAdd.dataset.openAdd;
        state.openAddForm[sec] = !state.openAddForm[sec];
        renderAll();
        return;
      }
      const closeAdd = e.target.closest('[data-close-add]');
      if (closeAdd) {
        state.openAddForm[closeAdd.dataset.closeAdd] = false;
        renderAll();
        return;
      }

      const act = e.target.closest('[data-action]');
      if (!act) return;
      const action = act.dataset.action;
      const id = act.dataset.id;
      const todayKst = getKstTodayString();

      if (action === 'toggle-apply') {
        toggleApplied(id);
      } else if (action === 'toggle-quiz-guide') {
        const key = act.dataset.key;
        const currentlyExpanded = act.getAttribute('aria-expanded') === 'true';
        state.openQuizGuides[key] = !currentlyExpanded;
        renderAll();
      } else if (action === 'copy-answer') {
        copyToClipboard(act.dataset.copy || '');
      } else if (action === 'toggle-attend') {
        state.hubUser.attend = state.hubUser.attend || {};
        const cur = state.hubUser.attend[id] || {};
        const dates = Array.isArray(cur.checkedDates) ? [...cur.checkedDates] : [];
        const has = dates.includes(todayKst);
        cur.checkedDates = has ? dates.filter((d) => d !== todayKst) : [...dates, todayKst];
        state.hubUser.attend[id] = cur;
        saveHubUser();
        renderAll();
        showToast(has ? '오늘 출석 체크를 해제했습니다.' : `오늘(${todayKst}) 출석을 기록했습니다.`);
      } else if (action === 'adjust-attend') {
        const delta = Number(act.dataset.delta || 0);
        state.hubUser.attend = state.hubUser.attend || {};
        const cur = state.hubUser.attend[id] || {};
        const monthChecks = (cur.checkedDates || []).filter((d) => d.startsWith(todayKst.slice(0, 7))).length;
        cur.manualBonusDays = Math.max(-monthChecks, (Number(cur.manualBonusDays) || 0) + delta);
        state.hubUser.attend[id] = cur;
        saveHubUser();
        renderAll();
      } else if (action === 'ask-hub-del') {
        state.confirmDeleteId = id;
        renderAll();
      } else if (action === 'cancel-hub-del') {
        state.confirmDeleteId = null;
        renderAll();
      } else if (action === 'confirm-hub-del') {
        const sec = act.dataset.section;
        if (state.hubUser.custom?.[sec]) {
          state.hubUser.custom[sec] = state.hubUser.custom[sec].filter((i) => i.id !== id);
        }
        if (state.hubUser[sec]?.[id]) delete state.hubUser[sec][id];
        state.confirmDeleteId = null;
        saveHubUser();
        renderAll();
        showToast('항목을 삭제했습니다.');
      }
    });

    document.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-action="hub-status"]');
      if (sel) {
        const sec = sel.dataset.section;
        const id = sel.dataset.id;
        state.hubUser[sec] = state.hubUser[sec] || {};
        state.hubUser[sec][id] = { ...(state.hubUser[sec][id] || {}), status: sel.value };
        saveHubUser();
        renderAll();
        showToast('진행 상태가 저장되었습니다.');
      }
    });

    document.addEventListener('input', (e) => {
      const memo = e.target.closest('[data-action="hub-memo"]');
      if (memo) {
        const sec = memo.dataset.section;
        const id = memo.dataset.id;
        state.hubUser[sec] = state.hubUser[sec] || {};
        state.hubUser[sec][id] = { ...(state.hubUser[sec][id] || {}), memo: memo.value };
        saveHubUser();
      }
    });

    document.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-add-form]');
      if (!form) return;
      e.preventDefault();
      const sec = form.dataset.addForm;
      const fd = new FormData(form);
      const org = String(fd.get('org') || '').trim();
      const title = String(fd.get('title') || '').trim();
      const deadline = String(fd.get('deadline') || '').trim();
      const benefit = String(fd.get('benefit') || '').trim();
      const url = String(fd.get('url') || '').trim();
      const note = String(fd.get('note') || '').trim();
      if (!org || !title || !url) return;

      const id = `custom-${Date.now()}`;
      state.hubUser.custom = state.hubUser.custom || { attend: [], trials: [], gov24: [] };
      state.hubUser.custom[sec] = state.hubUser.custom[sec] || [];

      if (sec === 'attend') {
        state.hubUser.custom.attend.unshift({
          id,
          org,
          title,
          cost: '0원 (무료)',
          eligibility: note || '공식 링크 참조',
          deadline,
          submission: '출석 체크',
          benefit: benefit || '출석 혜택',
          targetDays: 10,
          url,
        });
      } else if (sec === 'trials') {
        state.hubUser.custom.trials.unshift({
          id,
          org,
          title,
          cost: benefit || '0원 (무료)',
          eligibility: '공식 공고 참조',
          deadline,
          announceDate: '공고 참조',
          applyFields: note || '공식 링크 참조',
          reviewFields: '선정 안내 참조',
          url,
        });
      } else if (sec === 'gov24') {
        state.hubUser.custom.gov24.unshift({
          id,
          org,
          title,
          benefit: benefit || '공식 공고 참조',
          eligibility: note || '공식 공고 참조',
          deadline,
          url,
        });
      }

      saveHubUser();
      form.reset();
      state.openAddForm[sec] = false;
      renderAll();
      showToast('새 항목을 추가했습니다.');
    });

    // Hidden Money events
    els.moneySubTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-money-tab]');
      if (!btn) return;
      state.moneySubTab = btn.dataset.moneyTab;
      renderMoneyView();
    });

    els.moneyExportCsvBtn.addEventListener('click', exportMoneyCsv);

    els.addRecurringForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = els.recName.value.trim();
      const amount = Number(els.recAmount.value) || 0;
      if (!name) return;
      state.money.recurring.push({
        id: `rec-${Date.now()}`,
        kind: els.recKind.value,
        name,
        amount,
        decision: 'cancel',
      });
      saveMoneyState();
      els.recName.value = '';
      els.recAmount.value = '';
      renderAll();
      showToast('고정지출 항목을 추가했습니다.');
    });

    els.recurringList.addEventListener('change', (e) => {
      const id = e.target.dataset.moneyDecision;
      if (!id) return;
      const item = state.money.recurring.find((i) => i.id === id);
      if (item) {
        item.decision = e.target.value;
        saveMoneyState();
        renderAll();
      }
    });

    els.recurringList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-money-action]');
      if (!btn) return;
      const act = btn.dataset.moneyAction;
      if (act === 'ask-del') {
        state.moneyPendingDeleteId = btn.dataset.id;
        renderMoneyView();
      } else if (act === 'cancel-del') {
        state.moneyPendingDeleteId = null;
        renderMoneyView();
      } else if (act === 'confirm-del') {
        state.money.recurring = state.money.recurring.filter((i) => i.id !== btn.dataset.id);
        state.moneyPendingDeleteId = null;
        saveMoneyState();
        renderAll();
      }
    });

    els.refundList.addEventListener('change', (e) => {
      const id = e.target.dataset.refundCheck;
      if (!id) return;
      const item = state.money.refunds.find((r) => r.id === id);
      if (item) {
        item.checked = e.target.checked;
        saveMoneyState();
        renderAll();
      }
    });

    els.refundList.addEventListener('input', (e) => {
      const id = e.target.dataset.refundAmount;
      if (!id) return;
      const item = state.money.refunds.find((r) => r.id === id);
      if (item) {
        item.amount = Number(e.target.value) || 0;
        saveMoneyState();
        renderAll();
      }
    });

    [els.insDate, els.insCost, els.insDeductible].forEach((el) => {
      el.addEventListener('input', updateInsuranceCalc);
      el.addEventListener('change', updateInsuranceCalc);
    });

    els.saveInsToSummaryBtn.addEventListener('click', () => {
      updateInsuranceCalc();
      state.money.insuranceEstimate = state.latestInsCalc.valid ? state.latestInsCalc.payout : 0;
      state.money.insuranceNote = state.latestInsCalc.note;
      saveMoneyState();
      renderAll();
      showToast('보험 예상 회수액을 6단계 요약표에 반영했습니다.');
    });
  }

  function bindPullToRefresh() {
    const touchScreen = window.matchMedia('(any-pointer: coarse)');
    let start = null;
    let distance = 0;

    function resetPull() {
      start = null;
      distance = 0;
      els.pullRefreshHint.hidden = true;
    }

    document.addEventListener('touchstart', (event) => {
      resetPull();
      if (!touchScreen.matches || window.scrollY > 0 || event.touches.length !== 1 || state.refreshing) return;
      if (event.target.closest?.('a, button, input, select, textarea, label, [contenteditable]')) return;
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
    }, { passive: true });

    document.addEventListener('touchmove', (event) => {
      if (!start) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== start.id || window.scrollY > 0 || state.refreshing) {
        resetPull();
        return;
      }
      const offsetY = touch.clientY - start.y;
      const offsetX = Math.abs(touch.clientX - start.x);
      if (distance === 0 && ((offsetX > 12 && offsetX >= offsetY) || offsetY < -8)) {
        resetPull();
        return;
      }
      if (distance === 0 && offsetY < 10) return;
      if (!event.cancelable) {
        resetPull();
        return;
      }

      event.preventDefault();
      distance = Math.max(0, offsetY);
      els.pullRefreshHint.hidden = distance < 10;
      els.pullRefreshHint.textContent = distance >= PULL_REFRESH_DISTANCE ? '놓으면 새로고침' : '아래로 당겨서 새로고침';
    }, { passive: false });

    document.addEventListener('touchend', () => {
      const shouldRefresh = start && distance >= PULL_REFRESH_DISTANCE;
      resetPull();
      if (shouldRefresh) refreshBoard();
    }, { passive: true });
    document.addEventListener('touchcancel', resetPull, { passive: true });
  }

  function bindSwipeHistoryNavigation() {
    const touchScreen = window.matchMedia('(any-pointer: coarse)');

    const ignoredTargetSelector =
      'a, button, input, select, textarea, label, summary, dialog, [contenteditable], .tabs-scroll, .section-nav-scroll, .table-scroll, .pb-chips';
    const edgeGuard = 24;
    const minSwipeDistance = 80;
    const maxSwipeDuration = 1000;
    let start = null;

    document.addEventListener('touchstart', (event) => {
      start = null;
      if (!touchScreen.matches || event.touches.length !== 1) return;

      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(ignoredTargetSelector)) return;

      const touch = event.touches[0];
      if (touch.clientX <= edgeGuard || touch.clientX >= window.innerWidth - edgeGuard) return;

      start = {
        x: touch.clientX,
        y: touch.clientY,
        time: performance.now(),
        identifier: touch.identifier,
        scrollY: window.scrollY,
      };
    }, { passive: true });

    document.addEventListener('touchmove', (event) => {
      if (!start) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== start.identifier) {
        start = null;
        return;
      }
      const dx = Math.abs(touch.clientX - start.x);
      const dy = Math.abs(touch.clientY - start.y);
      if (Math.abs(window.scrollY - start.scrollY) > 4 || (dy > 16 && dy >= dx)) start = null;
    }, { passive: true });

    document.addEventListener('touchend', (event) => {
      const origin = start;
      start = null;
      if (!origin) return;

      const touch = Array.from(event.changedTouches).find((item) => item.identifier === origin.identifier);
      if (!touch) return;

      const deltaX = touch.clientX - origin.x;
      const deltaY = touch.clientY - origin.y;
      if (
        Math.abs(deltaX) < minSwipeDistance ||
        Math.abs(deltaX) < Math.abs(deltaY) * 1.3 ||
        performance.now() - origin.time > maxSwipeDuration
      ) return;

      const index = getMenuHistoryIndex();
      if (deltaX > 0 && index > 0) history.back();
      if (deltaX < 0 && index < latestMenuHistoryIndex) history.forward();
    }, { passive: true });

    document.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  }

  let refreshStatusTimer;

  async function refreshBoard(initialLoad = false) {
    if (state.refreshing) return;
    state.refreshing = true;
    clearTimeout(refreshStatusTimer);
    els.refreshBtn.setAttribute('aria-disabled', 'true');
    els.refreshBtnLabel.textContent = '새로고침 중';
    if (!initialLoad) els.refreshStatus.textContent = '최신 데이터를 확인 중입니다.';
    const syncResult = appliedRecords.sync(!initialLoad);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const ts = Date.now();
      const options = { cache: 'no-store', signal: controller.signal };
      const [evPayload, hubPayload] = await Promise.all([EVENTS_URL, HUB_URL].map(async (url) => {
        const response = await fetch(`${url}?t=${ts}`, options);
        if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
        return response.json();
      }));
      if (!Array.isArray(evPayload?.events) || !hubPayload || typeof hubPayload !== 'object' || Array.isArray(hubPayload)) {
        throw new Error('Unexpected board data format');
      }
      state.events = evPayload.events;
      state.updatedAt = evPayload.updatedAt || null;
      state.hubBase = hubPayload;
      state.hasLoadedData = true;
      state.dataLoadFailed = false;
      mergeRefundSources();

      els.lastUpdatedText.textContent = `최근 업데이트: ${formatKstDateTime(state.updatedAt)}`;
      renderAll();
      const synced = await syncResult;
      if (!initialLoad) els.refreshStatus.textContent = synced ? '새로고침 완료' : '목록을 갱신했습니다. 응모 기록 동기화는 연결을 확인해 주세요.';
    } catch (err) {
      state.dataLoadFailed = true;
      if (!state.hasLoadedData) {
        els.lastUpdatedText.textContent = '데이터 업데이트 확인 실패';
        renderAll();
      }
      els.refreshStatus.textContent = '새로고침에 실패했습니다. 다시 시도해 주세요.';
      console.error('Failed to load board data:', err);
    } finally {
      clearTimeout(timeout);
      state.refreshing = false;
      els.refreshBtn.removeAttribute('aria-disabled');
      els.refreshBtnLabel.textContent = '새로고침';
      refreshStatusTimer = setTimeout(() => {
        els.refreshStatus.textContent = '';
      }, 4000);
    }
  }

  const personalBoards = mountPersonalBoards({
    refreshEvents: () => refreshBoard(),
    getSyncCode: () => appliedRecords.code,
  });
  bindEvents();
  renderAll();
  refreshBoard(true);
})();
