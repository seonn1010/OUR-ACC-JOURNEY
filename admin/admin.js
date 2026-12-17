import { channelTabs, clearCharts, rangeLabel, renderChannel, renderSummary } from './admin-charts.js';
import { clearFunnel, renderFunnel } from './admin-funnel.js';
import { clearSurvey, renderSurvey, surveyRangeText } from './admin-survey.js';

(() => {
  const $ = (id) => document.getElementById(id);
  const messages = {
    setup: ['연결 설정이 필요합니다', 'Vercel에 Google 로그인 정보와 기록 시트 주소를 설정해 주세요.'],
    origin: ['운영 주소에서 열어 주세요', '운영 사이트의 /admin 주소에서 로그인해 주세요.'],
    session: ['관리자 로그인', '등록된 Google 계정으로 로그인하면 기록을 열 수 있어요.'],
    account: ['등록된 계정이 아닙니다', '관리자로 등록된 Google 계정으로 다시 로그인해 주세요.'],
    scope: ['시트 읽기 권한이 필요합니다', 'Google 로그인 중 스프레드시트 읽기 권한을 허용해 주세요.'],
    signin: ['로그인을 완료하지 못했습니다', 'Google 계정으로 다시 로그인해 주세요.'],
    sheet_access: ['시트를 열 수 없습니다', '로그인한 Google 계정에 시트 열람 권한이 있는지 확인해 주세요.'],
    sheet_missing: ['시트를 찾을 수 없습니다', '연결된 시트 주소와 계정의 열람 권한을 확인해 주세요.'],
    sheet_api: ['Sheets API 설정이 필요합니다', 'OAuth 클라이언트가 속한 Google Cloud 프로젝트에서 Google Sheets API를 사용 설정해 주세요.'],
    sheet_busy: ['잠시 후 다시 확인해 주세요', '구글 시트 요청이 일시적으로 많습니다.'],
    sheet_unavailable: ['기록을 불러오지 못했습니다', '잠시 후 다시 확인해 주세요.'],
  };
  const formatter = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit',
  });
  const number = new Intl.NumberFormat('ko-KR');
  const tabs = $('tabs');
  // 화면: summary(전체 요약) · blog · insta · field · friends(채널 상세) · survey(입력·설문) · records(시트 기록)
  const views = ['summary', ...channelTabs.map(({ id }) => id), 'survey', 'records'];
  const channelIds = new Set(channelTabs.map(({ id }) => id));
  // /admin?view=dashboard: 입력·설문 대시보드만 보여 주는 공유용 화면 (탭·계정·다른 메뉴를 그리지 않음)
  const shareMode = new URL(location.href).searchParams.get('view') === 'dashboard';
  const home = shareMode ? '/admin?view=dashboard' : '/admin';
  let mode = shareMode ? 'survey' : 'summary';
  let page = 1;
  let busy = false;
  let stats = null;
  let funnel = null;
  let survey = null;
  const chartMetric = { blog: 'visits', insta: 'visits', field: 'visits', friends: 'visits' };

  function controls(disabled) {
    $('refresh').disabled = disabled;
    for (const view of views) $(`view-${view}`).disabled = disabled;
    tabs.disabled = disabled;
    $('funnel-days').disabled = disabled;
    $('survey-days').disabled = disabled;
  }

  function clearViews() {
    clearCharts($('overview-body'));
    clearCharts($('channel-body'));
    clearFunnel($('funnel-body'));
    clearSurvey($('survey-body'));
    stats = null;
    funnel = null;
    survey = null;
  }

  function showNotice(code) {
    const [title, detail] = messages[code] || messages.sheet_unavailable;
    const signedOut = ['session', 'account', 'scope', 'signin'].includes(code);
    $('notice-title').textContent = title;
    $('notice-detail').textContent = detail;
    $('login').hidden = !signedOut;
    $('retry').hidden = signedOut || code === 'origin';
    $('notice').hidden = false;
    $('workspace').hidden = true;
    $('identity').hidden = true;
    $('logout').hidden = shareMode || signedOut || ['setup', 'origin'].includes(code);
    $('columns').replaceChildren();
    $('records').replaceChildren();
    clearViews();
  }

  async function api(action, query = {}, method = 'GET') {
    const response = await fetch(`/api/admin?${new URLSearchParams({ action, ...query })}`, {
      method, cache: 'no-store', credentials: 'same-origin',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'sheet_unavailable');
    return data;
  }

  async function openWorkbook() {
    const data = await api('workbook');
    $('workbook').textContent = data.title;
    $('source').href = data.source;
    if (!shareMode) $('identity').textContent = data.email;
    const selected = tabs.value;
    tabs.replaceChildren(...data.tabs.map(({ title, id }) => new Option(title, String(id))));
    if (data.tabs.some(({ id }) => String(id) === selected)) tabs.value = selected;
    else if (data.tabs.some(({ title }) => title === '추천+설문')) {
      tabs.value = String(data.tabs.find(({ title }) => title === '추천+설문').id);
      page = 1;
    } else page = 1;
    $('notice').hidden = true;
    $('workspace').hidden = false;
    showView();
    $('identity').hidden = shareMode;
    $('logout').hidden = shareMode;
  }

  function showView() {
    for (const view of views) $(`view-${view}`).setAttribute('aria-pressed', String(mode === view));
    $('overview').hidden = mode !== 'summary';
    $('channel').hidden = !channelIds.has(mode);
    $('dashboard').hidden = mode !== 'records';
    $('survey').hidden = mode !== 'survey';
    $('insta-funnel').hidden = mode !== 'insta';
    if (channelIds.has(mode)) $('channel-title').textContent = channelTabs.find(({ id }) => id === mode).label;
  }

  function panelFor(view) {
    if (view === 'summary') return ['overview', 'overview-error'];
    if (view === 'records') return ['dashboard', 'records-error'];
    if (view === 'survey') return ['survey', 'survey-error'];
    return ['channel', 'channel-error'];
  }

  function row(values, width, tag) {
    const tr = document.createElement('tr');
    for (let index = 0; index < width; index++) {
      const cell = document.createElement(tag);
      if (tag === 'th') cell.scope = 'col';
      cell.textContent = values[index] ?? '';
      tr.append(cell);
    }
    return tr;
  }

  function render({ headers, rows, total, page: actualPage, pages }) {
    page = actualPage;
    $('summary').textContent = `${number.format(total)}건 · ${formatter.format(new Date())} 기준`;
    $('columns').replaceChildren(row(headers, headers.length, 'th'));
    $('records').replaceChildren(...rows.map((values) => row(values, headers.length, 'td')));
    $('table-scroll').hidden = !headers.length;
    $('page-number').textContent = `${page} / ${pages}`;
    $('previous').disabled = page <= 1;
    $('next').disabled = page >= pages;
    $('pagination').hidden = pages <= 1;
  }

  function drawStats() {
    $('stats-range').textContent = rangeLabel(stats);
    if (mode === 'summary') renderSummary(stats, $('overview-body'), (id) => changeView(id));
    else renderChannel(stats, mode, $('channel-body'), chartMetric[mode], (metric) => {
      chartMetric[mode] = metric;
      drawStats();
    });
  }

  async function loadFunnel() {
    $('funnel-error').hidden = true;
    $('insta-funnel').setAttribute('aria-busy', 'true');
    try {
      funnel = await api('funnel', { days: $('funnel-days').value });
      renderFunnel(funnel, $('funnel-body'), $('funnel-range'));
    } catch (error) {
      if (['session', 'sheet_access', 'sheet_missing', 'setup'].includes(error.message)) throw error;
      $('funnel-error').textContent = (messages[error.message] || messages.sheet_unavailable)[1];
      $('funnel-error').hidden = false;
    } finally {
      $('insta-funnel').removeAttribute('aria-busy');
    }
  }

  // reload: 시트를 다시 읽는다 (새로고침). 아니면 이미 받은 통계로 화면만 바꾼다
  async function refresh({ reloadWorkbook = false, reload = false } = {}) {
    if (busy) return;
    busy = true;
    const [panelId, errorId] = panelFor(mode);
    const panel = $(panelId);
    const errorText = $(errorId);
    controls(true);
    errorText.hidden = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      if (reloadWorkbook) await openWorkbook();
      if (mode === 'survey') {
        if (!survey || reload) survey = await api('survey', { days: $('survey-days').value });
        renderSurvey(survey, $('survey-body'));
        $('stats-range').textContent = surveyRangeText(survey);
      } else if (mode === 'records') {
        if (stats) $('stats-range').textContent = rangeLabel(stats);
        if (!tabs.options.length) {
          render({ headers: [], rows: [], total: 0, page: 1, pages: 1 });
          $('summary').textContent = '표시할 시트가 없습니다.';
        } else render(await api('rows', { tab: tabs.value, page }));
      } else {
        if (!stats || reload) stats = await api('stats');
        drawStats();
        if (mode === 'insta' && (!funnel || reload)) await loadFunnel();
      }
    } catch (error) {
      if ($('workspace').hidden || ['session', 'sheet_access', 'sheet_missing', 'setup'].includes(error.message)) {
        showNotice(error.message);
      } else {
        errorText.textContent = (messages[error.message] || messages.sheet_unavailable)[1];
        errorText.hidden = false;
      }
    } finally {
      busy = false;
      controls(false);
      panel.removeAttribute('aria-busy');
    }
  }

  function changePage(nextPage) {
    if (busy) return;
    page = nextPage;
    $('table-scroll').scrollTop = 0;
    refresh();
  }

  function changeView(view) {
    if (busy || mode === view) return;
    mode = view;
    showView();
    window.scrollTo({ top: 0 });
    refresh();
  }

  $('refresh').addEventListener('click', () => refresh({ reloadWorkbook: true, reload: true }));
  $('retry').addEventListener('click', () => refresh({ reloadWorkbook: true, reload: true }));
  for (const view of views) $(`view-${view}`).addEventListener('click', () => changeView(view));
  $('survey-days').addEventListener('change', () => refresh({ reload: true }));
  $('funnel-days').addEventListener('change', async () => {
    if (busy) return;
    busy = true;
    controls(true);
    try { await loadFunnel(); } catch (error) { showNotice(error.message); } finally { busy = false; controls(false); }
  });
  tabs.addEventListener('change', () => {
    $('columns').replaceChildren();
    $('records').replaceChildren();
    $('table-scroll').hidden = true;
    $('pagination').hidden = true;
    $('summary').textContent = '기록 불러오는 중';
    changePage(1);
  });
  $('previous').addEventListener('click', () => changePage(page - 1));
  $('next').addEventListener('click', () => changePage(page + 1));
  $('logout').addEventListener('click', async () => {
    try {
      await api('logout', {}, 'POST');
      location.replace(home);
    } catch {
      showNotice('sheet_unavailable');
    }
  });

  if (shareMode) {
    // 공유 화면: 탭 줄·계정·로그아웃을 그리지 않는다. 로그인 뒤에도 이 화면으로 돌아오게 한다
    document.body.classList.add('share-mode');
    document.title = '입력·설문 대시보드 | OUR ACC JOURNEY';
    $('page-title').textContent = '입력·설문 대시보드';
    $('login').href = '/api/admin?action=login&view=dashboard';
    $('view-summary').parentElement.hidden = true;
    // 기간 선택을 위 줄(기간 표시·새로고침 옆)로 올려 한 줄로 정리
    $('stats-range').before(document.querySelector('#survey .funnel-period'));
    document.querySelector('.survey-header').hidden = true;
  }

  // 웹폰트가 늦게 오면 캔버스 차트 글자를 Pretendard로 다시 그린다
  document.fonts?.ready.then(() => {
    if (stats && !busy && mode !== 'records' && mode !== 'survey') drawStats();
  });

  const loginError = new URL(location.href).searchParams.get('error');
  if (['account', 'scope', 'signin'].includes(loginError)) {
    history.replaceState(null, '', home);
    showNotice(loginError);
  } else refresh({ reloadWorkbook: true, reload: true });

})();
