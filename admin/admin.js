import { clearStatistics, renderStatistics } from './admin-charts.js';
import { clearFunnel, renderFunnel } from './admin-funnel.js';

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
  let mode = 'stats';
  let page = 1;
  let busy = false;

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
    $('logout').hidden = signedOut || ['setup', 'origin'].includes(code);
    $('columns').replaceChildren();
    $('records').replaceChildren();
    clearStatistics($('charts'));
    clearFunnel($('funnel-body'));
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
    $('identity').textContent = data.email;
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
    $('identity').hidden = false;
    $('logout').hidden = false;
  }

  const views = { stats: ['view-stats', 'statistics', 'statistics-error'], funnel: ['view-funnel', 'instagram', 'funnel-error'],
    records: ['view-records', 'dashboard', 'records-error'] };

  function showView() {
    for (const [name, [button, panel]] of Object.entries(views)) {
      $(panel).hidden = mode !== name;
      $(button).setAttribute('aria-pressed', String(mode === name));
    }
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

  async function refresh(reloadWorkbook = false) {
    if (busy) return;
    busy = true;
    const [, panelId, errorId] = views[mode];
    const panel = $(panelId);
    const errorText = $(errorId);
    $('refresh').disabled = true;
    for (const [button] of Object.values(views)) $(button).disabled = true;
    tabs.disabled = true;
    $('funnel-days').disabled = true;
    errorText.hidden = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      if (reloadWorkbook) await openWorkbook();
      if (mode === 'stats') renderStatistics(await api('stats'), $('charts'), $('stats-range'), $('blog-source'));
      else if (mode === 'funnel') renderFunnel(await api('funnel', { days: $('funnel-days').value }), $('funnel-body'), $('funnel-range'));
      else if (!tabs.options.length) {
        render({ headers: [], rows: [], total: 0, page: 1, pages: 1 });
        $('summary').textContent = '표시할 시트가 없습니다.';
      } else render(await api('rows', { tab: tabs.value, page }));
    } catch (error) {
      if ($('workspace').hidden || ['session', 'sheet_access', 'sheet_missing', 'setup'].includes(error.message)) {
        showNotice(error.message);
      } else {
        errorText.textContent = (messages[error.message] || messages.sheet_unavailable)[1];
        errorText.hidden = false;
      }
    } finally {
      busy = false;
      $('refresh').disabled = false;
      for (const [button] of Object.values(views)) $(button).disabled = false;
      tabs.disabled = false;
      $('funnel-days').disabled = false;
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
    refresh();
  }

  $('refresh').addEventListener('click', () => refresh(true));
  $('retry').addEventListener('click', () => refresh(true));
  $('view-stats').addEventListener('click', () => changeView('stats'));
  $('view-records').addEventListener('click', () => changeView('records'));
  $('view-funnel').addEventListener('click', () => changeView('funnel'));
  $('funnel-days').addEventListener('change', () => refresh());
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
      location.replace('/admin');
    } catch {
      showNotice('sheet_unavailable');
    }
  });

  const loginError = new URL(location.href).searchParams.get('error');
  if (['account', 'scope', 'signin'].includes(loginError)) {
    history.replaceState(null, '', '/admin');
    showNotice(loginError);
  } else refresh(true);
})();
