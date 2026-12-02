// 화면 배치와 동작만 담당한다. 전시명·추천 문장·숫자는 서버 응답을 칸에 꽂기만 한다.
(function () {
  const $ = (id) => document.getElementById(id);
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  const state = {
    dateMode: "today",
    date: "",
    who: "", time: "", paid: "", from: "",
    tastes: [],
    agree: false,
    lastPayload: null,
    result: null,
    reaction: "",
    reactionReason: "",
  };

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
    return state.agree && state.who && state.time && state.paid && state.from && state.date >= ymd(new Date());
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
        if (name === "reaction") return chooseReaction(v);
        if (name === "reactionReason") return chooseReason(v);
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
        }
        renderSubmit();
      });
    });
  }

  // ---------- 추천 요청 ----------
  function buildPayload(exclude) {
    return {
      requestId: newRequestId(),
      type: "recommend",
      date: state.date,
      who: state.who,
      time: state.time,
      paid: state.paid,
      tastes: state.tastes.slice(),
      from: state.from,
      agree: state.agree === true,
      exclude: exclude || [],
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

  function infoLine(it) {
    const parts = [it.place, it.price];
    if (it.minutes !== "" && it.minutes != null) parts.push("약 " + it.minutes + "분");
    if (it.closing) parts.push("입장 마감 " + it.closing);
    return parts.filter(Boolean).join(" · ");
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
    body.appendChild(el("h2", "ex-title", it.title));

    const why = el("div", "why");
    if (it.match) why.appendChild(el("p", "why-match", it.match));
    why.appendChild(el("p", "why-reason", it.reason || "확인 못 함"));
    if (it.basis) why.appendChild(el("p", "why-basis", it.basis));
    body.appendChild(why);

    const tags = (it.tags || []).filter((t) => state.tastes.includes(t)).slice(0, 2);
    if (tags.length) {
      const tagBox = el("div", "tags");
      tags.forEach((t) => tagBox.appendChild(el("span", "tag", t)));
      body.appendChild(tagBox);
    }

    body.appendChild(el("p", "ex-info", infoLine(it)));

    if (it.tip) {
      const tip = el("p", "ex-tip");
      tip.appendChild(svgIcon('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>'));
      tip.appendChild(el("span", null, it.tip));
      body.appendChild(tip);
    }

    if (it.officialUrl) {
      const a = el("a", "ex-link", "ACC 공식 안내 보기 ↗");
      a.href = it.officialUrl;
      a.target = "_blank";
      a.rel = "noopener";
      body.appendChild(a);
    }

    card.appendChild(body);
    return card;
  }

  function renderResult() {
    const r = state.result;
    $("r-situation").textContent = r.situation ? withMyeon(r.situation) : "";
    $("r-title").textContent = r.items.length > 1 ? "이 전시들이에요" : "이 전시예요";
    $("r-note").hidden = !r.note;
    $("r-note-text").textContent = r.note || "";

    const box = $("r-cards");
    box.innerHTML = "";
    r.items.slice(0, 2).forEach((it, i, arr) => box.appendChild(renderCard(it, i, arr.length)));

    state.reaction = "";
    state.reactionReason = "";
    renderReaction();
  }

  function renderReaction() {
    setPressed("reaction", [state.reaction]);
    setPressed("reactionReason", [state.reactionReason]);
    $("reason-wrap").hidden = state.reaction !== "별로예요";
    $("btn-other").hidden = !(state.reaction === "별로예요" && state.reactionReason);
    $("btn-share").disabled = !state.reaction;
  }

  function sendReaction() {
    const payload = {
      requestId: state.result.requestId,
      type: "reaction",
      agree: true,
      reaction: state.reaction,
    };
    if (state.reaction === "별로예요" && state.reactionReason) payload.reactionReason = state.reactionReason;
    Api.post(payload).then((res) => {
      if (res && res.error) console.warn("반응 저장 실패", res.error);
    }).catch((err) => console.warn("반응 저장 실패", err));
  }

  function chooseReaction(v) {
    state.reaction = v;
    if (v !== "별로예요") state.reactionReason = "";
    renderReaction();
    sendReaction();
  }

  function chooseReason(v) {
    state.reactionReason = v;
    renderReaction();
    sendReaction();
  }

  async function share() {
    const r = state.result;
    const url = location.origin + location.pathname;
    const text = withMyeon(r.situation || "") + " " + r.items.map((i) => i.title).join(", ");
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

    $("btn-start").addEventListener("click", () => show("input"));
    $("btn-recommend").addEventListener("click", () => { if (canSubmit()) sendRecommend(buildPayload([])); });
    $("btn-other").addEventListener("click", () => {
      const shown = state.result.items.map((i) => i.id);
      sendRecommend(buildPayload(shown));
    });
    $("btn-share").addEventListener("click", share);
    $("btn-redo").addEventListener("click", () => backToInput(false));
    $("e-retry").addEventListener("click", () => sendRecommend(state.lastPayload));
    $("e-link").addEventListener("click", (e) => backToInput(e.currentTarget.dataset.action === "date"));

    show("start");
    Api.posters()
      .then((res) => Slider.set((res && res.posters) || []))
      .catch((err) => { console.warn("포스터 불러오기 실패", err); Slider.set([]); });
  }

  init();
})();
