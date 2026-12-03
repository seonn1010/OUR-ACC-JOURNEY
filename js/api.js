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

  window.Api = {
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
      return request(window.API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
    },
  };
})();
