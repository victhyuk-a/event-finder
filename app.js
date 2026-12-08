(() => {
  'use strict';

  const STORAGE_KEY = 'eventFinder.applied.v1';
  const DATA_URL = 'data/events.json';
  const KST_TZ = 'Asia/Seoul';

  const CATEGORY_META = {
    survey: { label: '웹 설문', className: 'cat-survey' },
    youtube: { label: '유튜브 댓글', className: 'cat-youtube' },
    quiz: { label: '온라인 퀴즈', className: 'cat-quiz' },
  };

  const state = {
    events: [],
    updatedAt: null,
    activeTab: 'all',
    searchQuery: '',
    showExpired: false,
    appliedMap: loadAppliedMap(),
    toastTimer: null,
    lastAction: null,
  };

  const els = {
    kstDateBadge: document.getElementById('kstDateBadge'),
    statActive: document.getElementById('statActive'),
    statUrgent: document.getElementById('statUrgent'),
    statUnapplied: document.getElementById('statUnapplied'),
    statApplied: document.getElementById('statApplied'),
    searchInput: document.getElementById('searchInput'),
    searchClearBtn: document.getElementById('searchClearBtn'),
    filterTabs: document.getElementById('filterTabs'),
    resultMeta: document.getElementById('resultMeta'),
    eventList: document.getElementById('eventList'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyDesc: document.getElementById('emptyDesc'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    expiredToggleWrap: document.getElementById('expiredToggleWrap'),
    toggleExpiredBtn: document.getElementById('toggleExpiredBtn'),
    expiredCount: document.getElementById('expiredCount'),
    lastUpdatedText: document.getElementById('lastUpdatedText'),
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toastMessage'),
    toastUndoBtn: document.getElementById('toastUndoBtn'),
  };

  function loadAppliedMap() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveAppliedMap(map) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota / private mode failures gracefully
    }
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
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: KST_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt) + ' KST';
  }

  function diffDaysFromKstToday(dateStr, todayKstStr) {
    const [ty, tm, td] = todayKstStr.split('-').map(Number);
    const [dy, dm, dd] = dateStr.split('-').map(Number);
    const todayUtc = Date.UTC(ty, tm - 1, td);
    const targetUtc = Date.UTC(dy, dm - 1, dd);
    return Math.round((targetUtc - todayUtc) / 86400000);
  }

  function formatKoreanShortDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const weekday = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'UTC',
      weekday: 'short',
    }).format(new Date(Date.UTC(y, m - 1, d)));
    return `${m}.${d}(${weekday})`;
  }

  function getDdayBadgeInfo(diffDays) {
    if (diffDays < 0) {
      return { text: '마감', className: 'is-expired', isExpired: true };
    }
    if (diffDays === 0) {
      return { text: 'D-Day', className: 'is-today', isExpired: false };
    }
    if (diffDays <= 3) {
      return { text: `D-${diffDays}`, className: 'is-soon', isExpired: false };
    }
    if (diffDays <= 7) {
      return { text: `D-${diffDays}`, className: 'is-week', isExpired: false };
    }
    return { text: `D-${diffDays}`, className: 'is-normal', isExpired: false };
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function enrichEvents(rawEvents, todayKst) {
    return rawEvents
      .map((ev) => {
        const diffDays = diffDaysFromKstToday(ev.deadline, todayKst);
        const badge = getDdayBadgeInfo(diffDays);
        const applied = Boolean(state.appliedMap[ev.id]);
        return {
          ...ev,
          diffDays,
          ddayText: badge.text,
          ddayClass: badge.className,
          isExpired: badge.isExpired,
          isApplied: applied,
        };
      })
      .sort((a, b) => {
        if (a.isExpired !== b.isExpired) return a.isExpired ? 1 : -1;
        if (a.diffDays !== b.diffDays) return a.diffDays - b.diffDays;
        return a.title.localeCompare(b.title, 'ko');
      });
  }

  function matchesSearch(ev, query) {
    if (!query) return true;
    const catLabel = CATEGORY_META[ev.category]?.label || '';
    const haystack = [
      ev.title,
      ev.organizer,
      ev.organizerType,
      ev.prize,
      ev.summary,
      catLabel,
      ev.deadline,
    ]
      .join(' ')
      .toLowerCase();
    return query
      .split(/\s+/)
      .filter(Boolean)
      .every((term) => haystack.includes(term));
  }

  function matchesTab(ev, tab, includeExpired) {
    if (tab === 'applied') {
      return ev.isApplied;
    }
    if (!includeExpired && ev.isExpired) {
      return false;
    }
    switch (tab) {
      case 'all':
        return true;
      case 'unapplied':
        return !ev.isApplied;
      case 'survey':
      case 'youtube':
      case 'quiz':
        return ev.category === tab;
      default:
        return true;
    }
  }

  function updateStatsAndCounts(enriched) {
    const active = enriched.filter((e) => !e.isExpired);
    const expired = enriched.filter((e) => e.isExpired);
    const urgent = active.filter((e) => e.diffDays <= 3);
    const unapplied = active.filter((e) => !e.isApplied);
    const appliedAll = enriched.filter((e) => e.isApplied);

    els.statActive.textContent = String(active.length);
    els.statUrgent.textContent = String(urgent.length);
    els.statUnapplied.textContent = String(unapplied.length);
    els.statApplied.textContent = String(appliedAll.length);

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

    if (expired.length > 0 && state.activeTab !== 'applied') {
      els.expiredToggleWrap.hidden = false;
      els.expiredCount.textContent = String(expired.length);
      els.toggleExpiredBtn.setAttribute('aria-expanded', String(state.showExpired));
      els.toggleExpiredBtn.innerHTML = state.showExpired
        ? `마감된 이벤트 숨기기 (${expired.length})`
        : `마감된 이벤트 보기 (<span id="expiredCount">${expired.length}</span>)`;
    } else {
      els.expiredToggleWrap.hidden = true;
    }
  }

  function createCardHtml(ev) {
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
        <h2 class="card-title">${escapeHtml(ev.title)}</h2>

        <div class="card-prize">
          <span class="prize-label">경품</span>
          <span class="prize-text">${escapeHtml(ev.prize)}</span>
        </div>

        <p class="card-summary">${escapeHtml(ev.summary)}</p>

        <div class="card-dates">
          <span class="date-item">마감 <strong>${escapeHtml(formatKoreanShortDate(ev.deadline))}</strong></span>
          ${
            announceInfo
              ? `<span class="date-item">발표 <strong>${escapeHtml(announceInfo)}</strong></span>`
              : ''
          }
        </div>

        <div class="card-actions">
          <a
            href="${escapeHtml(ev.applyUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            class="btn-apply"
            id="apply-${escapeHtml(ev.id)}"
          >
            <span>${ev.isExpired ? '링크 확인' : '응모 바로가기'}</span>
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
            id="check-${escapeHtml(ev.id)}"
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

        ${
          showSourceRow
            ? `<div class="card-source-row">
                <span>공식 안내 페이지에서 세부 유의사항 확인</span>
                <a href="${escapeHtml(ev.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="source-link">
                  공식 공지 ↗
                </a>
              </div>`
            : ''
        }
      </article>
    `;
  }

  function render() {
    const todayKst = getKstTodayString();
    els.kstDateBadge.textContent = formatKstHeaderDate();

    const enriched = enrichEvents(state.events, todayKst);
    updateStatsAndCounts(enriched);

    const query = state.searchQuery.trim().toLowerCase();
    const filtered = enriched.filter(
      (ev) => matchesTab(ev, state.activeTab, state.showExpired) && matchesSearch(ev, query)
    );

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
      if (state.activeTab === 'applied' && !query) {
        els.emptyTitle.textContent = '아직 응모 완료로 체크한 이벤트가 없어요';
        els.emptyDesc.textContent = '이벤트 카드의 [응모 체크] 버튼을 누르면 이 브라우저에 자동 저장됩니다.';
        els.resetFiltersBtn.textContent = '전체 이벤트 보기';
      } else if (state.activeTab === 'unapplied' && !query && enriched.some((e) => !e.isExpired)) {
        els.emptyTitle.textContent = '진행 중인 모든 이벤트에 응모 완료했어요!';
        els.emptyDesc.textContent = '새로운 경품 이벤트가 등록되면 자동으로 표시됩니다.';
        els.resetFiltersBtn.textContent = '전체 이벤트 보기';
      } else {
        els.emptyTitle.textContent = '조건에 맞는 이벤트가 없습니다';
        els.emptyDesc.textContent = '검색어를 지우거나 다른 탭을 선택해 보세요.';
        els.resetFiltersBtn.textContent = '필터 초기화';
      }
      return;
    }

    els.emptyState.hidden = true;
    els.eventList.innerHTML = filtered.map(createCardHtml).join('');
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
    }, 3400);
  }

  function toggleApplied(eventId) {
    const prev = Boolean(state.appliedMap[eventId]);
    if (prev) {
      delete state.appliedMap[eventId];
    } else {
      state.appliedMap[eventId] = { appliedAt: new Date().toISOString() };
    }
    saveAppliedMap(state.appliedMap);
    render();
    showToast(prev ? '응모 완료 체크를 해제했어요.' : '응모 완료로 저장했어요.', {
      eventId,
      previousState: prev,
    });
  }

  function bindEvents() {
    els.filterTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      const tab = btn.dataset.tab;
      if (tab === state.activeTab) return;

      state.activeTab = tab;
      els.filterTabs.querySelectorAll('[data-tab]').forEach((el) => {
        const active = el.dataset.tab === tab;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', String(active));
      });
      render();
    });

    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      els.searchClearBtn.hidden = state.searchQuery.length === 0;
      render();
    });

    els.searchClearBtn.addEventListener('click', () => {
      state.searchQuery = '';
      els.searchInput.value = '';
      els.searchClearBtn.hidden = true;
      els.searchInput.focus();
      render();
    });

    els.eventList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="toggle-apply"]');
      if (!btn) return;
      toggleApplied(btn.dataset.id);
    });

    els.resetFiltersBtn.addEventListener('click', () => {
      state.activeTab = 'all';
      state.searchQuery = '';
      els.searchInput.value = '';
      els.searchClearBtn.hidden = true;
      els.filterTabs.querySelectorAll('[data-tab]').forEach((el) => {
        const active = el.dataset.tab === 'all';
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', String(active));
      });
      render();
    });

    els.toggleExpiredBtn.addEventListener('click', () => {
      state.showExpired = !state.showExpired;
      render();
    });

    els.toastUndoBtn.addEventListener('click', () => {
      if (!state.lastAction) return;
      const { eventId, previousState } = state.lastAction;
      if (previousState) {
        state.appliedMap[eventId] = { appliedAt: new Date().toISOString() };
      } else {
        delete state.appliedMap[eventId];
      }
      saveAppliedMap(state.appliedMap);
      els.toast.hidden = true;
      state.lastAction = null;
      render();
    });
  }

  async function init() {
    bindEvents();
    els.kstDateBadge.textContent = formatKstHeaderDate();

    try {
      const response = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      state.events = Array.isArray(payload.events) ? payload.events : [];
      state.updatedAt = payload.updatedAt || null;
      els.lastUpdatedText.textContent = `최근 업데이트: ${formatKstDateTime(state.updatedAt)}`;
      render();
    } catch (err) {
      els.eventList.innerHTML = '';
      els.emptyState.hidden = false;
      els.emptyTitle.textContent = '이벤트 데이터를 불러오지 못했습니다';
      els.emptyDesc.textContent = '잠시 후 페이지를 새로고침해 주세요.';
      els.resetFiltersBtn.textContent = '새로고침';
      els.resetFiltersBtn.onclick = () => window.location.reload();
      els.resultMeta.textContent = '불러오기 오류';
      console.error('Failed to load events.json:', err);
    }
  }

  init();
})();
