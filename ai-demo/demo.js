// [시안] 입력 조건을 고르고 "전시 추천 받기"를 누르면 추천 이유 칸을 /api/ask로 채운다.
// 실제 서비스에서는 추천 화면이 그려질 때 전시마다 한 번씩 부르면 된다 (지시문: 전시 2개면 두 번)
(function () {
  const $ = (id) => document.getElementById(id);
  const state = { who: "", time: "", topics: [], paid: "" };
  const LABEL = { "혼자": "혼자", "커플·친구": "친구·커플", "가족": "가족" };
  const FALLBACK_WHY = {
    no_count: "이 조건에 맞는 후기 숫자가 없어서",
    no_reviews: "이 전시 후기가 없어서",
    no_key: "GEMINI_API_KEY가 없어서",
    gemini_429: "Gemini 무료 사용량 한도(분당 호출 수)에 걸려서", gemini_timeout: "Gemini 답이 30초 안에 안 와서",
    gemini_max_tokens: "Gemini 답이 길이 제한에 잘려서", gemini_error: "Gemini 답을 읽지 못해서",
    model_fallback: "AI가 근거가 부족하다고 답해서",
    evidence_changed: "AI가 후기 숫자를 바꿔 써서",
    bad_source: "AI가 넘겨준 후기 번호 밖을 근거로 들어서",
    too_long: "40자를 넘겨서", not_yeyo: "\"~예요\"로 끝나지 않아서",
    no_condition: "고른 조건이 문장에 없어서", banned_word: "과장된 말이 들어가서", emoji: "이모지가 들어가서",
  };

  // 지금 서비스 화면과 같은 순서로 고정 문장을 고른다 (관심 주제 → 동행 → "*")
  function fixedReason(name) {
    const t = (window.REASONS || {})[name] || {};
    for (const k of state.topics.concat([state.who, "*"])) if (t[k]) return t[k];
    return null;
  }
  // js/app.js topicLead / companionLead와 같은 첫 줄
  function batchim(s) { const c = s.charCodeAt(s.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0; }
  function label() {
    if (state.topics.length) {
      const last = state.topics[state.topics.length - 1];
      return state.topics.join(" · ") + (batchim(last) ? "을" : "를") + " 좋아한다면,";
    }
    const w = LABEL[state.who];
    return (w === "혼자" ? w : w + (batchim(w) ? "과" : "와")) + " 왔다면,";
  }
  function bold(node, text) {
    String(text).split(/\*\*(.+?)\*\*/).forEach((part, i) => {
      node.appendChild(i % 2 ? Object.assign(document.createElement("b"), { textContent: part }) : document.createTextNode(part));
    });
    return node;
  }
  function p(cls, text) { const n = document.createElement("p"); n.className = cls; n.textContent = text; return n; }
  function fill(box, head, ev, basis) {
    box.replaceChildren(p("reason-label", label()), p("reason-head", head));
    if (ev) box.appendChild(bold(p("reason-evidence", ""), ev));
    if (basis) box.appendChild(p("reason-basis", basis));
  }

  function ready() { return state.who && state.time && state.paid; }
  function bind() {
    $("d-ex").replaceChildren(...Object.keys(window.REASONS).map((n) => new Option(n, n)));
    document.querySelectorAll(".demo-row").forEach((row) => {
      const group = row.dataset.group, multi = Number(row.dataset.multi || 0);
      row.addEventListener("click", (e) => {
        const b = e.target.closest(".opt"); if (!b) return;
        const v = b.dataset.value;
        if (multi) {
          const i = state.topics.indexOf(v);
          if (i >= 0) state.topics.splice(i, 1); else if (state.topics.length < multi) state.topics.push(v);
          row.querySelectorAll(".opt").forEach((o) => o.setAttribute("aria-pressed", state.topics.includes(o.dataset.value)));
        } else {
          state[group] = state[group] === v ? "" : v;
          row.querySelectorAll(".opt").forEach((o) => o.setAttribute("aria-pressed", o.dataset.value === state[group]));
        }
        $("d-go").disabled = !ready();
      });
    });
    $("d-go").disabled = true;
    $("d-go").addEventListener("click", run);
  }

  async function run() {
    const name = $("d-ex").value;
    const fixed = fixedReason(name);
    if (fixed) fill($("d-now"), fixed.head, fixed.ev, fixed.ev ? "네이버 블로그 후기 기준" : "");
    else $("d-now").replaceChildren(p("reason-basis", "고정 문장 없음 → 지금은 서버 추천 문장(blurb)이 나가요"));

    const box = $("d-ai");
    box.classList.add("wait");
    box.replaceChildren(p("reason-basis", "AI가 후기를 읽는 중…"));
    $("d-meta").textContent = "";
    $("d-go").disabled = true;
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ exhibition: name, who: state.who, minutes: Number(state.time), topics: state.topics, paid: state.paid }),
      });
      const r = await res.json();
      if (r.reason) {
        fill(box, r.reason, r.evidence.replace(/중 (\d+개)/, "중 **$1**"), "네이버 블로그 후기 기준");
        $("d-meta").textContent = "근거 후기 번호 " + r.source_ids.join(", ") + " (화면에는 안 보이는 칸) · " + r.model;
      } else {
        if (fixed) fill(box, fixed.head, fixed.ev, fixed.ev ? "네이버 블로그 후기 기준" : "");
        else box.replaceChildren(p("reason-basis", "고정 문장 없음"));
        $("d-meta").textContent = "fallback: " + (FALLBACK_WHY[r.why] || r.why || r.error) + " → 고정 문장을 보여 줘요"
          + (r.draft && r.draft.reason ? " · 막힌 AI 문장: \"" + r.draft.reason + "\"" : "");
      }
    } catch (e) {
      box.replaceChildren(p("reason-basis", "서버에 연결하지 못했어요 (ai-demo/serve.mjs로 열었는지 확인)"));
    } finally {
      box.classList.remove("wait");
      $("d-go").disabled = !ready();
    }
  }
  bind();
})();
