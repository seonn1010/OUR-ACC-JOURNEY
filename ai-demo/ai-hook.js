// [시안 브랜치 demo/ai-reason] 서비스 추천 화면에 AI 추천 이유를 붙인 예시. 이 브랜치에서는 기본으로 켜져 있다
//   - 추천 화면이 그려지면 전시마다 /api/ask를 한 번씩 부르고, 첫 번째 추천 이유 칸을 AI 문장으로 바꾼다
//   - AI가 막히면(fallback) 지금 고정 문장이 그대로 남는다
//   - ?ai=0 을 붙이면 꺼진다 (지금 서비스 문장과 비교용)
//   - ?mock=1 과 같이 쓰면 가짜 응답의 [전시명 N] 자리를 실제 전시 이름·장소로 바꿔서, AI가 그 전시 후기를 읽게 한다
(function () {
  const q = new URLSearchParams(location.search);
  if (q.get("ai") === "0") return;

  // 가짜 응답 → 실제 전시 (가짜 전시의 관심사 점수가 비슷한 것끼리 짝지음. 관람 팁·포스터는 가짜 그대로)
  const REAL = {
    "[전시명 1]": { name: "길 위의 노마드", place: "문화정보원 아시아문화박물관 상설전시실" },
    "[전시명 2]": { name: "인상파, 찬란한 순간들", place: "문화창조원 복합전시 6관 및 7관" },
    "[전시명 3]": { name: "2026 ACC 미래상: 김영은", place: "문화창조원 복합전시 1관" },
    "[전시명 4]": { name: "미틸라 회화", place: "문화정보원 아시아문화박물관 기획전시실" },
    "[전시명 5]": { name: "식객: 맛의 뒤편", place: "어린이문화원 다목적홀" },
  };
  function realize(res) {
    if (!res || !Array.isArray(res.items)) return res;
    res.items.forEach((it) => {
      const r = REAL[it.name]; if (!r) return;
      it.name = r.name;
      if (it.card) { it.card.t = r.name; it.card.m = String(it.card.m || "").replace(/\[장소 \d\]/, r.place); }
    });
    if (res.result && Array.isArray(res.result.route)) res.result.route = res.items.map((it) => it.name);
    return res;
  }
  if (q.has("mock")) {
    let server;
    Object.defineProperty(window, "MockServer", {
      configurable: true,
      get() { return server; },
      set(v) {
        const handle = v.handle.bind(v);
        v.handle = async (p) => { const res = await handle(p); return p.type === "recommend" ? realize(res) : res; };
        server = v;
      },
    });
  }

  function bold(node, text) {
    node.textContent = "";
    String(text).split(/\*\*(.+?)\*\*/).forEach((part, i) => {
      node.appendChild(i % 2 ? Object.assign(document.createElement("b"), { textContent: part }) : document.createTextNode(part));
    });
  }

  // app.js renderResult()가 카드를 다 그린 뒤 부른다
  window.AIReason = {
    fill(items, pick) {
      const groups = document.querySelectorAll("#r-cards .ex-group");
      items.forEach((it, i) => {
        const slide = groups[i] && groups[i].querySelector(".reason .reason-slide");
        if (!slide) return;
        const head = slide.querySelector(".reason-head");
        slide.classList.add("ai-wait");
        fetch("/api/ask", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ exhibition: it.name, who: pick.who, minutes: Number(pick.time), topics: pick.tastes, paid: pick.paid }),
        }).then((r) => r.json()).then((r) => {
          if (!r.reason) { console.info("[AI 시안] fallback", it.name, r.why, r.draft || ""); return; }
          head.textContent = r.reason;
          let ev = slide.querySelector(".reason-evidence");
          if (!ev) { ev = document.createElement("p"); ev.className = "reason-evidence"; head.after(ev); }
          bold(ev, r.evidence.replace(/중 (\d+개)/, "중 **$1**"));
          const tag = document.createElement("span");
          tag.className = "ai-tag"; tag.textContent = "AI";
          slide.querySelector(".reason-label")?.append(" ", tag);
          slide.classList.add("ai-on");
        }).catch(() => {}).finally(() => slide.classList.remove("ai-wait"));
      });
    },
  };

  const css = document.createElement("style");
  css.textContent = ".reason-slide.ai-wait .reason-head{opacity:.45}" +
    ".reason-slide.ai-on .reason-head,.reason-slide.ai-on .reason-evidence{animation:ai-in .4s ease}" +
    "@keyframes ai-in{from{opacity:0}to{opacity:1}}" +
    ".ai-tag{display:inline-block;font-size:11px;font-weight:700;color:var(--blue-text);border:1px solid currentColor;border-radius:999px;padding:0 6px;line-height:16px;vertical-align:1px}";
  document.head.appendChild(css);
})();
