import { downloadGmailConnection, matchGmailResults, requestGmailResults } from './gmail-results.js?v=2';

const STORAGE = 'eventFinder.personal.v1';
const DAY = 86400000;
const SOURCES = [
  ['위비티', 'https://www.wevity.com/'],
  ['링커리어', 'https://linkareer.com/list/contest'],
  ['씽굿', 'https://www.thinkcontest.com/'],
  ['공유 허브 · 월·수·금', 'https://ai-pipeline-hub.pages.dev/hub'],
];
const PANELS = [
  ['kiwi', '키위서베이', 'https://kiwisurvey.kr/home', '포인트', 'https://kiwisurvey.kr/point/guide'],
  ['hey', '헤이폴', 'https://www.heypoll.co.kr/', '포인트', '', '가입 보류'],
  ['tpanel', '티패널', 'https://www.tpanel.kr/', '포인트', 'https://www.tpanel.kr/', '직접 참여'],
  ['nown', '나우앤서베이', 'https://www.nownsurvey.com/panel/service/inquiry', '포인트'],
  ['invite', '인바이트', 'https://esurvey.kr/member/panel1.aspx', '원'],
  ['lime', '라임', 'https://www.lime-in.co.kr/app/mob/main/ROMA100100.do', 'L.POINT', 'https://www.lime-in.co.kr/app/cnt/RWCB100100.do'],
  ['gallup', '한국갤럽패널', 'https://panel.gallup.co.kr/', '포인트', '', '직접 참여'],
];
const STAGES = { ready: '미응모', submitted: '제출 완료', hold: '보류·확인 필요', won: '당첨·선정', lost: '미선정' };
const FILTERS = [
  ['current', '지금 할 일'], ['urgent', 'D-3'], ['due', '오늘 지원'], ['announcing', '발표 예정'],
  ['submitted', '제출 완료'], ['result-check', '발표 확인 필요'], ['quiz', '설문·퀴즈'], ['hold', '보류·확인 필요'], ['interest', '관심 분야'], ['archive', '지난 공고'],
];
const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const amount = (n) => Number(n || 0).toLocaleString('ko-KR');
const dateKst = (d = Date.now()) => new Date(+d + 9 * 3600000).toISOString().slice(0, 10);
const days = (date, today) => date ? Math.round((Date.parse(date) - Date.parse(today)) / DAY) : Infinity;
const todayLabel = (date) => date ? date.replaceAll('-', '.') : '미정';
const secured = (stage) => ['submitted', 'won', 'lost'].includes(stage);

function readStore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE) || '{}') || {};
  } catch {
    return {};
  }
}

function link(url, title) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const target = navigator.standalone === true ? '_self' : '_blank';
    return '<a class="pb-btn" href="' + esc(parsed.href) + '" target="' + target + '" rel="noopener noreferrer">' + esc(title) + ' ↗</a>';
  } catch {
    return '';
  }
}

function nextRun(hour, step = 1, anchor = '2026-12-10') {
  const now = Date.now();
  const first = Date.parse(dateKst() + 'T' + String(hour).padStart(2, '0') + ':00:00+09:00');
  for (let offset = 0; offset <= step; offset += 1) {
    const candidate = first + offset * DAY;
    if (candidate > now && days(dateKst(candidate), anchor) % step === 0) {
      return dateKst(candidate).slice(5).replace('-', '/') + ' ' + String(hour).padStart(2, '0') + ':00';
    }
  }
  return '일정 확인 필요';
}

export function mountPersonalBoards({ refreshEvents, getSyncCode }) {
  const panels = document.querySelector('#view-panels');
  const contests = document.querySelector('#view-contests');
  const stored = readStore();
  const profile = { panels: {}, rewards: [], tasks: {}, notes: '', entries: {}, interests: '', ...stored };
  let publicEvents = [];
  let publicContests = [];
  let sourceError = false;
  let updatedAt = '';
  let scheduleState = {};
  let panelTab = 'panels';
  let filter = 'current';
  let day = dateKst();
  let query = '';
  let signature = '';
  let panelFilter = '';
  let panelRefresh = '';
  let refreshing = false;
  let gmailCode = '';
  let gmailLinked = false;
  let gmailRows = [];
  let gmailNextPoll = 0;
  let gmailBusy = false;
  let gmailMessage = '';
  const pcSetup = new URL(location.href).searchParams.get('gmailSetup');
  let gmailSetupHash = /^[a-f0-9]{64}$/.test(pcSetup || '') ? pcSetup : '';
  const openCards = new Set();

  function save() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(profile));
      return true;
    } catch {
      window.alert('이 브라우저에 기록을 저장할 수 없습니다. 저장 공간이나 개인정보 보호 설정을 확인해 주세요.');
      return false;
    }
  }

  function chip(key, label, selected, field) {
    return '<button type="button" class="pb-chip" data-' + field + '="' + key + '" aria-pressed="' + (selected === key) + '">' + esc(label) + '</button>';
  }

  function metric(label, value, action = '') {
    const attrs = action ? 'button type="button" data-cfilter="' + action + '" aria-pressed="' + (filter === action) + '"' : 'div';
    return '<' + attrs + ' class="pb-metric"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></' + (action ? 'button' : 'div') + '>';
  }

  function rewardChart() {
    const weeks = Array.from({length: 7}, (_, i) => dateKst(Date.parse(day) - (6 - i) * DAY));
    const totals = weeks.map((date) => profile.rewards.filter((item) => item.date === date && item.type === 'reward').reduce((sum, item) => sum + item.amount, 0));
    const scale = Math.max(1, ...totals);
    return '<div class="pb-panel"><h3>최근 7일 적립 <small>원 환산 입력 기준</small></h3><ol class="pb-chart">' + weeks.map((date, i) =>
      '<li><b>' + amount(totals[i]) + '</b><span class="pb-bar' + (i === 6 ? ' pb-today' : '') +
      '" style="--bar:' + (totals[i] / scale * 100) + '%"></span><small>' + (i === 6 ? '오늘' : date.slice(5).replace('-', '/')) + '</small></li>'
    ).join('') + '</ol></div>';
  }

  const panelValue = (id) => profile.panels[id] || {};
  const hasBonus = (id, flag) => panelValue(id).joined && !panelValue(id)[flag];
  const readyToCash = (id) => {
    const values = panelValue(id);
    return values.joined && values.minimum > 0 && values.balance >= values.minimum;
  };

  function panelCards() {
    const shown = PANELS.filter(([id]) => panelFilter !== 'bonus' || hasBonus(id, 'basic') || hasBonus(id, 'welcome'));
    return (panelFilter === 'bonus' ? '<div class="pb-line"><h3>해야 할 보너스</h3><button class="pb-btn" data-pcmd="all">전체 패널</button></div>' : '') +
      (shown.length ? shown.map(([id, name, url, unit, guide, restriction]) => {
        const info = panelValue(id);
        const status = readyToCash(id) ? '환급 조건 충족' : info.joined ? '가입 기록 있음' : restriction || '가입 전';
        return '<article class="pb-panel"><div class="pb-line"><h3>' + name + '</h3><span class="pb-badge">' + status + '</span></div>' +
          '<p>적립금 <strong>' + (info.balance == null ? '미입력' : amount(info.balance) + ' ' + unit) + '</strong> · 최소 환급 ' +
          (info.minimum ? amount(info.minimum) + ' ' + unit : id === 'lime' ? 'L.POINT 바로 적립' : '직접 확인') + '</p>' +
          (restriction ? '<p class="pb-muted">' + esc(restriction === '가입 보류' ? '가입 가능 여부는 공식 서비스에서 확인해 주세요.' : '가입·로그인과 참여는 본인이 직접 진행해 주세요.') + '</p>' : '') +
          (info.joined && (!info.basic || !info.welcome) ? '<p class="pb-attention">해야 함 · ' + [!info.basic && '기초조사', !info.welcome && '웰컴미션'].filter(Boolean).join(' · ') + '</p>' : '') +
          '<div class="pb-line pb-actions">' + link(url, '공식 패널') + (guide ? link(guide, '적립 안내') : '') + '</div>' +
          '<details><summary>가입·적립 기록 수정</summary><form class="pb-form" data-panel-form="' + id + '">' +
          '<label class="pb-check"><input type="checkbox" name="joined"' + (info.joined ? ' checked' : '') + '> 가입함</label>' +
          '<label>현재 잔액 (' + unit + ')<input name="balance" type="number" min="0" max="1000000000" value="' + esc(info.balance) + '"></label>' +
          '<label>최소 환급 (' + unit + ')<input name="minimum" type="number" min="0" max="1000000000" value="' + esc(info.minimum) + '"></label>' +
          '<label class="pb-check"><input type="checkbox" name="basic"' + (info.basic ? ' checked' : '') + '> 기초조사 완료 또는 해당 없음</label>' +
          '<label class="pb-check"><input type="checkbox" name="welcome"' + (info.welcome ? ' checked' : '') + '> 웰컴미션 완료 또는 해당 없음</label>' +
          '<button type="submit" class="pb-btn pb-primary">저장</button></form></details></article>';
      }).join('') : '<p class="pb-empty">가입을 기록한 패널 중 남은 보너스가 없습니다.</p>');
  }

  function timeline() {
    const rows = [
      ['공모전·결과 확인', '매일 09:00', nextRun(9), scheduleState.contests || '설정 전'],
      ['새 설문·이벤트 찾기', '매일 10:00', nextRun(10), scheduleState.events || '평일 공개 공고 검증'],
      ['적립금 확인', '5일마다 10:00', nextRun(10, 5), scheduleState.balances || '직접 조회 일정'],
      ['제휴 실적 정리', '매주 일요일 10:00', nextRun(10, 7, '2026-12-13'), scheduleState.affiliate || '입력 기록 기준'],
    ];
    const weekStart = dateKst(Date.parse(day) - ((new Date(day).getUTCDay() + 6) % 7) * DAY);
    const weekAffiliate = profile.rewards.filter((item) => item.type === 'affiliate' && item.date >= weekStart && item.date <= day);
    const weekAmount = weekAffiliate.reduce((sum, item) => sum + item.amount, 0);
    return '<div class="pb-panel"><h3>예정 시각 <small>한국 시간</small></h3><ul class="pb-timeline">' + rows.map(([label, cadence, next, mode]) =>
      '<li><strong>' + label + '</strong><span>' + esc(cadence) + ' · ' + esc(next) + '</span><small>' + esc(mode) + '</small></li>'
    ).join('') + '</ul></div><div class="pb-panel"><h3>이번 주 제휴 실적</h3><p>' + weekAffiliate.length + '건 · <strong>' + amount(weekAmount) + '원</strong></p></div>';
  }

  function tasks() {
    const lines = [
      ...PANELS.filter(([id, , , , , rule]) => !panelValue(id).joined && rule !== '가입 보류').map(([id, name]) => ['join-' + id, name + ' 가입 확인']),
      ...PANELS.filter(([id]) => readyToCash(id)).map(([id, name]) => ['cash-' + id, name + ' 환급 신청 확인']),
      ['today', '새 설문·이벤트 확인'], ['affiliate', '제휴 실적 기록'],
    ];
    return '<div class="pb-panel"><h3>체크리스트</h3>' + lines.map(([id, title]) =>
      '<label class="pb-task"><input type="checkbox" data-task="' + id + '"' + (profile.tasks[id] ? ' checked' : '') + '><span>' + esc(title) + '</span></label>'
    ).join('') + '</div><label class="pb-panel pb-note">자유 메모<textarea id="panelNotes" maxlength="5000" rows="5" placeholder="직접 확인할 내용이나 다음에 할 일">' +
      esc(profile.notes) + '</textarea></label>';
  }

  function renderPanels() {
    const joined = PANELS.filter(([id]) => panelValue(id).joined);
    const money = joined.filter(([id, , , unit]) => unit === '원' || id === 'kiwi').reduce((sum, [id]) => sum + (panelValue(id).balance || 0), 0);
    const units = new Map();
    joined.forEach(([id, name, , unit]) => {
      if (unit !== '원' && id !== 'kiwi' && panelValue(id).balance != null) units.set(name, amount(panelValue(id).balance) + ' ' + unit);
    });
    const monthly = allEntries().filter((item) => item.appliedOn?.slice(0, 7) === day.slice(0, 7) && item.category === '설문·퀴즈' && secured(item.stage)).length;
    const affiliate = profile.rewards.filter((item) => item.type === 'affiliate').reduce((sum, item) => sum + item.amount, 0);
    const bonusCount = joined.filter(([id]) => hasBonus(id, 'basic') || hasBonus(id, 'welcome')).length;
    panels.innerHTML = '<h2 id="panels-title">설문 패널</h2><div class="pb-metrics">' +
      metric('가입 기록', joined.length + '/' + PANELS.length) + metric('확보 적립금 · 원', amount(money) + '원') +
      metric('이번 달 설문·퀴즈 응모', monthly + '건') + metric('제휴 수익', amount(affiliate) + '원') + '</div>' +
      (units.size ? '<p class="pb-muted">' + [...units].map(([name, value]) => name + ' ' + value).join(' · ') + '</p>' : '') +
      rewardChart() +
      '<details class="pb-panel"><summary>적립·제휴 수익 기록</summary><form class="pb-form" id="rewardForm">' +
      '<label>날짜<input name="date" type="date" required max="' + day + '" value="' + day + '"></label>' +
      '<label>구분<select name="type"><option value="reward">설문 적립 · 원 환산</option><option value="affiliate">제휴 수익</option></select></label>' +
      '<label>금액 (원)<input name="amount" inputmode="numeric" type="number" min="1" max="1000000000" required></label><button class="pb-btn pb-primary">기록</button></form>' +
      '<ul class="pb-timeline">' + profile.rewards.slice(-10).reverse().map((item) => '<li><span>' + esc(item.date) + ' · ' + (item.type === 'affiliate' ? '제휴' : '설문') + ' · ' + amount(item.amount) + '원</span><button class="pb-btn" data-remove-reward="' + esc(item.id) + '">삭제</button></li>').join('') + '</ul></details>' +
      '<div class="pb-chips" aria-label="설문 패널 메뉴">' + [['panels','설문 패널'],['schedule','자동화 일정'],['tasks','할 일 & 메모']].map(([key, label]) => chip(key, label, panelTab, 'ptab')).join('') + '</div>' +
      '<div class="pb-stack">' + (panelTab === 'schedule' ? timeline() : panelTab === 'tasks' ? tasks() : panelCards()) + '</div>' +
      '<p class="pb-muted" role="status">' + esc(panelRefresh) + '</p>' +
      '<div class="pb-bottom"><button class="pb-btn" data-pcmd="refresh"' + (refreshing ? ' disabled' : '') + '>' + (refreshing ? '갱신 중…' : '현황 새로고침') + '</button><button class="pb-btn pb-primary" data-pcmd="bonus">미완료 보너스 ' + bonusCount + '곳 보기</button></div>';
  }

  function allEntries() {
    const publicItems = new Map([...publicContests, ...publicEvents].map((item) => [item.id, item]));
    const merged = [...publicItems].map(([id, item]) => {
      const { stage, appliedOn, submission, proof, resultOn, gmailResultId } = profile.entries[id] || {};
      return { ...item, id, stage, appliedOn, submission, proof, resultOn, gmailResultId };
    });
    for (const [id, entry] of Object.entries(profile.entries)) {
      if (!publicItems.has(id)) merged.push({...entry, id});
    }
    return merged.map((item) => {
      const stage = item.stage || (item.isApplied ? 'submitted' : item.manualReason ? 'hold' : 'ready');
      return { ...item, stage, remaining: days(item.deadline, day), appliedOn: item.appliedOn || '' };
    }).sort((a, b) => {
      const order = (x) => x.remaining < 0 ? Infinity : x.remaining;
      return order(a) - order(b) || a.title.localeCompare(b.title, 'ko');
    });
  }

  const waiting = (item) => item.stage === 'submitted';
  const resultCheckDue = (item) => waiting(item) && item.announcement && item.announcement <= day;
  const hasResult = (item) => item.stage === 'won' || item.stage === 'lost';
  const active = (item) => item.remaining >= 0 && !hasResult(item);
  const urgent = (item) => active(item) && item.remaining <= 3 && item.stage === 'ready';
  const matchesInterest = (item) => {
    const terms = profile.interests.toLowerCase().split(/[,·\s]+/).filter(Boolean);
    const text = [item.title, item.organizer, item.category, item.tags].join(' ').toLowerCase();
    return terms.length > 0 && terms.some((term) => text.includes(term));
  };

  function visibleInFilter(item) {
    switch (filter) {
      case 'applied': return secured(item.stage);
      case 'outcomes': return hasResult(item);
      case 'urgent': return urgent(item);
      case 'due': return item.remaining === 0 && item.stage === 'ready';
      case 'announcing': return waiting(item);
      case 'result-check': return resultCheckDue(item);
      case 'submitted': return secured(item.stage);
      case 'quiz': return active(item) && item.category === '설문·퀴즈';
      case 'hold': return active(item) && item.stage === 'hold';
      case 'interest': return active(item) && matchesInterest(item);
      case 'archive': return item.remaining < 0 || hasResult(item);
      case 'today-results': return item.announcement === day || (hasResult(item) && item.resultOn === day);
      case 'recommend': return urgent(item);
      default: return active(item) && !secured(item.stage);
    }
  }

  function entryFields(item = {}) {
    const manual = !item.id || item.id.startsWith('personal-');
    return (manual ? '<label>제목<input name="title" required maxlength="200" value="' + esc(item.title) + '"></label>' +
      '<label>주관기관<input name="organizer" maxlength="120" value="' + esc(item.organizer) + '"></label>' +
      '<label>종류<select name="category">' + ['공모전','설문·퀴즈','경품 이벤트','대외활동'].map((label) =>
        '<option' + (label === item.category ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
      '<label>마감일<input name="deadline" type="date" value="' + esc(item.deadline) + '"></label>' +
      '<label>공식 링크<input name="url" type="url" maxlength="500" value="' + esc(item.url) + '"></label>' : '') +
      '<label>상태<select name="stage">' + Object.entries(STAGES).map(([key, label]) =>
        '<option value="' + key + '"' + (key === (item.stage || 'ready') ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
      '<label>응모일<input name="appliedOn" type="date" max="' + day + '" value="' + esc(item.appliedOn) + '"></label>' +
      (manual ? '<label>발표일<input name="announcement" type="date" value="' + esc(item.announcement) + '"></label>' : '') +
      '<label>내가 낸 내용<textarea name="submission" maxlength="1500" rows="2">' + esc(item.submission) + '</textarea></label>' +
      '<label class="pb-check"><input type="checkbox" name="proof"' + (item.proof ? ' checked' : '') + '> 증빙 보관함</label>' +
      '<button class="pb-btn pb-primary">' + (item.id ? '저장' : '기록 추가') + '</button>';
  }

  function entryCard(item) {
    const badge = item.remaining === Infinity ? '상시' : item.remaining < 0 ? '마감' : item.remaining === 0 ? 'D-Day' : 'D-' + item.remaining;
    return '<details class="pb-panel pb-entry" data-entry="' + esc(item.id) + '"' + (openCards.has(item.id) ? ' open' : '') + '><summary><span class="pb-badge' +
      (item.remaining >= 0 && item.remaining <= 3 ? ' pb-urgent' : '') + '">' + badge + '</span><strong>' + esc(item.title) +
      '</strong><time>' + esc(todayLabel(item.deadline)) + (item.deadlineTime ? ' ' + esc(item.deadlineTime) : '') + '</time></summary>' +
      '<p>' + esc(item.organizer || '기관 미기록') + ' · ' + esc(item.category) + ' · ' + STAGES[item.stage] + '</p>' +
      (item.benefit ? '<p>혜택 · ' + esc(item.benefit) + '</p>' : '') +
      '<p>발표 · ' + esc(item.resultNote || todayLabel(item.announcement)) + '</p>' +
      (resultCheckDue(item) ? '<p class="pb-attention">발표일이 지났습니다. 공식 발표나 Gmail 결과를 확인해 당첨·미선정을 기록해 주세요.</p>' : '') +
      (item.manualReason ? '<p class="pb-attention">' + esc(item.manualReason) + '</p>' : '') +
      '<div class="pb-actions">' + link(item.url, '공식 응모') + (item.sourceUrl && item.sourceUrl !== item.url ? link(item.sourceUrl, '공식 공고') : '') + '</div>' +
      '<form class="pb-form" data-entry-form="' + esc(item.id) + '">' + entryFields(item) + '</form></details>';
  }

  function gmailSearchLink(item) {
    const query = 'newer_than:90d "' + item.title + '" {당첨 선정 발표 결과}';
    return link('https://mail.google.com/mail/u/0/#search/' + encodeURIComponent(query), 'Gmail 결과 검색');
  }

  function renderResultCheckPanel(all) {
    const panel = contests.querySelector('#resultCheckPanel');
    if (!panel) return;
    const due = all.filter(resultCheckDue).sort((a, b) => a.announcement.localeCompare(b.announcement));
    panel.innerHTML = '<div class="pb-line"><h3>당첨 발표 자동 확인</h3><span class="pb-badge' +
      (due.length ? ' pb-urgent' : '') + '">' + (due.length ? due.length + '건 확인 필요' : '확인할 발표 없음') + '</span></div>' +
      (due.length
        ? '<p class="pb-muted">발표일이 지난 제출 완료 건입니다. 공식 발표와 Gmail 결과를 확인한 뒤 결과를 바로 기록하세요. Gmail 자동 반영이 연결돼 있으면 일치하는 결과는 자동으로 채워집니다.</p>' +
          due.map((item) => '<article class="pb-entry"><p><strong>' + esc(item.title) + '</strong></p>' +
            '<p>' + esc(item.organizer || '기관 미기록') + ' · 발표 ' + esc(todayLabel(item.announcement)) + '</p>' +
            '<div class="pb-actions">' + link(item.sourceUrl || item.url, '공식 발표 확인') + gmailSearchLink(item) +
            '<button type="button" class="pb-btn pb-primary" data-result="won" data-entry-id="' + esc(item.id) + '">당첨으로 기록</button>' +
            '<button type="button" class="pb-btn" data-result="lost" data-entry-id="' + esc(item.id) + '">미선정으로 기록</button></div></article>').join('')
        : '<p class="pb-muted">발표일이 지난 제출 완료 건이 없습니다. 발표일이 되면 여기에 자동으로 모입니다.</p>');
  }

  function renderContestList() {
    const all = allEntries();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    let matches = all.filter((item) => {
      const text = [item.title, item.organizer, item.category, item.tags].join(' ').toLowerCase();
      return visibleInFilter(item) && terms.every((term) => text.includes(term));
    });
    if (filter === 'recommend') matches = matches.sort((a, b) => Number(matchesInterest(b)) - Number(matchesInterest(a))).slice(0, 5);
    renderResultCheckPanel(all);
    contests.querySelector('#contestMetrics').innerHTML = metric('총 응모', all.filter((i) => secured(i.stage)).length + '건', 'applied') +
      metric('당첨·결과', all.filter(hasResult).length + '건', 'outcomes') + metric('마감 임박 D-3', all.filter(urgent).length + '건', 'urgent') +
      metric('발표 확인 필요', all.filter(resultCheckDue).length + '건', 'result-check');
    contests.querySelector('#contestChips').innerHTML = FILTERS.map(([key, label]) => chip(key, label, filter, 'cfilter')).join('');
    contests.querySelector('#contestCount').textContent = matches.length + '건' +
      (filter === 'today-results' ? ' · 오늘 발표' : filter === 'recommend' ? ' · 마감 임박 추천' : '');
    contests.querySelector('#contestList').innerHTML = matches.length ? matches.map(entryCard).join('') : '<p class="pb-empty">조건에 맞는 공고나 기록이 없습니다.</p>';
  }

  contests.innerHTML = '<h2 id="contests-title">공모전·응모 관리</h2><div id="contestMetrics" class="pb-metrics"></div>' +
    '<section class="pb-panel" id="resultCheckPanel" aria-label="당첨 발표 자동 확인"></section>' +
    '<label class="pb-search"><span>공고 검색</span><input id="contestSearch" type="search" placeholder="제목·기관·키워드"></label>' +
    '<div id="contestChips" class="pb-chips" aria-label="공모전 필터"></div>' +
    '<details class="pb-panel" id="newContest"><summary>내 응모 기록 추가</summary><form class="pb-form" data-entry-form="new">' + entryFields() + '</form></details>' +
    '<p class="pb-muted">내 응모 내용과 증빙 체크는 이 브라우저에 저장됩니다.</p>' +
    '<form class="pb-form pb-interest" id="interestForm"><label>관심 분야<input name="interests" value="' + esc(profile.interests) + '" maxlength="150" placeholder="금융, 대외활동"></label><button class="pb-btn">저장</button></form>' +
    '<p class="pb-muted" id="contestCount" role="status"></p><div class="pb-stack" id="contestList"></div>' +
    '<details class="pb-panel"><summary>공고 출처와 메일 결과</summary><p class="pb-muted" id="contestSourceStatus"></p><div class="pb-actions">' +
    SOURCES.map(([name, url]) => link(url, name)).join('') + link('https://mail.google.com/mail/u/0/#search/' + encodeURIComponent('newer_than:30d {당첨 선정 발표 결과}'), 'Gmail 결과 검색') +
    '</div></details>' +
    '<details class="pb-panel" id="gmailConnection"><summary>Gmail 결과 자동 반영</summary>' +
    '<p class="pb-muted">제출 완료 목록에서 제목과 주관기관이 모두 일치하는 한 건만 변경합니다.</p>' +
    '<p class="pb-muted" id="gmailStatus" role="status"></p><div class="pb-actions">' +
    '<button type="button" class="pb-btn pb-primary" data-gmail="connect">PC 연결 파일 받기</button>' +
    '<button type="button" class="pb-btn" data-gmail="disconnect" hidden>Gmail 연결 해제</button></div></details>' +
    '<div class="pb-bottom"><button class="pb-btn" data-cfilter="today-results">오늘 발표 결과 확인</button><button class="pb-btn pb-primary" data-cfilter="recommend">마감 임박 추천</button></div>';

  function renderGmailStatus() {
    const code = getSyncCode();
    const connect = contests.querySelector('[data-gmail="connect"]');
    const disconnect = contests.querySelector('[data-gmail="disconnect"]');
    connect.disabled = !code || gmailBusy;
    connect.textContent = gmailSetupHash ? '이 PC 예약 작업 연결' : gmailLinked ? 'PC 연결 파일 다시 받기' : 'PC 연결 파일 받기';
    disconnect.hidden = !gmailLinked;
    disconnect.disabled = gmailBusy;
    contests.querySelector('#gmailStatus').textContent = gmailMessage ||
      (code ? gmailSetupHash ? '이 PC 예약 작업에서 결과를 받은 뒤 일치하는 응모 기록을 자동으로 반영합니다.'
        : 'PC에서 연결 파일을 한 번 받으면 같은 동기화 코드의 기기에서 결과를 확인할 수 있습니다.'
        : '먼저 응모 기록 동기화를 연결해 주세요.');
  }

  function applyGmailResults() {
    if (!gmailRows.length || getSyncCode() !== gmailCode) return 0;
    const updated = matchGmailResults(allEntries(), gmailRows);
    for (const item of updated) profile.entries[item.id] = item;
    if (updated.length) {
      save();
      renderContestList();
    }
    return updated.length;
  }

  async function syncGmailResults({ force = false } = {}) {
    const code = getSyncCode();
    if (code !== gmailCode) {
      gmailCode = code;
      gmailLinked = false;
      gmailRows = [];
      gmailNextPoll = 0;
      gmailMessage = '';
    }
    if (!code || contests.hidden || document.hidden || gmailBusy || (!force && Date.now() < gmailNextPoll)) {
      renderGmailStatus();
      return;
    }
    gmailBusy = true;
    gmailNextPoll = Date.now() + 120000;
    try {
      const state = await requestGmailResults(code);
      if (getSyncCode() !== code) return;
      gmailLinked = state.linked === true;
      gmailRows = Array.isArray(state.results) ? state.results : [];
      const count = applyGmailResults();
      const checkedAt = state.checkedAt ? new Date(state.checkedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '';
      gmailMessage = count ? '일치하는 결과 ' + count + '건을 반영했습니다.' :
        checkedAt ? '최근 Gmail 확인 · ' + checkedAt : gmailLinked ? 'PC 예약 작업의 첫 확인을 기다리고 있습니다.' : '';
    } catch {
      if (getSyncCode() === code) gmailMessage = '비공개 Gmail 결과에 연결하지 못했습니다. 잠시 후 다시 확인합니다.';
    } finally {
      gmailBusy = false;
      renderGmailStatus();
    }
  }

  async function changeGmailConnection(action) {
    const code = getSyncCode();
    if (!code || gmailBusy) return;
    gmailBusy = true;
    renderGmailStatus();
    try {
      const setup = action === 'connect' ? gmailSetupHash : '';
      const state = await requestGmailResults(code, action === 'connect' ? 'PUT' : 'DELETE', setup);
      if (getSyncCode() !== code) return;
      gmailLinked = action === 'connect';
      if (gmailLinked && setup) {
        const url = new URL(location.href);
        url.searchParams.delete('gmailSetup');
        history.replaceState(history.state, '', url);
        gmailSetupHash = '';
        gmailMessage = '이 PC의 예약 작업을 연결했습니다.';
      } else if (gmailLinked) {
        downloadGmailConnection(state.workerToken);
        gmailMessage = '연결 파일 다운로드를 요청했습니다. 파일이 PC 다운로드 폴더에 저장됐는지 확인해 주세요.';
      } else {
        gmailRows = [];
        gmailMessage = 'Gmail 연결을 해제했습니다.';
      }
    } catch {
      if (getSyncCode() === code) gmailMessage = 'Gmail 연결을 변경하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    } finally {
      gmailBusy = false;
      gmailNextPoll = 0;
      renderGmailStatus();
    }
  }

  async function refreshContestFeed() {
    const load = async (url) => {
      const response = await fetch(url, {cache: 'no-store'});
      if (!response.ok) throw new Error('Feed unavailable');
      return response.json();
    };
    const [feed, schedules] = await Promise.allSettled([load('data/contests.json'), load('data/personal-schedules.json')]);
    sourceError = feed.status !== 'fulfilled' || !Array.isArray(feed.value.contests);
    if (!sourceError) {
      publicContests = feed.value.contests;
      updatedAt = feed.value.updatedAt;
    }
    if (schedules.status === 'fulfilled') scheduleState = schedules.value;
    contests.querySelector('#contestSourceStatus').textContent = sourceError ? '새 공고 목록을 가져오지 못했습니다.' : '공식 확인 목록 갱신 · ' + updatedAt;
    applyGmailResults();
    renderContestList();
    renderPanels();
  }

  panels.addEventListener('click', async (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.dataset.ptab) {
      panelTab = btn.dataset.ptab;
      panelFilter = '';
    } else if (btn.dataset.pcmd === 'refresh') {
      refreshing = true;
      panelRefresh = '';
      renderPanels();
      await Promise.allSettled([refreshEvents(), refreshContestFeed()]);
      refreshing = false;
      panelRefresh = '공개 목록 확인을 마쳤습니다. 계정 잔액은 공식 패널에서 확인할 수 있습니다.';
      renderPanels();
      return;
    } else if (btn.dataset.pcmd === 'bonus' || btn.dataset.pcmd === 'all') {
      panelTab = 'panels';
      panelFilter = btn.dataset.pcmd === 'bonus' ? 'bonus' : '';
    } else if (btn.dataset.removeReward) {
      profile.rewards = profile.rewards.filter((item) => item.id !== btn.dataset.removeReward);
      save();
    } else {
      return;
    }
    renderPanels();
  });

  panels.addEventListener('input', ({target}) => {
    if (target.id === 'panelNotes') {
      profile.notes = target.value;
      save();
    }
  });
  panels.addEventListener('change', ({target}) => {
    if (target.dataset.task) {
      profile.tasks[target.dataset.task] = target.checked;
      save();
    }
  });
  panels.addEventListener('submit', (event) => {
    event.preventDefault();
    const { target } = event;
    const values = new FormData(target);
    if (target.dataset.panelForm) {
      const number = (field) => values.get(field) === '' ? null : Number(values.get(field));
      profile.panels[target.dataset.panelForm] = {
        joined: values.has('joined'), basic: values.has('basic'), welcome: values.has('welcome'),
        balance: number('balance'), minimum: number('minimum'),
      };
    } else if (target.id === 'rewardForm') {
      profile.rewards.push({id: crypto.randomUUID(), type: values.get('type'), date: values.get('date'), amount: Number(values.get('amount'))});
    }
    save();
    renderPanels();
  });

  contests.addEventListener('input', ({target}) => {
    if (target.id === 'contestSearch') {
      query = target.value.trim();
      renderContestList();
    }
  });
  contests.addEventListener('toggle', ({target}) => {
    if (!target.dataset.entry) return;
    if (target.open) openCards.add(target.dataset.entry);
    else openCards.delete(target.dataset.entry);
  }, true);
  contests.addEventListener('click', (event) => {
    const resultBtn = event.target.closest('[data-result]');
    if (resultBtn) {
      const item = allEntries().find((entry) => entry.id === resultBtn.dataset.entryId);
      if (item) {
        const { remaining, isApplied, ...snapshot } = item;
        profile.entries[item.id] = { ...snapshot, stage: resultBtn.dataset.result, resultOn: day };
        save();
        renderContestList();
        renderPanels();
      }
      return;
    }
    const gmail = event.target.closest('[data-gmail]');
    if (gmail) {
      changeGmailConnection(gmail.dataset.gmail);
      return;
    }
    const btn = event.target.closest('[data-cfilter]');
    if (!btn) return;
    filter = filter === btn.dataset.cfilter ? 'current' : btn.dataset.cfilter;
    renderContestList();
    if (btn.closest('.pb-bottom')) contests.querySelector('#contestCount').scrollIntoView({block: 'start'});
  });
  contests.addEventListener('submit', (event) => {
    event.preventDefault();
    const { target } = event;
    const form = new FormData(target);
    if (target.id === 'interestForm') {
      profile.interests = form.get('interests').trim();
      filter = 'interest';
    } else if (target.dataset.entryForm) {
      const id = target.dataset.entryForm === 'new' ? 'personal-' + crypto.randomUUID() : target.dataset.entryForm;
      const existing = allEntries().find((item) => item.id === id) || {};
      const values = Object.fromEntries(form);
      const { stage } = values;
      const snapshot = {
        title: existing.title, organizer: existing.organizer, category: existing.category, tags: existing.tags,
        deadline: existing.deadline, announcement: existing.announcement, url: existing.url, benefit: existing.benefit,
      };
      const metadata = id.startsWith('personal-') ? {...snapshot, ...values} : snapshot;
      for (const key of Object.keys(metadata)) if (metadata[key] == null) delete metadata[key];
      // Public data remains the source of truth for dates if it is still in the feed.
      profile.entries[id] = {
        ...metadata, stage, submission: values.submission, proof: form.has('proof'),
        appliedOn: values.appliedOn || (secured(stage) && !secured(existing.stage) ? day : existing.appliedOn || ''),
        resultOn: hasResult({stage}) ? existing.resultOn || day : '',
        gmailResultId: existing.gmailResultId,
      };
      if (target.dataset.entryForm === 'new') {
        target.reset();
        target.closest('details').open = false;
      }
      if (secured(stage)) filter = hasResult({stage}) ? 'outcomes' : 'submitted';
      else if (stage === 'hold') filter = 'hold';
    }
    save();
    applyGmailResults();
    renderContestList();
    renderPanels();
  });

  renderPanels();
  renderContestList();
  renderGmailStatus();
  if (gmailSetupHash) {
    const settings = contests.querySelector('#gmailConnection');
    settings.open = true;
    requestAnimationFrame(() => settings.scrollIntoView({ block: 'center' }));
  }
  refreshContestFeed();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncGmailResults({ force: true });
  });
  window.addEventListener('online', () => syncGmailResults({ force: true }));
  setInterval(syncGmailResults, 120000);
  return {
    updateEvents(events, today) {
      syncGmailResults();
      const nextSignature = today + events.map((i) => i.id + ':' + i.isApplied + ':' + i.deadline).join('|');
      if (signature === nextSignature) return;
      const before = new Map(publicEvents.map((item) => [item.id, item]));
      signature = nextSignature;
      day = today;
      let recordsChanged = false;
      publicEvents = events.map((item) => {
        const id = 'event-' + item.id;
        const entry = {
          id, title: item.title, organizer: item.organizer, deadline: item.deadline, announcement: item.announceDate,
          category: item.category === 'youtube' ? '경품 이벤트' : '설문·퀴즈', isApplied: item.isApplied,
          url: item.applyUrl, sourceUrl: item.sourceUrl, benefit: item.prize,
          manualReason: /자동\s*응모\s*금지|본인\s*인증|캡차/i.test([item.eligibility, item.submission, item.summary].join(' '))
            ? '응모 조건을 직접 확인해 주세요.' : '',
        };
        const record = profile.entries[id];
        if (item.isApplied && !record?.isApplied) {
          const appliedOn = record?.appliedOn || (before.has(id) && !before.get(id).isApplied ? day : '');
          profile.entries[id] = { ...entry, ...record, appliedOn, isApplied: true };
          recordsChanged = true;
        } else if (!item.isApplied && record?.isApplied) {
          if (record.stage) profile.entries[id] = { ...record, isApplied: false };
          else delete profile.entries[id];
          recordsChanged = true;
        }
        return entry;
      });
      if (recordsChanged) save();
      applyGmailResults();
      renderContestList();
      if (panelTab === 'panels') renderPanels();
    },
  };
}

