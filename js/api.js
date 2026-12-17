// 페이지 ↔ Apps Script 통신. 전시 정보·추천 계산은 서버(Code.gs + Api.gs)가 주고, 문장은 app.js가 만든다.
(function () {
  const TIMEOUT_MS = 15000;

  function useMock() { return !window.API_URL; }

  // 가짜 서버는 API_URL이 비었을 때만 불러온다
  let mockReady = null;
  function loadMock() {
    if (!mockReady) {
      mockReady = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "mock/mock-api.js";
        s.onload = () => resolve(window.MockServer);
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    return mockReady;
  }

  // 방문 기록 (2026-12-07): 익명 ID(무작위 글자)를 이 브라우저에 두고 모든 요청에 붙인다.
  // v… = 방문자, team… = 팀원. 주소 뒤 ?team=1로 한 번 열면 그 브라우저는 계속 팀원으로 표시된다.
  const VID_KEY = "accVisitorId";
  const query = new URLSearchParams(location.search);
  const vid = (function () {
    const team = query.get("team") === "1";
    let id = "";
    try { id = localStorage.getItem(VID_KEY) || ""; } catch (e) { /* 저장을 막은 브라우저 */ }
    if (/^(v|team)[a-z0-9]{16}$/.test(id) && (!team || id.startsWith("team"))) return id;
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    id = (team ? "team" : "v") + Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => chars[b % 36]).join("");
    try { localStorage.setItem(VID_KEY, id); } catch (e) { /* 이번 화면에서만 쓴다 */ }
    return id;
  })();

  async function request(url, options) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...options, signal: ctrl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  // 퍼널 이벤트 (2026-12-09): 주소의 utm_*를 함께 보내 '이벤트' 탭에 남긴다. 화면을 연 동안 같은 이벤트는 한 번만.
  // 응답을 기다리지 않고, 링크로 다른 페이지로 나가도 전송되도록 keepalive를 쓴다.
  const EVENT_ON = window.EVENT_LOG === true && !useMock();
  const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  const utm = Object.fromEntries(UTM.map((k) => [k, (query.get(k) || "").trim().toLowerCase()]));
  const sentEvents = new Set();
  // 봇 막기 (2026-12-17): 숨은 칸(index.html #hp)에 값이 있으면 같이 보낸다 → 서버가 저장하지 않음
  function hp() { const x = document.getElementById("hp"); return x ? x.value : ""; }
  // 서버 함수(/api/survey)가 안 될 때 대신 부를 Apps Script 주소 (js/config.js API_FALLBACK)
  function backup() { return window.API_FALLBACK && window.API_FALLBACK !== window.API_URL ? window.API_FALLBACK : ""; }

  window.Api = {
    event(name, value) {
      const key = value ? name + ":" + value : name;
      if (!EVENT_ON || sentEvents.has(key)) return;
      sentEvents.add(key);
      const send = (url) => fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ type: "event", event: name, value: value || "", vid, hp: hp(), ...utm }),
        keepalive: true,
      }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); });
      send(window.API_URL).catch(() => { if (backup()) send(backup()).catch(() => {}); });
    },

    // 시작 화면 포스터 목록: { posters: [{ id, image }] }
    // 팀 설문 프로젝트의 doGet은 설문 화면을 돌려주므로, 포스터도 POST(type: posters)로 받는다.
    async posters() {
      if (useMock()) return (await loadMock()).posters();
      return this.post({ type: "posters" });
    },

    // 추천 요청·반응 보내기 (받는 이름은 팀 설문 화면과 같음: rid, companion, minutes, topics, paid ...)
    // application/json이면 preflight가 생겨 Apps Script가 실패하므로 text/plain으로 JSON 문자열을 보낸다.
    async post(payload) {
      if (useMock()) return (await loadMock()).handle(payload);
      const options = {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ ...payload, vid, hp: hp() }),
      };
      try {
        return await request(window.API_URL, options);
      } catch (e) {
        // 2026-12-17: Vercel 서버 함수가 오류를 내면 Apps Script 웹 앱으로 한 번 더 (시간 초과는 다시 안 함)
        if (!backup() || (e && e.name === "AbortError")) throw e;
        return request(backup(), options);
      }
    },
  };

  // 화면이 열리면 방문 한 줄. 포스터 요청과 따로 보내고, 실패해도 화면에는 영향이 없다.
  if (!useMock()) {
    window.Api.post({ type: "run", fn: "logVisit", page: "vercel", src: query.get("src") || "pages" }).catch(() => {});
  }
  window.Api.event("visit");   // UTM을 남기는 방문 한 줄 (꺼져 있으면 아무것도 안 함)
})();
