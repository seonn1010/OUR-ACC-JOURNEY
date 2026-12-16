// 가짜 Apps Script. js/config.js의 API_URL이 비었을 때만 불러온다.
// 주고받는 모양은 apps-script/Api.gs와 똑같이 맞춘다. 전시 정보는 모두 자리표시용 가짜 값이다.
// 오류 화면 확인용: 주소 뒤에 ?mock=fail | no_match | closed | invalid 를 붙이면 그 응답을 돌려준다.
(function () {
  const ALIAS = {
    companion: { "친구·커플": "커플·친구" },
    minutes: { "1시간": 60, "2시간": 120 },
    paid: { "유료도 OK": "괜찮음", "유료+무료": "괜찮음" },
  };
  // 실제로는 Code.gs GOOD/BAD 목록이 응답 choices로 온다
  const CHOICES = {
    good: ["[좋았던 점 1]", "[좋았던 점 2]", "[좋았던 점 3]", "기타 (직접 입력)"],
    bad: ["[아쉬운 점 1]", "[아쉬운 점 2]", "[아쉬운 점 3]", "기타 (직접 입력)"],
  };

  // card = Index.html D[전시] 모양, data = Code.gs EXHIBITIONS[전시] 모양 (값은 가짜)
  const EXHIBITS = [
    { id: "ex01", name: "[전시명 1]", image: "mock/posters/p1.svg", blurb: "[추천 이유 1]",
      card: { t: "[전시명 1]", tags: ["[키워드 1]", "[키워드 2]", "[키워드 3]"], m: "[장소 1] · 60분 · 무료", close: [18, 20],
        tips: ["[관람 팁 1-1]", "[관람 팁 1-2]"], start: "2026-12-01", url: "https://www.acc.go.kr/" },
      data: { minutes: 60, paid: false, tags: { "체험": 2, "역사·문화": 1 } } },
    { id: "ex02", name: "[전시명 2]", image: "mock/posters/p2.svg", blurb: "[추천 이유 2]",
      card: { t: "[전시명 2]", tags: ["[키워드 1]", "[키워드 2]"], m: "[장소 2] · 60분 · 성인 13,000원", close: [18, 20], entry: -60,
        tips: ["[관람 팁 2-1]"], combo: 1, start: "2026-09-23", end: "2027-02-21", url: "https://www.acc.go.kr/" },
      data: { minutes: 60, paid: true, tags: { "명화·그림": 2, "포토존·인증": 2 } } },
    { id: "ex03", name: "[전시명 3]", image: "mock/posters/p3.svg", blurb: "",
      card: { t: "[전시명 3]", tags: ["[키워드 1]"], m: "[장소 3] · 30분 · 무료", close: [18, 20], tips: [], start: "2026-09-03", url: "https://www.acc.go.kr/" },
      data: { minutes: 30, paid: false, tags: { "미디어·사운드": 2, "포토존·인증": 1 } } },
    { id: "ex04", name: "[전시명 4]", image: "", blurb: "[추천 이유 4]",
      card: { t: "[전시명 4]", tags: [], m: "[장소 4] · 40분 · 무료", close: [18, 20], tips: ["[관람 팁 4-1]"],
        start: "2024-01-30", closed: ["2026-12-01", "2026-12-10"], url: "https://www.acc.go.kr/" },
      data: { minutes: 40, paid: false, tags: { "역사·문화": 2 } } },
    { id: "ex05", name: "[전시명 5]", image: "mock/posters/p5.svg", blurb: "",
      card: { t: "[전시명 5]", tags: ["[키워드 1]"], m: "[장소 5] · 50분 · 성인 5,000원", close: [18, 18], entry: "17:30", tips: [],
        combo: 1, start: "2026-09-17", end: "2026-12-13", url: "https://www.acc.go.kr/" },
      data: { minutes: 50, paid: true, tags: { "체험": 1, "미디어·사운드": 2 } } },
  ];

  const sheet = {}; // 가짜 시트: rid → 한 줄

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function forced() { return new URLSearchParams(location.search).get("mock"); }
  function norm(key, v) { return ALIAS[key][v] != null ? ALIAS[key][v] : v; }

  function recommend(p) {
    const inp = {
      companion: norm("companion", p.companion) || "혼자",
      minutes: Number(norm("minutes", p.minutes)) === 120 ? 120 : 60,
      topics: Array.isArray(p.topics) ? p.topics.slice(0, 2) : [],
      paid: norm("paid", p.paid) === "무료만" ? "무료만" : "괜찮음",
    };
    const date = p.date || new Date().toISOString().slice(0, 10);
    const paidOk = inp.paid === "괜찮음" && inp.topics.length > 0;
    const pool = EXHIBITS.filter((e) => paidOk || !e.data.paid);
    const score = (e) => inp.topics.reduce((s, t) => s + (e.data.tags[t] || 0) * 10, 0);
    pool.sort((a, b) => score(b) - score(a));
    const one = inp.minutes !== 120, seen = one && Array.isArray(p.seen) ? p.seen : [];
    let rest = pool.filter((e) => !seen.includes(e.name));
    if (!rest.length) rest = pool;
    const picks = rest.slice(0, one ? 1 : 2);
    const result = { date, route: picks.map((e) => e.name), totalMin: picks.reduce((t, e) => t + e.data.minutes, 0),
      intro: !inp.topics.length, blurbs: picks.map((e) => e.blurb), reasons: picks.map(() => ""), fee: "", logged: true,
      rank: one ? pool.length - rest.length + 1 : 1, left: one ? Math.max(0, rest.length - 1) : 0 };
    const out = { rid: p.rid, result, choices: CHOICES, items: picks.map((e, i) => ({ ...e, rank: i + 1, reasons: "" })) };
    if (!picks.length) out.error = "no_match";
    return out;
  }

  window.MockServer = {
    async posters() {
      await wait(200);
      return { posters: EXHIBITS.filter((e) => e.image).map((e) => ({ id: e.id, image: e.image })) };
    },

    async handle(p) {
      await wait(p.type === "recommend" ? 1200 : 300);
      const f = forced();
      if (p.type === "recommend") {
        if (f === "fail") throw new Error("mock fail");
        if (f === "no_match" || f === "closed" || f === "invalid") return { rid: p.rid, error: f };
        sheet[p.rid] = { ...p, savedAt: new Date().toISOString() };
        const res = recommend(p);
        console.log("[mock] 시트 저장", sheet[p.rid], "→ 응답", res);
        return res;
      }
      if (p.type === "survey") {
        if (!(p.expect >= 1 && p.expect <= 5)) return { rid: p.rid, error: "invalid", message: "1번(기대에 잘 맞았나요?)에 답해 주세요" };
        if (!Array.isArray(p.why) || !p.why.length) return { rid: p.rid, error: "invalid", message: "2번에서 하나 이상 골라 주세요" };
        Object.assign(sheet[p.rid] || (sheet[p.rid] = {}), { survey: p });
        console.log("[mock] 같은 줄에 사후 설문 저장", sheet[p.rid]);
        return { rid: p.rid };
      }
      if (p.type === "retry") {
        Object.assign(sheet[p.rid] || (sheet[p.rid] = {}), { retry: p });
        console.log("[mock] 같은 줄에 다시 고름 저장", sheet[p.rid]);
        return { rid: p.rid };
      }
      return { rid: p.rid, error: "invalid" };
    },
  };
})();
