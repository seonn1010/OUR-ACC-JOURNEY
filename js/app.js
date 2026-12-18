// 화면 배치와 동작, 문장 조합을 담당한다. 전시 정보·추천 결과(계산)는 서버(Code.gs) 응답을 그대로 쓴다.
(function () {
  const $ = (id) => document.getElementById(id);
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  const state = {
    dateMode: "today",
    date: "",
    calMonth: null,   // 달력에 보이는 달의 1일
    who: "", time: "", paid: "",
    tastes: [],
    agree: false,
    lastPayload: null,
    shown: null,   // 지금 화면에 보이는 결과를 받은 요청 (2026-12-16)
    inputAt: 0,
    result: null,
    resultAt: 0,
    expect: "",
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
    if (name !== "result") closeSheet(true);
    scoreBar(name === "result");
    if (name === "result") requestAnimationFrame(fitPlaces);
    if (name === "input") checkDate();
    if (name === "result" && onRedo()) history.back();   // 다시 고르기 기록은 결과로 오면 지운다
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
  // ACC 휴관일: 매주 월요일, 1월 1일 (2026-12-17). 휴관일은 고를 수 없다. 바뀌면 설문 화면 Index.html의 closedDay도 같이 고친다
  function closedDay(day) { return new Date(day + "T00:00:00").getDay() === 1 || day.slice(5) === "01-01"; }
  function nextOpen() { let n = 0; while (closedDay(ymd(addDays(n)))) n++; return n; }   // 오늘부터 며칠 뒤에 여는지
  // 관람일이 지났거나 휴관일이면 가장 가까운 여는 날로 맞춘다 (화면을 켜 둔 채 날이 바뀐 경우 포함)
  function checkDate() {
    const n = nextOpen();
    if (!state.date || state.date < ymd(new Date()) || closedDay(state.date)) {
      state.date = ymd(addDays(n));
      state.dateMode = n === 0 ? "today" : n === 1 ? "tomorrow" : "pick";
    } else if (state.dateMode !== "pick") {
      state.dateMode = state.date === ymd(new Date()) ? "today" : state.date === ymd(addDays(1)) ? "tomorrow" : "pick";
    }
    const open = new Date(state.date + "T00:00:00"), next = addDays(n);
    if (state.dateMode === "pick") state.calMonth = new Date(open.getFullYear(), open.getMonth(), 1);
    $("closed-note").hidden = n === 0;
    if (n) $("closed-note").textContent = "오늘은 휴관일이에요. " + (n === 1 ? "내일" : (next.getMonth() + 1) + "/" + next.getDate()) + "(" + WEEK[next.getDay()] + ")부터 볼 수 있어요";
    renderDate();
    renderSubmit();
  }

  function dateText() {
    const d = new Date(state.date + "T00:00:00");
    const label = state.date === ymd(new Date()) ? "오늘 " : state.date === ymd(addDays(1)) ? "내일 " : "";
    return label + "(" + (d.getMonth() + 1) + "/" + d.getDate() + " " + WEEK[d.getDay()] + ")";
  }

  function renderDate() {
    $("date-text").textContent = dateText();
    setPressed("dateMode", [state.dateMode]);
    ["today", "tomorrow"].forEach((mode, n) => {
      const b = document.querySelector('[data-group="dateMode"] [data-value="' + mode + '"]');
      b.disabled = closedDay(ymd(addDays(n)));
      b.textContent = (n ? "내일" : "오늘") + (b.disabled ? " 휴관" : "");
    });
    $("cal").hidden = state.dateMode !== "pick";
    if (state.dateMode === "pick") renderCal();
  }

  // 달력: 오늘부터 1년 (서버 Code.gs visitDate_가 받는 범위)
  function renderCal() {
    const box = $("cal"), first = state.calMonth, y = first.getFullYear(), m = first.getMonth();
    const min = ymd(new Date()), max = ymd(addDays(365));
    const head = el("div", "cal-head"), grid = el("div", "cal-grid");
    const move = (step, text, label, off) => {
      const b = el("button", "cal-move", text);
      b.type = "button"; b.disabled = off; b.setAttribute("aria-label", label);
      b.addEventListener("click", () => { state.calMonth = new Date(y, m + step, 1); renderCal(); });
      return b;
    };
    const title = el("span", null, y + "년 " + (m + 1) + "월");
    title.setAttribute("aria-live", "polite");
    head.append(move(-1, "‹", "이전 달", ymd(first) <= min), title, move(1, "›", "다음 달", ymd(new Date(y, m + 1, 1)) > max));
    WEEK.forEach((w) => grid.appendChild(el("span", "cal-week", w)));
    for (let i = 0; i < first.getDay(); i++) grid.appendChild(el("span"));
    for (let d = 1, last = new Date(y, m + 1, 0).getDate(); d <= last; d++) {
      const date = new Date(y, m, d), day = ymd(date), closed = closedDay(day);
      const b = el("button", "cal-day" + (closed ? " closed" : ""), d);
      b.type = "button";
      b.disabled = closed || day < min || day > max;
      b.setAttribute("aria-pressed", day === state.date ? "true" : "false");
      b.setAttribute("aria-label", (m + 1) + "월 " + d + "일 " + WEEK[date.getDay()] + "요일" + (closed ? " 휴관" : ""));
      b.addEventListener("click", () => { state.date = day; renderDate(); renderSubmit(); toggleDate(false); $("date-toggle").focus({ preventScroll: true }); });
      grid.appendChild(b);
    }
    box.replaceChildren(head, grid, el("p", "cal-note", "월요일과 1월 1일은 휴관이에요"));
  }

  function setDateMode(mode) {
    state.dateMode = mode;
    if (mode === "today") state.date = ymd(new Date());
    if (mode === "tomorrow") state.date = ymd(addDays(1));
    if (mode === "pick") {
      const d = new Date(state.date + "T00:00:00");
      state.calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    }
    renderDate();
  }

  function canSubmit() {
    return state.agree && state.who && state.time && state.paid && state.date >= ymd(new Date()) && !closedDay(state.date);
  }
  function renderSubmit() { $("btn-recommend").disabled = !canSubmit(); }

  // 퍼널 이벤트 이름 (어드민 인스타 퍼널의 질문별 응답률)
  const QUESTION_EVENT = { who: "q_who", time: "q_time", tastes: "q_topic", paid: "q_paid" };

  function bindOptions() {
    document.querySelectorAll("[data-group]").forEach((group) => {
      const name = group.dataset.group;
      const multi = Number(group.dataset.multi || 0);
      group.addEventListener("click", (e) => {
        const b = e.target.closest(".opt");
        if (!b) return;
        const v = b.dataset.value;
        if (name === "dateMode") return setDateMode(v);
        if (QUESTION_EVENT[name]) Api.event(QUESTION_EVENT[name]);
        if (multi) {
          const list = state[name];
          const i = list.indexOf(v);
          if (i >= 0) list.splice(i, 1);
          else if (list.length < multi) list.push(v);
          else return;   // 2026-12-17: 다 고르면 나머지는 못 누름 (설문 화면과 같음)
          setPressed(name, list);
          group.querySelectorAll(".opt").forEach((o) => { o.disabled = list.length >= multi && !list.includes(o.dataset.value); });
        } else {
          state[name] = v;
          setPressed(name, [v]);
          if (name === "expect") setExpect(v);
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
      src: new URLSearchParams(location.search).get("src") || "pages",   // 유입 경로별 링크(?src=insta, ?src=community). 없으면 pages
      seconds: state.inputAt ? Math.round((Date.now() - state.inputAt) / 1000) : "",
    };
  }

  // ---------- 다른 전시 볼래요 (1시간만, 2026-12-16) ----------
  // 본 전시 이름(seen)을 함께 보내면 서버(Code.gs recommend)가 그 전시를 빼고 다음 순위를 준다. 점수 계산은 그대로다
  function leftCount() { const r = state.result && state.result.result; return (r && r.left) || 0; }
  function shownNames() { return (state.shown.seen || []).concat(state.result.items.map((it) => it.name)); }
  function sameAnswers(a, b) {
    const key = (p) => JSON.stringify([p.companion, p.minutes, p.topics.slice().sort(), p.paid, p.date]);
    return !!a && !!b && key(a) === key(b);
  }
  // 조건을 똑같이 다시 넣어도 다음 전시가 나온다. 조건이 바뀌었거나 끝까지 봤으면 1등부터
  function withSeen(payload) {
    if (payload.minutes === 60 && leftCount() && sameAnswers(payload, state.shown)) payload.seen = shownNames();
    return payload;
  }
  let otherBusy = false;
  async function otherShow() {
    if (otherBusy || !leftCount()) return;
    otherBusy = true;
    const payload = Object.assign({}, state.shown, { rid: newRequestId(), seen: shownNames() });
    show("loading");
    try {
      const res = await Api.post(payload);
      if (!res || res.error || !Array.isArray(res.items) || !res.items.length) throw new Error((res && res.error) || "empty");
      state.lastPayload = payload;
      applyResult(res);
    } catch (err) {
      console.warn(err);
      show("result");   // 보던 전시는 그대로 둔다
      toast("다른 전시를 불러오지 못했어요. 다시 눌러 주세요");
    } finally {
      otherBusy = false;
    }
  }
  function applyResult(res) {
    state.result = res;
    state.shown = state.lastPayload;
    state.resultAt = Date.now();
    state.surveyDone = false;
    resetPost();
    renderResult();
    show("result");
  }

  async function sendRecommend(payload) {
    state.lastPayload = payload;
    show("loading");
    let res;
    try {
      res = await Api.post(payload);
    } catch (err) {
      console.warn(err);
      if (state.lastPayload === payload) showError("fail");
      return;
    }
    if (state.lastPayload !== payload) return;   // 기다리다 뒤로 가기로 보던 결과에 돌아간 경우
    if (!res || res.error) return showError(res ? res.error : "fail");
    if (!Array.isArray(res.items) || !res.items.length) return showError("no_match");
    applyResult(res);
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
  // 맨 위: "혼자 1시간 · 무료만이면" (관심 주제는 길어져서 넣지 않음, 2026-12-16)
  function situationText() {
    return withMyeon(whoWith() + " " + label("time", state.time) + " · " + label("paid", state.paid));
  }
  // 추천 이유 첫 줄 (안 1, 2026-12-04): 아래 큰 글씨와 한 문장으로 이어지게 "~라면," 꼴로 만든다
  //   주제 "명화·그림을 좋아한다면," / 동행 "친구·커플과 왔다면," / 그 밖의 좋은 점 "다녀온 분들 말로는," / 새 전시·곧 끝남 "일정을 보면,"
  const LEAD = { review: "다녀온 분들 말로는,", schedule: "일정을 보면," };
  function topicLead(topics) {
    const last = topics[topics.length - 1];
    return topics.join(" · ") + (hasBatchim(last) ? "을" : "를") + " 좋아한다면,";
  }
  function companionLead() { return whoWith() + " 왔다면,"; }
  // 서버 이유가 아닌 문장(js/reasons.js, blurb)의 첫 줄: 고른 주제, 없으면 동행
  function reasonLabelText() { return state.tastes.length ? topicLead(state.tastes) : companionLead(); }
  // 서버 후기 문장 속 말 → 관심 주제 (Code.gs REASON_POOL pts의 둘째·넷째 칸과 같아야 한다. 웹앱 v21)
  //   이 표에 없는 말이면 주제 근거가 아닌 것으로 본다
  const SAID_TOPIC = {
    "명화·그림": ["원화를 직접 본 게", "붓 터치·질감이", "색감·문양이", "그림·원화가"],
    "포토존·인증": ["사진·포토존이", "사진 찍기가"],
    "미디어·사운드": ["미디어아트가", "미디어아트·영상이", "미디어아트 연출이", "입체 소리가", "소리가 움직이는 게", "영상·소리가"],
    "체험": ["의상·악기 체험이", "QR 식탁 체험이", "향신료 향 맡기가", "VR 체험이", "바틱 도장 체험이", "색칠 체험이", "체험이"],
    "역사·문화": ["재현 공간이", "도자기·직물 공예가", "배 안 같은 공간이", "유물이", "여성들의 삶 이야기가", "역사·문화 이야기가"],
  };
  // 서버 이유 하나의 첫 줄
  //   서버가 이유마다 종류(type: 주제·동행·후기·일정)와 주제(topic)를 보내 주면 그 값으로 만든다 (짐작 없음)
  //   보내 주지 않으면(웹앱 v21~23) 후기 문장 속 말로 짐작한다
  function serverReasonLabel(x) {
    const ev = x.e || "";
    if (x.topic && state.tastes.includes(x.topic)) return topicLead([x.topic]);
    if (x.type === "동행") return companionLead();
    if (x.type === "일정") return LEAD.schedule;
    if (x.type) return LEAD.review;
    const t = state.tastes.find((k) => (SAID_TOPIC[k] || []).some((w) => ev.includes(" " + w + " 좋았다고")));
    if (t) return topicLead([t]);
    if (/다녀왔어요/.test(ev)) return companionLead();
    return /후기/.test(ev) ? LEAD.review : LEAD.schedule;
  }
  // 퍼센트는 빼고, 숫자만 굵게
  function evText(ev) { return String(ev || "").replace(/\s*\(\d+%\)/g, "").replace(/중 (\d+개)/, "중 **$1**"); }
  // 추천 이유 목록 [{label, head, ev, extra}] — 여러 개면 관람 팁처럼 넘어간다
  //   1) 서버 reasonSlides (Code.gs reasonList_, 웹앱 v21~): 전시마다 [{h, e, (type, topic)}, …]
  //   2) 서버 reasonHead / reasonEvidence (웹앱 v19~20): 한 개
  //   3) 둘 다 없으면 js/reasons.js 표 (고른 주제 → 동행 → "*") → 그것도 없으면 Code.gs 추천 문장(blurb)
  function reasonsOf(it) {
    const r = state.result.result || {}, i = it.rank - 1;
    const one = (x) => ({ label: serverReasonLabel(x), head: x.h, ev: evText(x.e) });
    if (Array.isArray(r.reasonSlides)) return (r.reasonSlides[i] || []).filter((x) => x && x.h).map(one);
    if (Array.isArray(r.reasonHead)) return r.reasonHead[i] ? [one({ h: r.reasonHead[i], e: (r.reasonEvidence || [])[i] })] : [];
    const t = (window.REASONS || {})[it.name] || {};
    for (const k of state.tastes.concat([state.who, "*"])) {
      if (t[k]) return [{ label: reasonLabelText(), head: t[k].head, ev: t[k].ev || "", extra: t[k].extra || "" }];
    }
    return it.blurb ? [{ label: reasonLabelText(), head: it.blurb, ev: "" }] : [];
  }
  // "후기 232개 중 **128개**가…" → 숫자만 굵게
  function richText(node, text) {
    String(text).split("**").forEach((part, i) => {
      if (part) node.appendChild(i % 2 ? el("b", null, part) : document.createTextNode(part));
    });
    return node;
  }
  // 알림 한 줄: 유료도 괜찮다고 했는데 무료 전시만 나왔을 때
  function noteText(items) {
    if (state.paid !== "괜찮음" || !state.tastes.length) return "";
    return items.every((it) => !(it.data && it.data.paid)) ? "유료까지 봤는데 지금 상황엔 무료 전시가 더 잘 맞아요" : "";
  }

  // ---------- 카드 정보 가공 (팀 설문 화면 Index.html card()와 같은 규칙) ----------
  // 서버는 카드 정보(it.card = Index.html D[전시])를 통째로 준다. 무엇을 어떻게 보여줄지는 여기서 정한다
  const COMBO_TIP = "통합관람권(인상파+식객) 15,000원, 식객 매표소 구매";
  function hm(m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  // 좌상단 시간: 입장 마감 / 관람 마감 (수·토는 늦게 닫음) / 월요일 휴관
  function hoursBadge(d, w) {
    if (w === 1) return "월요일 휴관";
    if (!d.close) return "";
    const val = typeof d.entry === "string" ? d.entry : hm((w === 3 || w === 6 ? d.close[1] : d.close[0]) * 60 + (d.entry || 0));
    return (d.entry != null ? "입장 마감 " : "관람 마감 ") + val;
  }
  // 왼쪽 위 배지 (2026-12-17, 설문 화면 Index.html badges()·isNew()와 같은 규칙): 시작 14일 안이면 새 전시, 휴실 기간, 종료일
  const NEW_DAYS = 14;
  function md(s) { return Number(s.slice(5, 7)) + "/" + Number(s.slice(8, 10)); }
  function badgesOf(d, day) {
    const out = [];
    if (d.start && day >= d.start && (new Date(day) - new Date(d.start)) / 864e5 < NEW_DAYS) out.push({ cls: "badge-new", text: "새 전시" });
    if (d.closed && day <= d.closed[1]) out.push({ cls: "badge", text: md(d.closed[0]) + "~" + md(d.closed[1]) + " 휴실" });
    if (d.end) out.push({ cls: "badge", text: day === d.end ? "당일 종료" : md(d.end) + " 종료" });
    return out;
  }
  function tipsOf(d) { return (d.combo ? [COMBO_TIP] : []).concat(d.tips || []); }

  // ---------- 결과 화면 (result-screen-spec.md, 2026-12-03) ----------
  // 포스터: 공공누리 이용 (출처 표시는 결과 아래 r-credit). false면 회색 자리
  const SHOW_RESULT_POSTER = true;
  // 가운데 포스터 위쪽 여백(px). 포스터 속 제목이 맨 위에 있어 띠에 안 가려지는 전시만 여기 적는다. 키는 포스터 id(파일 이름)
  // 서버 카드 정보에 posterOffset이 있으면 그 값을 먼저 쓴다. 없으면 8px
  const POSTER_OFFSET = {};
  const ICON = {
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    ticket: '<path d="M3 9V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>',
  };

  // 서버 응답(카드 정보 it.card, 전시 정보 it.data, 추천 문장 it.blurb)을 지시서의 칸 이름으로 바꾼다
  // 전시명·추천 문장·숫자는 여기 적지 않고 모두 응답에서 가져온다
  function view(it) {
    const d = it.card || {}, x = it.data || {};
    const day = state.result.result.date, w = new Date(day + "T00:00:00").getDay();
    const parts = String(d.m || "").split(" · ").map((s) => s.trim()).filter(Boolean);
    const fee = parts.slice(1).find((p) => /\d원|무료/.test(p)) || "";
    const min = parts.find((p) => /^\d+\s*분$/.test(p));
    const free = /무료/.test(fee) || (!fee && x.paid === false);
    return {
      id: it.id,
      title: d.t || it.name,
      tags: d.tags || [],
      image: SHOW_RESULT_POSTER ? it.image : "",
      posterOffset: d.posterOffset != null ? d.posterOffset : (POSTER_OFFSET[it.id] != null ? POSTER_OFFSET[it.id] : 8),
      officialUrl: d.url || "",
      place: parts[0] || "",
      price: free ? "무료" : (fee ? "유료\n" + fee : "유료"),
      minutes: x.minutes || (min ? parseInt(min, 10) : 0),
      closing: hoursBadge(d, w),
      badges: badgesOf(d, day),
      reasons: reasonsOf(it),
      tips: tipsOf(d),
    };
  }

  function banner(v, idx, total) {
    const b = el(v.officialUrl ? "a" : "div", "banner");
    if (v.officialUrl) {
      b.href = v.officialUrl;
      b.target = "_blank";
      b.rel = "noopener";
      b.setAttribute("aria-label", v.title + " ACC 공식 전시 안내 열기");
      b.addEventListener("click", () => Api.event("official_link"));
    }
    // 포스터: 뒤에는 같은 포스터를 크게 흐리게, 가운데는 자르지 않고 원본 비율로. 못 불러오면 둘 다 빼고 회색 자리
    if (v.image) {
      const bg = el("img", "banner-bg"), poster = el("img", "banner-poster");
      [bg, poster].forEach((img) => {
        img.src = v.image;
        img.alt = "";
        img.loading = "lazy";
        img.onerror = () => { bg.remove(); poster.remove(); };
      });
      poster.style.setProperty("--offset", v.posterOffset + "px");
      b.append(bg, poster);
    }
    if (v.badges.length) {
      const tl = el("span", "banner-badges");
      v.badges.forEach((x) => tl.appendChild(el("span", x.cls, x.text)));
      b.appendChild(tl);
    }
    if (v.officialUrl) b.appendChild(el("span", "banner-chip", "ACC 안내 ↗"));
    const band = el("span", "banner-band");
    band.appendChild(el("span", "banner-title", v.title));
    if (v.tags.length) {
      const tags = el("span", "tags");
      v.tags.forEach((t) => tags.appendChild(el("span", "tag", "#" + t)));
      band.appendChild(tags);
    }
    b.appendChild(band);
    return b;
  }

  function fact(icon, name, value, warn) {
    const f = el("div", "fact");
    f.appendChild(svgIcon(ICON[icon]));
    f.appendChild(el("span", "fact-label", name));
    const val = el("span", "fact-val", value);
    if (warn) val.appendChild(el("span", "warn", warn));
    f.appendChild(val);
    return f;
  }

  // '장소' 칸: 관람료·관람 시간 칸과 같은 모양의 글자 칸 (2026-12-16 입구 사진 안내 팝업은 뺌)
  function placeFact(v) {
    const b = el("div", "fact fact-place");
    b.appendChild(svgIcon(ICON.pin));
    b.appendChild(el("span", "fact-label", "장소"));
    // 건물 이름과 전시실을 항상 두 줄로 (예: 아시아문화박물관 / 상설전시실 1). 띄어쓰기가 없으면 한 줄
    // 줄마다 끊기지 않게 두고, 칸보다 넓으면 fitPlaces()가 글자 크기를 줄인다
    const val = el("span", "fact-val place-name");
    const cut = v.place.indexOf(" ");
    const lines = cut > 0 ? [v.place.slice(0, cut), v.place.slice(cut + 1)] : [v.place];
    // 끝에 붙은 괄호 층수 (예: 아시아이야기지도(B3))는 항상 다음 줄로
    const floor = lines[lines.length - 1].match(/^(.+?)\s*(\([^)]*\))$/);
    if (floor) lines.splice(-1, 1, floor[1], floor[2]);
    lines.forEach((t) => val.appendChild(el("span", "place-line", t)));
    b.appendChild(val);
    return b;
  }

  // 장소 이름 맞추기: 폰마다 글꼴·글자 크기 설정이 달라 미리 정한 크기로는 안 맞을 수 있어서,
  // 화면에 그린 뒤 가장 긴 줄의 실제 폭을 재고 칸에 들어가게 글자를 줄인다 (최소 10px). 그래도 넘치면 그 줄만 줄바꿈
  function fitPlaces() {
    document.querySelectorAll(".fact-place .place-name").forEach((val) => {
      const btn = val.closest(".fact-place");
      val.style.fontSize = ""; val.classList.remove("wrap");
      const cs = getComputedStyle(btn);
      const room = btn.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
      const lines = [...val.children];
      const widest = Math.max(...lines.map((l) => l.getBoundingClientRect().width));
      if (!room || !widest || widest <= room) return;
      const base = parseFloat(getComputedStyle(val).fontSize);
      const size = Math.floor(base * room / widest * 2) / 2;
      val.style.fontSize = Math.max(10, size) + "px";
      if (size < 10) val.classList.add("wrap");
    });
  }
  window.addEventListener("resize", () => { if (!$("screen-result").hidden) fitPlaces(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!$("screen-result").hidden) fitPlaces(); });

  // 여러 개를 하나씩 보여 주는 상자: 자동(ROTATE_MS)으로 넘어가고, 누르면 바로 다음. 누른 뒤엔 한 번 쉬었다 다시 자동
  function rotator(box, n, label, show) {
    let at = 0;
    box.next = () => { const prev = at; at = (at + 1) % n; show(at, prev); };
    box.setAttribute("role", "button");
    box.tabIndex = 0;
    box.setAttribute("aria-label", label);
    const tap = () => { box.next(); box.skip = true; };
    box.addEventListener("click", tap);
    box.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(); } });
  }

  function renderExhibit(it, idx, total) {
    const v = view(it);
    // 전시가 여러 개면 번호 대신 박스 바탕색으로 구분한다 (tone-1, tone-2, tone-3 …)
    const g = el("section", "ex-group" + (total > 1 ? " tone-" + ((idx % 3) + 1) : ""));
    g.setAttribute("aria-label", v.title);
    g.appendChild(banner(v, idx, total));

    const facts = el("div", "facts");
    facts.appendChild(v.place ? placeFact(v) : fact("pin", "장소", "-"));
    facts.appendChild(fact("ticket", "관람료", v.price));
    facts.appendChild(fact("clock", "관람 시간", v.minutes ? "약 " + v.minutes + "분" : "-", v.closing));
    g.appendChild(facts);

    // 추천 이유: 한 번에 하나, 여러 개면 관람 팁과 같은 타이머로 넘어간다. 누르면 바로 다음 이유
    //   모든 이유를 같은 칸에 겹쳐 두고 하나만 보이게 해서, 넘어갈 때 박스 높이가 흔들리지 않는다
    if (v.reasons.length) {
      const r = el("div", "reason");
      const slides = v.reasons.map((x, k) => {
        const sl = el("div", "reason-slide" + (k ? "" : " on"));
        if (x.label) sl.appendChild(el("p", "reason-label", x.label));
        sl.appendChild(el("p", "reason-head", x.head));
        if (x.ev) sl.appendChild(richText(el("p", "reason-evidence"), x.ev));
        if (x.extra) sl.appendChild(el("p", "reason-extra", x.extra));
        if (k) sl.setAttribute("aria-hidden", "true");
        r.appendChild(sl);
        return sl;
      });
      if (slides.length > 1) rotator(r, slides.length, "추천 이유 다음 보기", (k, prev) => {
        slides[prev].classList.remove("on");
        slides[prev].setAttribute("aria-hidden", "true");
        slides[k].classList.add("on");
        slides[k].removeAttribute("aria-hidden");
      });
      g.appendChild(r);
    }

    // 관람 팁: 한 번에 하나, 추천 이유와 같은 타이머(ROTATE_MS)로 넘어간다. 누르면 바로 다음 팁
    if (v.tips.length) {
      const tips = el("div", "tips");
      const row = el("div", "tip-row");
      row.appendChild(svgIcon(ICON.bulb));
      const text = el("span", "tip-text", v.tips[0]);
      row.appendChild(text);
      tips.appendChild(row);
      if (v.tips.length > 1) rotator(tips, v.tips.length, "관람 팁 다음 보기", (k) => {
        text.classList.remove("tip-in");
        void text.offsetWidth;   // 넘어갈 때마다 나타나는 효과를 다시 시작
        text.textContent = v.tips[k];
        text.classList.add("tip-in");
      });
      g.appendChild(tips);
    }
    return g;
  }

  function renderResult() {
    const r = state.result;
    const note = state.shown.seen ? "" : noteText(r.items);   // 다음 순위 전시에는 안 맞는 말이라 첫 추천에서만
    $("r-situation").textContent = situationText();
    $("r-title").textContent = r.items.length > 1 ? "이 전시들이에요" : "이 전시예요";
    if (r.items.length > 1) $("r-title").appendChild(el("span", "result-count", r.items.length + "개"));
    $("r-note").hidden = !note;
    $("r-note-text").textContent = note;

    const box = $("r-cards");
    box.innerHTML = "";
    r.items.forEach((it, i, arr) => box.appendChild(renderExhibit(it, i, arr.length)));
    carSetup(r.items.length);
    // 1시간이면 '다시 고를래요' 자리에 '다른 전시 볼래요', 조건 바꾸기는 아래 작은 글씨로
    const one = state.shown.minutes === 60, more = leftCount() > 0;
    $("btn-redo").hidden = one;
    $("btn-other").hidden = !one || !more;
    $("other-line").hidden = !one;
    $("other-end").hidden = more;
    $("btn-food").parentElement.classList.toggle("solo", one && !more);
    // 후기 숫자가 하나라도 보이면 맨 아래에 후기 출처 한 줄
    $("r-review-credit").hidden = !r.items.some((it) => reasonsOf(it).some((x) => /후기/.test(x.ev)));
  }

  // ---------- 결과 옆으로 넘기기 (전시 2개 이상, 2026-12-04) ----------
  //   몇 번째인지 + 점 + ‹ › 버튼, 오른쪽에 다음 카드가 살짝 보임, 1.2초 뒤 한 번 살짝 밀어 보여 줌
  const car = { seen: false, timer: 0, go: 0 };
  function carCards() { return $("r-cards").querySelectorAll(".ex-group"); }
  function carIndex() {
    const box = $("r-cards"), cards = carCards(), x = box.scrollLeft;
    if (x + box.clientWidth >= box.scrollWidth - 4) return cards.length - 1;
    let best = 0, gap = Infinity;
    cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft - cards[0].offsetLeft - x); if (d < gap) { gap = d; best = i; } });
    return best;
  }
  function carMark(i) {
    const n = carCards().length;
    $("r-pos").textContent = i + 1 + " / " + n;
    [...$("r-dots").children].forEach((d, k) => { d.classList.toggle("on", k === i); d.setAttribute("aria-current", k === i ? "true" : "false"); });
  }
  function carHintOff() { car.seen = true; }
  function carGo(i) {
    const cards = carCards();
    if (!cards[i]) return;
    carHintOff();
    const box = $("r-cards"), left = cards[i].offsetLeft - cards[0].offsetLeft;
    carMark(i);
    if (i > 0) Api.event("card_next");
    box.scrollTo({ left, behavior: "smooth" });
    // 부드러운 이동이 중간에 멈추는 브라우저가 있어서, 0.6초 뒤에도 안 갔으면 바로 옮긴다
    clearTimeout(car.go);
    car.go = setTimeout(() => { if (Math.abs(box.scrollLeft - Math.min(left, box.scrollWidth - box.clientWidth)) > 4) box.scrollLeft = left; carMark(carIndex()); }, 600);
  }
  function carSetup(n) {
    const box = $("r-cards"), on = n > 1;
    clearTimeout(car.timer);
    box.classList.remove("peek");
    box.classList.toggle("car", on);
    $("r-nav").hidden = !on;
    car.seen = false;
    if (!on) return;
    $("r-dots").innerHTML = "";
    for (let i = 0; i < n; i++) {
      const d = el("button");
      d.type = "button";
      d.setAttribute("aria-label", i + 1 + "번째 전시 보기");
      d.addEventListener("click", () => carGo(i));
      $("r-dots").appendChild(d);
    }
    box.scrollLeft = 0;
    carMark(0);
    car.timer = setTimeout(() => { if (!car.seen) box.classList.add("peek"); }, 1200);
  }
  $("r-cards").addEventListener("scroll", () => {
    if (!$("r-cards").classList.contains("car")) return;
    const i = carIndex();
    carMark(i);
    if (i > 0) { carHintOff(); Api.event("card_next"); }
  }, { passive: true });
  $("r-cards").addEventListener("animationend", (e) => { if (e.animationName === "car-peek") $("r-cards").classList.remove("peek"); });

  // 추천 이유·관람 팁 자동 넘김: 결과 화면이 보일 때만, 여러 개인 상자마다 같은 타이머로 같이 넘어간다
  const ROTATE_MS = 4000;
  setInterval(() => {
    if ($("screen-result").hidden || document.hidden) return;
    document.querySelectorAll("#r-cards .reason, #r-cards .tips").forEach((b) => {
      if (!b.next) return;
      if (b.skip) b.skip = false;
      else b.next();
    });
  }, ROTATE_MS);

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

  // ---------- 사후 설문 B안 (2026-12-10): 결과 화면 아래 점수 바 → 바텀 시트 ----------
  // 점수 바의 점수를 누르면 그 점수가 들어간 채 시트가 열린다. 다 내기 전에 닫으면 점수 바가 다시 떠서 이어서 답할 수 있다
  let sheetOn = false, sheetOpened = false, lastExpect = "";
  function scorePressed() {
    document.querySelectorAll("#score-bar-opts .opt").forEach((b) => b.setAttribute("aria-pressed", b.dataset.value === state.expect ? "true" : "false"));
  }
  // 점수 바: 결과 화면이고, 이번 결과의 설문을 아직 안 냈고, 시트가 닫혀 있을 때 (2026-12-17: 설문 화면처럼 항상. 끝까지 내릴 때만 뜨던 것은 뺌)
  //   결과 아래에 점수 바 높이만큼 빈칸(score-mode)이 있어 맨 아래 버튼을 가리지 않는다
  function scoreBar(onResult) {
    const on = onResult && !state.surveyDone;
    document.body.classList.toggle("score-mode", on);
    $("score-bar").classList.toggle("on", on && !sheetOn);
  }
  function resetPost() {
    state.expect = ""; state.why = []; sheetOpened = false; lastExpect = "";
    setPressed("expect", []); scorePressed();
    $("why-etc").value = ""; $("post-msg").textContent = "";
    $("btn-post-send").disabled = false; $("btn-post-send").textContent = "제출하고 마치기";
    $("sheet-form").hidden = false; $("sheet-done").hidden = true;
    renderWhy();
  }
  // 좋았던 점 ↔ 아쉬웠던 점이 바뀔 때만 고른 보기를 비운다 (bindOptions가 state.expect를 먼저 바꾸므로 직전 점수는 따로 기억)
  function setExpect(v) {
    if (lastExpect && (Number(lastExpect) >= 4) !== (Number(v) >= 4)) state.why.length = 0;
    lastExpect = v; state.expect = v;
    setPressed("expect", [v]); scorePressed(); renderWhy();
  }
  function openSheet() {
    if (!sheetOpened) { sheetOpened = true; Api.event("survey_open"); }
    sheetOn = true;
    $("score-bar").classList.remove("on");
    $("sheet-form").hidden = state.surveyDone; $("sheet-done").hidden = !state.surveyDone;
    const sh = $("sheet-post");
    sh.style.transform = ""; sh.setAttribute("aria-hidden", "false");
    $("sheet-dim").classList.add("on"); sh.classList.add("on");
    document.body.classList.add("sheet-open");
  }
  function closeSheet(silent) {
    if (!sheetOn) return;
    sheetOn = false;
    const sh = $("sheet-post");
    $("sheet-dim").classList.remove("on"); sh.classList.remove("on");
    sh.style.transform = ""; sh.setAttribute("aria-hidden", "true");
    document.body.classList.remove("sheet-open");
    if (!silent) setTimeout(() => { if (!sheetOn) scoreBar(!$("screen-result").hidden); }, 250);
  }
  function bindSheet() {
    $("score-bar-opts").addEventListener("click", (e) => {
      const b = e.target.closest(".opt");
      if (!b || state.surveyDone) return;
      setExpect(b.dataset.value);
      openSheet();
    });
    $("sheet-close").addEventListener("click", () => closeSheet());
    $("sheet-dim").addEventListener("click", () => closeSheet());
    $("sheet-done-close").addEventListener("click", () => closeSheet());
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheetOn) closeSheet(); });
    // 위쪽 손잡이를 아래로 90px 넘게 끌면 닫힘
    const sh = $("sheet-post"), grab = $("sheet-grab");
    let y0 = null, dy = 0;
    grab.addEventListener("pointerdown", (e) => { y0 = e.clientY; dy = 0; sh.classList.add("dragging"); grab.setPointerCapture(e.pointerId); });
    grab.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = "translate(-50%, " + dy + "px)"; });
    const up = () => { if (y0 === null) return; sh.classList.remove("dragging"); y0 = null; if (dy > 90) closeSheet(); else sh.style.transform = ""; };
    grab.addEventListener("pointerup", up); grab.addEventListener("pointercancel", up);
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
    msg.textContent = "";
    const btn = $("btn-post-send");
    btn.disabled = true; btn.textContent = "보내는 중…";
    const payload = Object.assign(answers(), {
      type: "survey", expect: Number(state.expect), why: state.why.slice(), whyEtc: state.why.includes(ETC) ? etc : "",
      seconds: state.lastPayload.seconds,
      seconds2: state.inputAt ? Math.round((Date.now() - state.inputAt) / 1000) : "",
    });
    try {
      const res = await Api.post(payload);
      if (res && res.error) throw new Error(res.message || "저장하지 못했어요");
      state.surveyDone = true;
      $("sheet-form").hidden = true; $("sheet-done").hidden = false;
      scoreBar(!$("screen-result").hidden);
    } catch (err) {
      msg.textContent = "보내지 못했어요: " + err.message;
      btn.disabled = false; btn.textContent = "다시 보내기";
    }
  }

  function openRetry() {
    Api.event("retry_open");
    state.rwhy = [];
    $("retry-etc").value = ""; $("retry-msg").textContent = "";
    $("btn-retry-send").disabled = false;
    checkList($("retry-opts"), (state.result.choices || {}).bad || [], state.rwhy, $("retry-etc"));
    markRedo();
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


  // ---------- 맛집 추천: 추천받은 전시를 food.html에 넘긴다. 폰의 뒤로 가기로도 결과로 돌아온다 ----------
  let foodReady = null;
  function foodFrame() {
    if (!foodReady) foodReady = new Promise((ok) => {
      const f = $("food-frame");
      f.addEventListener("load", () => ok(f.contentWindow), { once: true });
      f.src = "food.html";
    });
    return foodReady;
  }
  function showFood(on) {
    const f = $("food-frame");
    if (f.hidden === !on) return;
    f.hidden = !on;
    document.body.classList.toggle("food-open", on);
    if (!on) return $("btn-food").focus({ preventScroll: true });
    const items = state.result.items.map((it) => ({ name: it.name, card: it.card || {} }));
    foodFrame().then((w) => { if (!f.hidden) w.openFood(items); });
  }
  function bindFood() {
    if (location.hash || history.state) history.replaceState(null, "", location.pathname + location.search);
    $("btn-food").addEventListener("click", () => { history.pushState({ food: 1 }, "", "#food"); showFood(true); });
    window.addEventListener("popstate", () => showFood(location.hash === "#food" && !!state.result && !$("screen-result").hidden));
  }

  // ---------- 다시 고르다가 보던 결과로 돌아가기: 폰의 뒤로 가기, 질문 화면을 왼쪽으로 밀기 (2026-12-17) ----------
  function onRedo() { return !!(history.state && history.state.redo); }
  // 결과를 본 뒤 질문 화면으로 갈 때 기록을 하나 쌓아, 뒤로 가기가 사이트 밖이 아니라 결과로 가게 한다
  function markRedo() { if (state.result && !onRedo()) history.pushState({ redo: 1 }, ""); }
  function bindRedo() {
    window.addEventListener("popstate", () => {
      if (!state.result || location.hash === "#food") return;
      if (onRedo()) return show("input");   // 앞으로 가기
      if (!$("screen-result").hidden) return;
      state.lastPayload = state.shown;
      show("result");
    });
    // 설문 화면(Index.html forwardToResult)과 같다: 답을 안 바꿨으면 보던 결과 그대로, 바꿨으면 새로 추천
    const box = $("screen-input");
    let from = null, dragged = false;
    box.addEventListener("pointerdown", (e) => {
      dragged = false;
      from = !e.isPrimary || (e.pointerType === "mouse" && e.button) || e.target.closest("#cal") ? null : { x: e.clientX, y: e.clientY };
    });
    box.addEventListener("pointermove", (e) => { if (from && Math.abs(e.clientX - from.x) > 10) dragged = true; });
    box.addEventListener("pointerup", (e) => {
      if (!from) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      from = null;
      if (dx >= -70 || -dx <= 1.5 * Math.abs(dy) || !state.result || !canSubmit()) return;
      if (!sameAnswers(buildPayload(), state.shown)) return $("btn-recommend").click();
      state.lastPayload = state.shown;
      show("result");
    });
    box.addEventListener("pointercancel", () => { from = null; });
    // 밀다가 손을 뗀 곳의 보기가 눌리지 않게
    box.addEventListener("click", (e) => { if (dragged && e.isTrusted) { dragged = false; e.preventDefault(); e.stopPropagation(); } }, true);
  }

  // ---------- 오류·빈 결과 ----------
  function showError(code) {
    Api.event("error", code);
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
    markRedo();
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
    checkDate();
    bindOptions();

    $("date-toggle").addEventListener("click", () => toggleDate());
    // 질문 화면을 켜 둔 채 날이 바뀌었다가 다시 보면 날짜를 새로 맞춘다
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("screen-input").hidden) checkDate(); });
    $("agree").addEventListener("change", (e) => { state.agree = e.target.checked; renderSubmit(); });

    $("btn-start").addEventListener("click", () => { state.inputAt = Date.now(); Api.event("start"); show("input"); });
    $("btn-recommend").addEventListener("click", () => { if (canSubmit()) { Api.event("submit"); sendRecommend(withSeen(buildPayload())); } });
    // 2시간 다시 고를래요, 1시간 조건 바꾸기 모두 아쉬운 점 화면 없이 바로 질문 화면으로 (조건 바꾸기는 2026-12-18부터). 아쉬운 점은 사후 설문에서만 묻는다
    const redo = () => { Api.event("retry_open"); backToInput(false); };
    $("btn-redo").addEventListener("click", redo);
    $("btn-cond").addEventListener("click", redo);
    $("btn-other").addEventListener("click", otherShow);
    bindSheet();
    bindFood();
    bindRedo();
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
