// 화면 배치와 동작, 문장 조합을 담당한다. 전시 정보·추천 결과(계산)는 서버(Code.gs) 응답을 그대로 쓴다.
(function () {
  const $ = (id) => document.getElementById(id);
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  const state = {
    dateMode: "today",
    date: "",
    who: "", time: "", paid: "",
    tastes: [],
    agree: false,
    lastPayload: null,
    inputAt: 0,
    result: null,
    resultAt: 0,
    expect: "", friend: "",
    why: [], rwhy: [],
    surveyDone: false,
  };
  const ETC = "기타 (직접 입력)";

  // 버튼이 서버에 보내는 값(data-value)은 팀 설문 값. 화면 글자는 버튼에 적힌 글자를 쓴다
  function label(group, value) {
    const b = document.querySelector('[data-group="' + group + '"] [data-value="' + value + '"]');
    return b ? b.textContent.trim() : String(value);
  }

  // ---------- 공통 ----------
  function show(name) {
    document.querySelectorAll(".screen").forEach((s) => { s.hidden = s.id !== "screen-" + name; });
    window.scrollTo(0, 0);
    if (name === "start") Slider.start(); else Slider.stop();
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svgIcon(paths) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "ico");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = paths;
    return s;
  }

  function newRequestId() {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => chars[b % chars.length]).join("");
  }

  function ymd(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return d; }

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2000);
  }

  // 보기 그룹 선택 표시
  function setPressed(group, values) {
    document.querySelectorAll('[data-group="' + group + '"] .opt').forEach((b) => {
      b.setAttribute("aria-pressed", values.includes(b.dataset.value) ? "true" : "false");
    });
  }

  // ---------- 시작 화면: 포스터 슬라이드 ----------
  const Slider = (function () {
    const box = $("slider"), dotsBox = $("dots");
    let slides = [], dots = [], cur = 0, timer = null, running = false;

    function layout() {
      const n = slides.length;
      slides.forEach((s, i) => {
        let d = i - cur;
        if (d > n / 2) d -= n;
        if (d < -n / 2) d += n;
        s.style.transform = "translateX(calc(-50% + " + d * 108 + "%)) scale(" + (d === 0 ? 1 : 0.88) + ")";
        s.className = "slide " + (d === 0 ? "is-current" : Math.abs(d) === 1 ? "is-side" : "is-far");
        s.setAttribute("aria-hidden", d === 0 ? "false" : "true");
      });
      dots.forEach((dt, i) => dt.classList.toggle("on", i === cur));
    }

    function go(step) {
      if (!slides.length) return;
      cur = (cur + step + slides.length) % slides.length;
      layout();
    }

    function schedule(delay) {
      clearTimeout(timer);
      if (!running || slides.length < 2) return;
      timer = setTimeout(function tick() {
        go(1);
        timer = setTimeout(tick, 3500);
      }, delay);
    }

    // 손으로 밀기: 넘긴 뒤 6초 쉬었다가 다시 자동
    let startX = null;
    box.addEventListener("pointerdown", (e) => { startX = e.clientX; });
    box.addEventListener("pointerup", (e) => {
      if (startX == null) return;
      const dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) < 40) return;
      go(dx < 0 ? 1 : -1);
      schedule(6000);
    });
    box.addEventListener("pointercancel", () => { startX = null; });

    return {
      set(posters) {
        box.querySelectorAll(".slide").forEach((s) => s.remove());
        dotsBox.innerHTML = "";
        slides = posters.map((p) => {
          const s = el("div", "slide");
          if (p.image) {
            const img = el("img");
            img.src = p.image;
            img.alt = "";
            img.draggable = false;
            s.appendChild(img);
          }
          box.appendChild(s);
          return s;
        });
        dots = posters.map(() => dotsBox.appendChild(el("span", "dot")));
        cur = 0;
        layout();
        schedule(3500);
      },
      start() { running = true; schedule(3500); },
      stop() { running = false; clearTimeout(timer); },
    };
  })();

  // ---------- 입력 화면 ----------
  function dateText() {
    const d = new Date(state.date + "T00:00:00");
    const label = state.date === ymd(new Date()) ? "오늘 " : state.date === ymd(addDays(1)) ? "내일 " : "";
    return label + "(" + (d.getMonth() + 1) + "/" + d.getDate() + " " + WEEK[d.getDay()] + ")";
  }

  function renderDate() {
    $("date-text").textContent = dateText();
    setPressed("dateMode", [state.dateMode]);
    $("date-input").hidden = state.dateMode !== "pick";
  }

  function setDateMode(mode) {
    state.dateMode = mode;
    if (mode === "today") state.date = ymd(new Date());
    if (mode === "tomorrow") state.date = ymd(addDays(1));
    if (mode === "pick") {
      const inp = $("date-input");
      inp.min = ymd(new Date());
      inp.value = state.date;
      try { inp.showPicker && inp.showPicker(); } catch (_) { /* 일부 브라우저는 막음 */ }
    }
    renderDate();
  }

  function canSubmit() {
    return state.agree && state.who && state.time && state.paid && state.date >= ymd(new Date());
  }
  function renderSubmit() { $("btn-recommend").disabled = !canSubmit(); }

  function bindOptions() {
    document.querySelectorAll("[data-group]").forEach((group) => {
      const name = group.dataset.group;
      const multi = Number(group.dataset.multi || 0);
      group.addEventListener("click", (e) => {
        const b = e.target.closest(".opt");
        if (!b) return;
        const v = b.dataset.value;
        if (name === "dateMode") return setDateMode(v);
        if (multi) {
          const list = state[name];
          const i = list.indexOf(v);
          if (i >= 0) list.splice(i, 1);
          else if (list.length < multi) list.push(v);
          else { list.shift(); list.push(v); } // 3개째를 누르면 가장 먼저 고른 것을 뺀다
          setPressed(name, list);
        } else {
          state[name] = v;
          setPressed(name, [v]);
          if (name === "expect") { state.why.length = 0; renderWhy(); }
        }
        renderSubmit();
      });
    });
  }

  // ---------- 추천 요청 ----------
  // 받는 쪽 이름은 팀 설문 화면(getRecommendation)과 같다. 버튼 글자는 서버(Api.gs API_ALIAS)가 설문 값으로 바꾼다
  function buildPayload() {
    return {
      type: "recommend",
      rid: newRequestId(),
      companion: state.who,
      minutes: Number(state.time),
      topics: state.tastes.slice(),
      paid: state.paid,
      date: state.date,
      src: "pages",
      seconds: state.inputAt ? Math.round((Date.now() - state.inputAt) / 1000) : "",
    };
  }

  async function sendRecommend(payload) {
    state.lastPayload = payload;
    show("loading");
    let res;
    try {
      res = await Api.post(payload);
    } catch (err) {
      console.warn(err);
      return showError("fail");
    }
    if (!res || res.error) return showError(res ? res.error : "fail");
    if (!Array.isArray(res.items) || !res.items.length) return showError("no_match");
    state.result = res;
    state.resultAt = Date.now();
    state.surveyDone = false;
    renderResult();
    show("result");
  }

  // ---------- 결과 화면 ----------
  // "가족과 1시간 · 무료만" → "…무료만이면" / "…유료도 OK" → "…유료도 OK면"
  function withMyeon(s) {
    const c = s.charCodeAt(s.length - 1);
    if (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) return s + "이면";
    return s + "면";
  }

  function hasBatchim(s) {
    const c = s.charCodeAt(s.length - 1);
    return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0;
  }
  function whoWith() {
    const w = label("who", state.who);
    return w === "혼자" ? w : w + (hasBatchim(w) ? "과" : "와");
  }

  // ---------- 문장 조합 (여기 글자만 바꾸면 화면 문장이 바뀐다) ----------
  // 맨 위: "혼자 1시간 · 무료만이면"
  function situationText() {
    return withMyeon(whoWith() + " " + label("time", state.time) + " · " + label("paid", state.paid));
  }
  // 이유 상자 첫 줄: "혼자, 체험을 고른 당신!" / 주제 안 고르면 "혼자 온 당신!"
  function matchText() {
    if (!state.tastes.length) return whoWith() + " 온 당신!";
    const last = state.tastes[state.tastes.length - 1];
    return label("who", state.who) + ", " + state.tastes.join(" · ") + (hasBatchim(last) ? "을" : "를") + " 고른 당신!";
  }
  // 알림 한 줄: 유료도 괜찮다고 했는데 무료 전시만 나왔을 때
  function noteText(items) {
    if (state.paid !== "괜찮음" || !state.tastes.length) return "";
    return items.every((it) => !(it.data && it.data.paid)) ? "유료까지 봤는데 지금 상황엔 무료 전시가 더 잘 맞아요" : "";
  }
  function md(ymdStr) { return Number(ymdStr.slice(5, 7)) + "/" + Number(ymdStr.slice(8, 10)); }

  // ---------- 카드 정보 가공 (팀 설문 화면 Index.html card()와 같은 규칙) ----------
  // 서버는 카드 정보(it.card = Index.html D[전시])를 통째로 준다. 무엇을 어떻게 보여줄지는 여기서 정한다
  const NEW_DAYS = 14;
  const COMBO_TIP = "통합관람권(인상파+식객) 15,000원, 식객 매표소 구매";
  function hm(m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  // 좌상단 시간: 입장 마감 / 관람 마감 (수·토는 늦게 닫음) / 월요일 휴관
  function hoursBadge(d, w) {
    if (w === 1) return "월요일 휴관";
    if (!d.close) return "";
    const val = typeof d.entry === "string" ? d.entry : hm((w === 3 || w === 6 ? d.close[1] : d.close[0]) * 60 + (d.entry || 0));
    return (d.entry != null ? "입장 마감 " : "관람 마감 ") + val;
  }
  function isNew(d, day) { return !!(d.start && day >= d.start && (new Date(day) - new Date(d.start)) / 864e5 < NEW_DAYS); }
  function tipsOf(d) { return (d.combo ? [COMBO_TIP] : []).concat(d.tips || []); }

  // 카드 위 작은 표시: 입장 마감 · 새 전시 · 휴실 · 종료
  function badges(it, day) {
    const d = it.card || {}, w = new Date(day + "T00:00:00").getDay(), out = [];
    const h = hoursBadge(d, w);
    if (h) out.push(h);
    if (isNew(d, day)) out.push("새 전시");
    if (d.closed && day <= d.closed[1]) out.push(md(d.closed[0]) + "~" + md(d.closed[1]) + " 휴실");
    if (d.end) out.push(day === d.end ? "당일 종료" : md(d.end) + " 종료");
    return out;
  }

  function renderCard(it, idx, total) {
    const card = el("article", "ex-card");

    const poster = el("div", "ex-poster");
    if (it.image) {
      const img = el("img");
      img.src = it.image;
      img.alt = "";
      img.loading = "lazy";
      img.onerror = () => img.remove();
      poster.appendChild(img);
    }
    card.appendChild(poster);

    const body = el("div", "ex-body");
    if (total > 1) body.appendChild(el("span", "ex-num", String(idx + 1)));
    const d = it.card || {};
    const marks = badges(it, state.result.result.date);
    if (marks.length) {
      const mb = el("div", "marks");
      marks.forEach((m) => mb.appendChild(el("span", "mark" + (m === "월요일 휴관" ? " off" : ""), m)));
      body.appendChild(mb);
    }
    body.appendChild(el("h2", "ex-title", d.t || it.name));

    if ((d.tags || []).length) {
      const tagBox = el("div", "tags");
      d.tags.forEach((t) => tagBox.appendChild(el("span", "tag", "#" + t)));
      body.appendChild(tagBox);
    }

    if (d.m) body.appendChild(el("p", "ex-info", d.m));

    // 이유 상자: 고른 조건(페이지 문장) + 추천 이유(Code.gs). 후기 숫자 문장은 로직이 없어 비워 둠
    const why = el("div", "why");
    why.appendChild(el("p", "why-match", matchText()));
    if (it.blurb) why.appendChild(el("p", "why-reason", it.blurb));
    body.appendChild(why);

    const tips = tipsOf(d);
    if (tips.length) {
      const tip = el("div", "ex-tip");
      const head = el("p", "tip-head");
      head.appendChild(svgIcon('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>'));
      head.appendChild(el("span", null, "관람 Tip"));
      tip.appendChild(head);
      const ul = el("ul", "tip-list");
      tips.forEach((t) => ul.appendChild(el("li", null, t)));
      tip.appendChild(ul);
      body.appendChild(tip);
    }

    if (d.url) {
      const a = el("a", "ex-link", "ACC 공식 안내 보기 ↗");
      a.href = d.url;
      a.target = "_blank";
      a.rel = "noopener";
      body.appendChild(a);
    }

    card.appendChild(body);
    return card;
  }

  function renderResult() {
    const r = state.result;
    const note = noteText(r.items);
    $("r-situation").textContent = situationText();
    $("r-title").textContent = r.items.length > 1 ? "이 전시들이에요" : "이 전시예요";
    const day = r.result.date, w = WEEK[new Date(day + "T00:00:00").getDay()];
    $("r-summary").textContent = "추천 전시 " + r.items.length + "개 · " + md(day) + " (" + w + ") 기준 · 이동 포함 약 " + r.result.totalMin + "분";
    $("r-note").hidden = !note;
    $("r-note-text").textContent = note;

    const box = $("r-cards");
    box.innerHTML = "";
    r.items.forEach((it, i, arr) => box.appendChild(renderCard(it, i, arr.length)));

  }

  // ---------- 사후 설문 · 다시 고르기 (팀 설문 화면과 같은 흐름, 저장은 Code.gs 함수) ----------
  // 보기 목록은 추천 응답의 choices(= Code.gs GOOD/BAD)를 그대로 쓴다
  function checkList(box, items, picked, etcInput) {
    box.innerHTML = "";
    items.forEach((t) => {
      const b = el("button", "opt left", t);
      b.type = "button";
      b.setAttribute("aria-pressed", picked.includes(t) ? "true" : "false");
      b.addEventListener("click", () => {
        const k = picked.indexOf(t);
        if (k >= 0) picked.splice(k, 1); else picked.push(t);
        b.setAttribute("aria-pressed", picked.includes(t) ? "true" : "false");
        etcInput.hidden = !picked.includes(ETC);
      });
      box.appendChild(b);
    });
    etcInput.hidden = !picked.includes(ETC);
  }

  function renderWhy() {
    const card = $("why-card");
    if (!state.expect) { card.hidden = true; return; }
    const good = Number(state.expect) >= 4;
    card.hidden = false;
    $("why-q").textContent = good ? "어떤 점이 좋았나요?" : "어떤 점이 아쉬웠나요?";
    const ch = state.result.choices || { good: [], bad: [] };
    checkList($("why-opts"), good ? ch.good : ch.bad, state.why, $("why-etc"));
  }

  function openPost() {
    if (state.surveyDone) return show("done");
    state.expect = ""; state.friend = ""; state.why = [];
    setPressed("expect", []); setPressed("friend", []);
    $("why-etc").value = ""; $("post-msg").textContent = "";
    $("btn-post-send").disabled = false; $("btn-post-send").textContent = "제출하고 마치기";
    renderWhy();
    show("post");
  }

  function answers() {
    const p = state.lastPayload;
    return { rid: p.rid, companion: p.companion, minutes: p.minutes, topics: p.topics, paid: p.paid, date: p.date, src: p.src };
  }

  async function sendPost() {
    const msg = $("post-msg"), etc = $("why-etc").value.trim();
    if (!state.expect) return (msg.textContent = "1번(기대에 잘 맞았나요?)에 답해 주세요");
    if (!state.why.length) return (msg.textContent = "2번에서 하나 이상 골라 주세요");
    if (state.why.includes(ETC) && !etc) return (msg.textContent = "'기타'를 골랐다면 내용을 적어 주세요");
    if (!state.friend) return (msg.textContent = "3번(친구에게 권할 생각)에 답해 주세요");
    msg.textContent = "";
    const btn = $("btn-post-send");
    btn.disabled = true; btn.textContent = "보내는 중…";
    const payload = Object.assign(answers(), {
      type: "survey", expect: Number(state.expect), why: state.why.slice(), whyEtc: state.why.includes(ETC) ? etc : "",
      friend: Number(state.friend), seconds: state.lastPayload.seconds,
      seconds2: state.inputAt ? Math.round((Date.now() - state.inputAt) / 1000) : "",
    });
    try {
      const res = await Api.post(payload);
      if (res && res.error) throw new Error(res.message || "저장하지 못했어요");
      state.surveyDone = true;
      show("done");
    } catch (err) {
      msg.textContent = "보내지 못했어요: " + err.message;
      btn.disabled = false; btn.textContent = "다시 보내기";
    }
  }

  function openRetry() {
    state.rwhy = [];
    $("retry-etc").value = ""; $("retry-msg").textContent = "";
    $("btn-retry-send").disabled = false;
    checkList($("retry-opts"), (state.result.choices || {}).bad || [], state.rwhy, $("retry-etc"));
    show("retry");
  }

  function sendRetry() {
    const msg = $("retry-msg"), etc = $("retry-etc").value.trim();
    if (!state.rwhy.length) return (msg.textContent = "아쉬운 점을 하나 이상 골라 주세요");
    if (state.rwhy.includes(ETC) && !etc) return (msg.textContent = "'기타'를 골랐다면 내용을 적어 주세요");
    const payload = Object.assign(answers(), { type: "retry", why: state.rwhy.slice(), whyEtc: state.rwhy.includes(ETC) ? etc : "" });
    // 팀 설문 화면처럼 기다리지 않고 바로 질문 화면으로 (실패하면 1초·3초 뒤 다시 보냄)
    (function go(t) {
      Api.post(payload).then((res) => { if (res && res.error) throw new Error(res.message); })
        .catch((err) => { if (t < 2) setTimeout(() => go(t + 1), t ? 3000 : 1000); else console.warn("다시 고르기 저장 실패", err); });
    })(0);
    backToInput(false);
  }

  async function share() {
    const r = state.result;
    const url = location.origin + location.pathname;
    const text = situationText() + " " + r.items.map((i) => (i.card && i.card.t) || i.name).join(", ");
    if (navigator.share) {
      try { await navigator.share({ title: "OUR ACC JOURNEY", text, url }); } catch (_) { /* 취소 */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("주소를 복사했어요");
    } catch (_) {
      toast("주소: " + url);
    }
  }

  // ---------- 오류·빈 결과 ----------
  function showError(code) {
    const retry = $("e-retry"), link = $("e-link");
    retry.hidden = true;
    link.hidden = true;
    if (code === "no_match") {
      $("e-text").textContent = "고른 조건에 맞는 전시가 없어요";
      link.textContent = "조건 바꾸기";
      link.dataset.action = "input";
      link.hidden = false;
    } else if (code === "closed") {
      $("e-text").textContent = "그날은 ACC 휴관일이에요";
      link.textContent = "날짜 바꾸기";
      link.dataset.action = "date";
      link.hidden = false;
    } else if (code === "invalid") {
      $("e-text").textContent = "추천을 불러오지 못했어요";
      link.textContent = "조건 바꾸기";
      link.dataset.action = "input";
      link.hidden = false;
    } else {
      $("e-text").textContent = "추천을 불러오지 못했어요";
      retry.hidden = false;
    }
    show("error");
  }

  function backToInput(openDate) {
    show("input");
    if (openDate) toggleDate(true);
  }

  function toggleDate(open) {
    const btn = $("date-toggle");
    const next = open != null ? open : btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(next));
    $("date-body").hidden = !next;
  }

  // ---------- 연결 ----------
  function init() {
    state.date = ymd(new Date());
    renderDate();
    bindOptions();

    $("date-toggle").addEventListener("click", () => toggleDate());
    $("date-input").addEventListener("change", (e) => {
      if (e.target.value && e.target.value >= ymd(new Date())) state.date = e.target.value;
      else e.target.value = state.date;
      renderDate();
      renderSubmit();
    });
    $("agree").addEventListener("change", (e) => { state.agree = e.target.checked; renderSubmit(); });

    $("btn-start").addEventListener("click", () => { state.inputAt = Date.now(); show("input"); });
    $("btn-recommend").addEventListener("click", () => { if (canSubmit()) sendRecommend(buildPayload()); });
    $("btn-share").addEventListener("click", share);
    $("btn-redo").addEventListener("click", openRetry);
    $("btn-survey").addEventListener("click", openPost);
    $("btn-post-send").addEventListener("click", sendPost);
    $("btn-retry-send").addEventListener("click", sendRetry);
    $("btn-retry-skip").addEventListener("click", () => backToInput(false));
    document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => show(b.dataset.back)));
    $("e-retry").addEventListener("click", () => sendRecommend(state.lastPayload));
    $("e-link").addEventListener("click", (e) => backToInput(e.currentTarget.dataset.action === "date"));

    show("start");
    Api.posters()
      .then((res) => Slider.set((res && res.posters) || []))
      .catch((err) => { console.warn("포스터 불러오기 실패", err); Slider.set([]); });
  }

  init();
})();
