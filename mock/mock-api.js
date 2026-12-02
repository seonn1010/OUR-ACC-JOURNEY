// 가짜 Apps Script. js/config.js의 API_URL이 비었을 때만 불러온다.
// 응답 형식은 작업 요청서 2번과 똑같이 맞춘다. 전시 정보는 모두 자리표시용 가짜 값이다.
// 오류 화면 확인용: 주소 뒤에 ?mock=fail | no_match | closed | invalid 를 붙이면 그 응답을 돌려준다.
(function () {
  const CHOICES = {
    who: ["혼자", "친구·커플", "가족"],
    time: ["1시간", "2시간"],
    paid: ["유료도 OK", "무료만"],
    tastes: ["명화·그림", "체험", "미디어·사운드", "역사·문화", "포토존·인증"],
    from: ["광주시민", "타지인"],
    reaction: ["기대돼요", "보통이에요", "별로예요"],
    reactionReason: ["관심 없는 주제예요", "동행과 안 맞아 보여요", "시간이 부족해 보여요"],
  };

  const EXHIBITS = [
    { id: "ex01", title: "[전시명 1]", place: "[장소 1]", paid: false, price: "무료", minutes: 60, closing: "17:30",
      tags: ["체험", "역사·문화"], tip: "[관람 팁 1]", count: 121, image: "mock/posters/p1.svg" },
    { id: "ex02", title: "[전시명 2]", place: "[장소 2]", paid: true, price: "유료 13,000원", minutes: 90, closing: "17:30",
      tags: ["명화·그림", "포토존·인증"], tip: "[관람 팁 2]", count: 232, image: "mock/posters/p2.svg" },
    { id: "ex03", title: "[전시명 3]", place: "[장소 3]", paid: false, price: "무료", minutes: 45, closing: "17:30",
      tags: ["미디어·사운드", "포토존·인증"], tip: "", count: 87, image: "mock/posters/p3.svg" },
    { id: "ex04", title: "[전시명 4]", place: "[장소 4]", paid: false, price: "무료", minutes: null, closing: "17:30",
      tags: ["역사·문화"], tip: "[관람 팁 4]", count: 54, image: "" },
    { id: "ex05", title: "[전시명 5]", place: "[장소 5]", paid: true, price: "유료 5,000원", minutes: 50, closing: "17:30",
      tags: ["체험", "미디어·사운드"], tip: "", count: 40, image: "mock/posters/p5.svg" },
  ];

  const sheet = {}; // 가짜 시트: requestId → 한 줄

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function forced() { return new URLSearchParams(location.search).get("mock"); }

  // 받침 유무로 을/를
  function eulReul(word) {
    const c = word.charCodeAt(word.length - 1);
    if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? "을" : "를";
    return "를";
  }

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function validRecommend(p) {
    if (p.agree !== true) return false;
    if (!/^[a-z0-9]{16}$/.test(p.requestId || "")) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || "") || p.date < todayStr()) return false;
    for (const k of ["who", "time", "paid", "from"]) if (!CHOICES[k].includes(p[k])) return false;
    if (!Array.isArray(p.tastes) || p.tastes.length > 2 || !p.tastes.every((t) => CHOICES.tastes.includes(t))) return false;
    if (!Array.isArray(p.exclude)) return false;
    return true;
  }

  function recommend(p) {
    // 가짜 휴관일: 월요일
    if (new Date(p.date + "T00:00:00").getDay() === 1) return { requestId: p.requestId, error: "closed" };

    const pool = EXHIBITS.filter((e) => !p.exclude.includes(e.id) && (p.paid === "유료도 OK" || !e.paid));
    if (!pool.length) return { requestId: p.requestId, error: "no_match" };

    const score = (e) => e.tags.filter((t) => p.tastes.includes(t)).length * 10 + (p.time === "1시간" && e.minutes > 60 ? -5 : 0);
    pool.sort((a, b) => score(b) - score(a));
    const picks = pool.slice(0, p.time === "2시간" ? 2 : 1);

    const picked = p.tastes.length ? p.tastes : [];
    const matchWords = [p.who].concat(picked);
    const last = matchWords[matchWords.length - 1];

    const items = picks.map((e) => ({
      id: e.id,
      title: e.title,
      place: e.place,
      price: e.price,
      minutes: e.minutes == null ? "" : e.minutes,
      closing: e.closing,
      match: matchWords.join(" · ") + eulReul(last) + " 고른 분께",
      reason: "[후기 숫자 문장]",
      basis: "블로그 후기 " + e.count.toLocaleString("ko-KR") + "개 기준",
      tags: e.tags,
      tip: e.tip,
      officialUrl: "https://www.acc.go.kr/",
      image: e.image,
    }));

    const situation = { "혼자": "혼자", "친구·커플": "친구·커플과", "가족": "가족과" }[p.who] + " " + p.time + " · " + p.paid;
    const note = p.paid === "유료도 OK" && picks.every((e) => !e.paid) ? "유료까지 봤는데 지금 상황엔 무료 전시가 더 잘 맞아요" : "";

    return { requestId: p.requestId, situation, items, note };
  }

  window.MockServer = {
    async posters() {
      await wait(200);
      return { posters: EXHIBITS.filter((e) => e.image).map((e) => ({ id: e.id, image: e.image })) };
    },

    async handle(p) {
      await wait(p.type === "reaction" ? 200 : 1200);
      const f = forced();
      if (p.type === "recommend") {
        if (f === "fail") throw new Error("mock fail");
        if (f === "no_match" || f === "closed" || f === "invalid") return { requestId: p.requestId, error: f };
        if (!validRecommend(p)) return { requestId: p.requestId, error: "invalid" };
        sheet[p.requestId] = { ...p, savedAt: new Date().toISOString() };
        const res = recommend(p);
        console.log("[mock] 시트 저장", sheet[p.requestId], "→ 응답", res);
        return res;
      }
      if (p.type === "reaction") {
        const row = sheet[p.requestId];
        const ok = p.agree === true && row && CHOICES.reaction.includes(p.reaction) &&
          (!p.reactionReason || (p.reaction === "별로예요" && CHOICES.reactionReason.includes(p.reactionReason)));
        if (!ok) return { requestId: p.requestId, error: "invalid" };
        row.reaction = p.reaction;
        row.reactionReason = p.reactionReason || "";
        console.log("[mock] 같은 줄에 반응 저장", row);
        return { requestId: p.requestId };
      }
      return { requestId: p.requestId, error: "invalid" };
    },
  };
})();
