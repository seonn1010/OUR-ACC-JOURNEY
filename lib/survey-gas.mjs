// 설문 서버를 Vercel에서 돌리기 (2026-12-17)
// apps-script/Code.gs · Api.gs를 한 글자도 고치지 않고 Node vm 안에서 그대로 실행한다.
//  - 추천 계산·입력 정리·시트에 쓸 한 줄 모양은 전부 Code.gs 그대로 → Apps Script와 결과가 같다
//  - Apps Script 기능(SpreadsheetApp 등)만 흉내 낸다. 시트는 요청 전에 필요한 칸만 읽어 두고(prefetch),
//    함수가 쓴 내용은 모아 두었다가(ops) 끝난 뒤 Google Sheets API로 한꺼번에 쓴다.
//  - 날짜는 서울 시간 'yyyy-MM-dd HH:mm:ss' 글자로 바꿔 USER_ENTERED로 쓴다 → 시트가 날짜 값으로 읽음 (setValues와 같음)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../apps-script/', import.meta.url);
const SOURCES = { code: readFileSync(new URL('Code.gs', root), 'utf8'), api: readFileSync(new URL('Api.gs', root), 'utf8'),
  index: readFileSync(new URL('Index.html', root), 'utf8') };

export const RESULT_SHEET = '추천+설문';
const TZ = 'Asia/Seoul';

function seoulParts(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(date).map((p) => [p.type, p.value]));
  return parts;
}
// 시트에 이미 있는 줄과 같은 모양 ('2026. 12. 17 오후 4:17:09'). USER_ENTERED로 쓰면 시트가 날짜 값으로 읽는다
export function seoulDateTime(date) {
  const p = seoulParts(date), h = +p.hour;
  return `${p.year}. ${+p.month}. ${+p.day} ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${p.minute}:${p.second}`;
}

// Utilities.formatDate가 쓰는 모양만 (yyyy-MM-dd)
function formatDate(date, tz, pattern) {
  const p = seoulParts(date);
  return pattern.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day)
    .replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
}

const colLetter = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

// 시트 한 장 흉내. rows: 미리 읽은 값(1행부터, 필요한 열만 채움). ops에 쓰기만 모은다
function fakeSheet(name, snapshot, ops, book) {
  const header = snapshot.header || [];
  const colA = snapshot.colA || [];       // A열 (1행부터)
  const colP = snapshot.colP || [];       // P열 '사후 설문'
  let lastRow = Math.max(colA.length, snapshot.lastRow || 0);
  const range = (row, col, nr = 1, nc = 1) => {
    const self = {
      setValues(values) { ops.push({ kind: 'update', sheet: name, row, col, values }); return self; },
      setValue(v) { return self.setValues([[v]]); },
      getValues() {
        if (row === 1 && nr === 1) return [Array.from({ length: nc }, (_, i) => header[col - 1 + i] ?? '')];
        return Array.from({ length: nr }, (_, r) => Array.from({ length: nc }, (_, c) => (col + c === 1 ? colA[row - 1 + r] : '') ?? ''));
      },
      getA1Notation() { return colLetter(col) + row; },
      createTextFinder(text) {
        return { matchEntireCell() { return this; }, findNext() {
          for (let r = row; r < row + nr; r++) if (String(colA[r - 1] ?? '') === String(text)) return { getRow: () => r };
          return null;
        } };
      },
      setFontWeight() { return self; }, setBackground() { return self; }, setNumberFormat() { return self; },
    };
    return self;
  };
  return {
    getName: () => name,
    getParent: () => book,
    getLastRow: () => lastRow,
    getLastColumn: () => header.length,
    getMaxColumns: () => Math.max(snapshot.maxColumns || 0, header.length),
    getRange(a, b, c, d) { return typeof a === 'string' ? range(2, 1) : range(a, b, c, d); },
    appendRow(row) { ops.push({ kind: 'append', sheet: name, values: [row] }); lastRow += 1; return this; },
    insertColumnsAfter() { throw new Error('열 추가는 Vercel 서버에서 하지 않음'); },
    setFrozenRows() {}, setColumnWidth() {},
    _colP: colP,
  };
}

// 요청 하나를 위한 Apps Script 흉내 환경
function makeGlobals(snapshot, ops, now) {
  const book = { sheets: {} };
  book.getSheetByName = (name) => book.sheets[name] || null;
  book.insertSheet = (name) => { throw new Error(`탭이 없음: ${name}`); };
  book.getNumSheets = () => Object.keys(book.sheets).length;
  for (const name of snapshot.tabs || []) book.sheets[name] = fakeSheet(name, snapshot.data?.[name] || {}, ops, book);
  const result = () => book.sheets[RESULT_SHEET];

  // 같은 응답 번호 중복 막기: Apps Script는 6시간 캐시, 여기서는 시트에 이미 있는지로 판단 (더 정확함)
  const cache = {
    get(key) {
      const m = /^(res|sv)_(.+)$/.exec(key); const sh = result();
      if (!m || !sh) return null;
      const colA = snapshot.data[RESULT_SHEET].colA || [];
      const i = colA.indexOf(m[2]);
      if (i < 1) return null;
      return m[1] === 'res' || (sh._colP[i] === '완료') ? '1' : null;
    },
    put() {},
  };
  const RealDate = Date;
  class FixedDate extends RealDate { constructor(...a) { if (a.length === 0) super(now.getTime()); else super(...a); } static now() { return now.getTime(); } }

  return {
    Date: FixedDate,
    console: { error: (...a) => console.error('[gas]', ...a), log: () => {} },
    Logger: { log: () => {} },
    SpreadsheetApp: { openById: () => book, create: () => { throw new Error('시트 새로 만들기 안 함'); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'from-env', setProperty() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => cache },
    Utilities: { formatDate, getUuid: () => crypto.randomUUID() },
    HtmlService: { createHtmlOutputFromFile: () => ({ getContent: () => SOURCES.index, setTitle() { return this; }, addMetaTag() { return this; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; }, getContent() { return text; } }) },
  };
}

// Code.gs + Api.gs를 그대로 실행해 doPost를 부른다. 반환: { body(JSON 객체), ops(시트 쓰기 목록) }
export function runDoPost(bodyText, snapshot, now = new Date()) {
  const ops = [];
  const context = vm.createContext(makeGlobals(snapshot, ops, now));
  vm.runInContext(SOURCES.code + '\n' + SOURCES.api, context, { filename: 'Code.gs+Api.gs' });
  const out = context.doPost({ postData: { contents: bodyText } });
  // vm 안에서 만든 배열을 바깥 배열로 (날짜는 cellValue가 알아봄)
  const plain = ops.map((op) => ({ ...op, values: Array.from(op.values, (row) => Array.from(row)) }));
  return { body: JSON.parse(out.getContent()), ops: plain };
}

// 이 요청 종류에 시트에서 무엇을 미리 읽어야 하는지
export function needsResultSheet(bodyText) {
  try { const p = JSON.parse(bodyText) || {}; return p.type !== 'event' && p.type !== 'posters' && !(p.type === 'run' && p.fn === 'logVisit'); }
  catch { return false; }
}

// ops 안의 날짜를 서울 시간 글자로 (USER_ENTERED → 시트가 날짜로 읽음)
export function cellValue(v) {
  if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') return seoulDateTime(v);
  if (v === null || v === undefined) return '';
  return v;
}
export { colLetter };
