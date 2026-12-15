(() => {
  "use strict";

  const CFG = window.SITE_CONFIG || {};
  const SALT = "aziz-sevinch";
  const ITERATIONS = 150000;
  const COUPLE = CFG.couple || {};
  const ADDED = { "Азиз": "добавил", "Севинч": "добавила" };
  const BUCKET = "photos";
  const $ = (id) => document.getElementById(id);

  /* ---------- helpers ---------- */

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== "list") el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  }

  const ICONS = {
    heart: '<path d="M12 20.5s-7.6-4.7-9.4-9.3C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.4 4.4 6.7-1.8 4.6-9.4 9.3-9.4 9.3z"/>',
    comment: '<path d="M20.5 12a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1-4.4A8.5 8.5 0 1 1 20.5 12z"/>',
    note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  function icon(name) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONS[name];
    return s;
  }

  const enc = new TextEncoder();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  async function pbkdf2(s, salt) {
    const key = await crypto.subtle.importKey("raw", enc.encode(s), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: ITERATIONS }, key, 256);
    return hex(bits);
  }
  const norm = (s) => s.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");

  function parseDate(s) {
    const parts = String(s).trim().split(/\D+/).filter(Boolean);
    let d, m, y;
    if (parts.length === 1 && parts[0].length === 8) {
      [d, m, y] = [parts[0].slice(0, 2), parts[0].slice(2, 4), parts[0].slice(4)];
    } else if (parts.length === 3) {
      [d, m, y] = parts;
    } else return null;
    d = +d; m = +m; y = +y;
    if (y < 100) y += y > 30 ? 1900 : 2000;
    if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900 && y <= 2100)) return null;
    return `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`;
  }

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function plural(n, one, few, many) {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }

  const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
  const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const dayLabel = (d) => `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;

  function ago(iso) {
    const d = new Date(iso);
    const s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return "только что";
    if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (d.getTime() >= today) return `${Math.floor(s / 3600)} ч назад`;
    if (d.getTime() >= today - 86400000) return "вчера";
    return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}` + (d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : "");
  }

  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  }

  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
    del: (k) => { try { localStorage.removeItem(k); } catch {} },
  };
  const ss = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} },
    del: (k) => { try { sessionStorage.removeItem(k); } catch {} },
  };

  /* ---------- Supabase ---------- */

  const configured = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);
  const sb = configured
    ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "as-auth" },
    })
    : null;
  const check = ({ error }) => { if (error) throw error; };
  const coupleName = (email) => Object.keys(COUPLE).find((n) => COUPLE[n] === email) || "";

  async function currentSession() {
    const { data } = await sb.auth.getSession();
    return (data && data.session) || null;
  }

  // Фото лежат в закрытом хранилище и открываются по ссылкам, которые живут неделю.
  // Ссылки запоминаются, чтобы браузер брал уже скачанные фото из кэша.
  const TTL = 7 * 86400;
  let urlCache = {};
  try { urlCache = JSON.parse(ls.get("as-urls") || "{}") || {}; } catch {}
  function saveUrlCache() {
    const now = Date.now();
    for (const k of Object.keys(urlCache)) if (urlCache[k].exp < now) delete urlCache[k];
    ls.set("as-urls", JSON.stringify(urlCache));
  }
  async function sign(paths) {
    const now = Date.now();
    const need = paths.filter((p) => !(urlCache[p] && urlCache[p].exp > now + 3600e3));
    if (need.length) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(need, TTL);
      if (error) throw error;
      for (const r of data) if (r.signedUrl) urlCache[r.path] = { url: r.signedUrl, exp: now + TTL * 1000 };
      saveUrlCache();
    }
    return paths.map((p) => (urlCache[p] ? urlCache[p].url : ""));
  }

  /* ---------- state ---------- */

  let me = null; // { id, name, couple }
  let photos = [];
  const people = new Map(); // user_id → { name, email }; читать могут только Азиз и Севинч
  let lastLoad = 0;
  let appOpen = false;

  /* ---------- gate: guests and the couple ---------- */

  const QUIZ = CFG.quiz || [];
  const answers = {};
  const YES = ["Верно! ❤️", "Правильно 😍", "Да! 🥰", "Конечно 💞"];
  const NO = ["Неа 🙈", "Подумай ещё 😏", "Мимо 💔", "Не-а, попробуй снова", "Холодно 🥶"];

  function gateScreen(quizStep) {
    const steps = $("steps");
    steps.hidden = quizStep == null;
    steps.textContent = "";
    if (quizStep != null) {
      QUIZ.forEach((_, i) => steps.append(h("span", { class: i < quizStep ? "done" : i === quizStep ? "on" : "" })));
    }
    const box = $("gate-body");
    box.textContent = "";
    return box;
  }

  function setMood(el, text, kind) {
    el.textContent = text;
    el.className = "mood " + (kind || "");
  }

  function shake() {
    const card = $("gate-card");
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
  }

  function savedGuest() {
    try { return JSON.parse(ls.get("as-guest") || "null"); } catch { return null; }
  }

  function showWelcome(note) {
    const box = gateScreen(null);
    const saved = savedGuest() || {};
    const name = h("input", { type: "text", autocomplete: "name", maxLength: 40, placeholder: "Как вас зовут", value: saved.name || "" });
    const email = h("input", { type: "email", autocomplete: "email", inputMode: "email", maxLength: 254, placeholder: "name@mail.ru", value: saved.email || "" });
    const mood = h("p", { class: "mood", role: "status" });
    const btn = h("button", { type: "submit", class: "btn btn-primary btn-wide" }, "Войти в альбом");
    const form = h("form", { class: "guest-form", novalidate: true },
      h("label", { class: "field" }, h("span", {}, "Имя"), name),
      h("label", { class: "field" }, h("span", {}, "Почта"), email),
      btn);
    [name, email].forEach((el) => el.addEventListener("input", () => el.classList.remove("bad")));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const n = name.value.trim().replace(/\s+/g, " ");
      const m = email.value.trim();
      const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m);
      name.classList.toggle("bad", !n);
      email.classList.toggle("bad", !okEmail);
      if (!n || !okEmail) {
        setMood(mood, !n ? "Напишите своё имя" : "Проверьте почту, например name@mail.ru", "no");
        shake();
        return;
      }
      btn.disabled = true;
      setMood(mood, "Входим…");
      try {
        await guestLogin(n, m);
        ls.set("as-guest", JSON.stringify({ name: n, email: m }));
        await enterApp();
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        setMood(mood, "Не получилось войти. Проверьте интернет и попробуйте ещё раз.", "no");
      }
    });
    box.append(
      h("h2", {}, "Добро пожаловать в наш альбом"),
      h("p", { class: "sub" }, "Представьтесь, чтобы ставить лайки и писать комментарии"),
      form, mood,
      h("button", { type: "button", class: "link gate-switch", onclick: () => showQuestion(0) }, "Мы Азиз и Севинч →"),
    );
    if (note) setMood(mood, note, "no");
  }

  async function guestLogin(name, email) {
    let session = await currentSession();
    if (session && !session.user.is_anonymous) {
      await sb.auth.signOut();
      session = null;
    }
    if (!session) {
      const { data, error } = await sb.auth.signInAnonymously();
      if (error) throw error;
      session = data.session;
    }
    check(await sb.from("people").upsert({
      user_id: session.user.id, name, email, last_seen: new Date().toISOString(),
    }));
  }

  function showQuestion(i) {
    if (i >= QUIZ.length) return afterQuiz();
    const q = QUIZ[i];
    const box = gateScreen(i);
    box.append(h("p", { class: "q-num" }, `Вопрос ${i + 1} из ${QUIZ.length}`), h("h2", {}, q.text));
    const mood = h("p", { class: "mood", role: "status" });
    const back = h("button", { type: "button", class: "link gate-switch", onclick: () => showWelcome() }, "← Я гость");

    if (q.dates) {
      const inputs = q.dates.map((name) => {
        const input = h("input", {
          type: "text", inputMode: "numeric", autocomplete: "off", maxLength: 10,
          placeholder: "ДД.ММ.ГГГГ", oninput: maskDate,
          onblur: () => { const p = parseDate(input.value); if (p) input.value = p; },
        });
        return { name, input };
      });
      const form = h("form", { class: "dates", novalidate: true },
        inputs.map(({ name, input }) => h("label", { class: "date-field" }, h("span", {}, name), input)),
        h("button", { type: "submit", class: "btn btn-primary btn-wide" }, "Проверить"),
      );
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = form.querySelector("button");
        let bad = false;
        const vals = inputs.map(({ input }) => {
          const p = parseDate(input.value);
          input.classList.toggle("bad", !p);
          if (!p) bad = true;
          return p;
        });
        if (bad) { setMood(mood, "Напишите дату так: 31.12.2000", "no"); shake(); return; }
        btn.disabled = true;
        setMood(mood, "Проверяю…");
        const joined = vals.join("|");
        const ok = (await pbkdf2(joined, `${SALT}:${q.id}`)) === q.hash;
        btn.disabled = false;
        if (!ok) {
          inputs.forEach(({ input }) => input.classList.add("bad"));
          setMood(mood, "Хотя бы одна дата неверная 🙈", "no");
          shake();
          return;
        }
        inputs.forEach(({ input }) => { input.classList.remove("bad"); input.classList.add("good"); });
        answers[q.id] = joined;
        setMood(mood, pick(YES), "yes");
        await wait(800);
        showQuestion(i + 1);
      });
      box.append(form, mood, back);
      setTimeout(() => inputs[0].input.focus({ preventScroll: true }), 50);
      return;
    }

    const list = h("div", { class: "options" });
    q.options.forEach((text, n) => {
      const btn = h("button", { type: "button", class: "option" },
        h("span", { class: "opt-mark" }, String(n + 1)), h("span", {}, text));
      btn.addEventListener("click", async () => {
        if (list.dataset.busy) return;
        list.dataset.busy = "1";
        const ok = (await sha(`${SALT}:${q.id}:${norm(text)}`)) === q.hash;
        if (ok) {
          btn.classList.add("good");
          answers[q.id] = norm(text);
          setMood(mood, pick(YES), "yes");
          await wait(750);
          showQuestion(i + 1);
        } else {
          btn.classList.add("bad");
          btn.disabled = true;
          setMood(mood, pick(NO), "no");
          shake();
          delete list.dataset.busy;
        }
      });
      list.append(btn);
    });
    box.append(list, mood, back);
  }

  // Точки в дате ставятся сами, если вводить только цифры: 01022003 → 01.02.2003
  function maskDate(e) {
    const el = e.target;
    el.classList.remove("bad");
    if (e.inputType && e.inputType.startsWith("delete")) return;
    const v = el.value;
    if (!/^[\d.]*$/.test(v)) return;
    for (let k = 0; k < v.length; k++) if (v[k] === "." && k !== 2 && k !== 5) return;
    const d = v.replace(/\D/g, "").slice(0, 8);
    let out = d.slice(0, 2);
    if (d.length > 2) out += "." + d.slice(2, 4);
    if (d.length > 4) out += "." + d.slice(4);
    if (v.endsWith(".") && (d.length === 2 || d.length === 4)) out += ".";
    if (out !== v) el.value = out;
  }

  async function afterQuiz() {
    const session = await currentSession().catch(() => null);
    const known = session && coupleName(session.user.email);
    if (known) return enterAsCouple(known);
    const box = gateScreen(QUIZ.length);
    box.append(
      h("p", { class: "q-num" }, "Все ответы верные"),
      h("h2", {}, "Это точно вы ❤️ А кто сейчас заходит?"),
      h("div", { class: "options two" },
        Object.keys(COUPLE).map((name) => h("button", {
          type: "button", class: "option center", onclick: () => enterAsCouple(name),
        }, name))),
    );
  }

  async function enterAsCouple(name) {
    const box = gateScreen(QUIZ.length);
    const status = h("p", { class: "mood" }, "Открываю наш альбом…");
    box.append(h("h2", {}, `Привет, ${name} ❤️`), status);
    try {
      const password = await sha(`${SALT}:pw:${QUIZ.map((q) => answers[q.id]).join("|")}`);
      const { data, error } = await sb.auth.signInWithPassword({ email: COUPLE[name], password });
      if (error) throw error;
      check(await sb.from("people").upsert({
        user_id: data.user.id, name, email: COUPLE[name], last_seen: new Date().toISOString(),
      }));
      ss.set("as-gate", "1");
      await enterApp();
    } catch (e) {
      console.error(e);
      status.className = "mood no";
      status.textContent = "Не получилось открыть альбом. Проверьте интернет.";
      box.append(h("button", { type: "button", class: "btn btn-primary btn-wide", onclick: () => enterAsCouple(name) }, "Попробовать ещё раз"));
    }
  }

  async function enterApp() {
    const session = await currentSession();
    if (!session) return showWelcome();
    const u = session.user;
    const name = coupleName(u.email);
    if (name) {
      me = { id: u.id, name, couple: true };
    } else {
      const { data, error } = await sb.from("people").select("name").eq("user_id", u.id).maybeSingle();
      if (error) throw error;
      if (!data) return showWelcome();
      me = { id: u.id, name: data.name, couple: false };
      sb.from("people").update({ last_seen: new Date().toISOString() }).eq("user_id", u.id).then(() => {});
    }
    openApp();
  }

  /* ---------- album ---------- */

  function openApp() {
    appOpen = true;
    const gate = $("gate");
    gate.classList.add("leaving");
    setTimeout(() => { gate.hidden = true; }, 650);
    $("app").hidden = false;
    document.body.classList.toggle("is-couple", me.couple);
    $("add-btn").hidden = !me.couple;
    $("music-change-2").hidden = !me.couple;
    $("me-line").textContent = `Вы вошли как ${me.name}`;
    renderTogether();
    initMusic();
    loadPhotos();
    if (me.couple) loadPeople();
  }

  function renderTogether() {
    const el = $("together");
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(CFG.startDate || "");
    if (!m) { el.textContent = "вместе с 10 октября"; return; }
    const start = new Date(+m[1], +m[2] - 1, +m[3]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((today - start) / 86400000);
    el.textContent = days >= 0
      ? `вместе уже ${days} ${plural(days, "день", "дня", "дней")} · с ${dayLabel(start)}`
      : `вместе с ${dayLabel(start)}`;
  }

  async function loadPeople() {
    const { data, error } = await sb.from("people").select("user_id, name, email");
    if (error) { console.error(error); return; }
    for (const r of data) people.set(r.user_id, r);
  }

  function toPhoto(r, thumbUrl) {
    return {
      id: r.id, full_path: r.full_path, thumb_path: r.thumb_path,
      caption: r.caption || "", author: r.author || "", music: r.music || null,
      width: r.width, height: r.height, created_at: r.created_at, thumbUrl,
      likeCount: (r.likes && r.likes[0] && r.likes[0].count) || 0,
      commentCount: (r.comments && r.comments[0] && r.comments[0].count) || 0,
    };
  }

  async function loadPhotos() {
    const g = $("gallery");
    if (!photos.length) {
      g.textContent = "";
      g.append(h("p", { class: "loading" }, "Загружаю наши фото…"));
    }
    try {
      const { data, error } = await sb.from("photos")
        .select("*, likes(count), comments(count)").order("created_at", { ascending: false });
      if (error) throw error;
      const thumbs = await sign(data.map((r) => r.thumb_path));
      photos = data.map((r, i) => toPhoto(r, thumbs[i]));
      lastLoad = Date.now();
      renderGallery();
    } catch (e) {
      console.error(e);
      if (!(await currentSession().catch(() => null))) return relock();
      g.textContent = "";
      g.append(h("div", { class: "empty" },
        h("p", {}, "Не получилось загрузить фото."),
        h("button", { type: "button", class: "btn btn-primary", onclick: loadPhotos }, "Обновить")));
    }
  }

  function renderGallery() {
    const g = $("gallery");
    g.textContent = "";
    $("count").textContent = photos.length ? `${photos.length} фото` : "";
    if (!photos.length) {
      g.append(h("div", { class: "empty" },
        h("p", { class: "empty-title" }, "Здесь пока пусто"),
        me.couple
          ? [h("p", {}, "Загрузите первое совместное фото — оно сразу появится у вас обоих."),
            h("button", { type: "button", class: "btn btn-primary", onclick: pickFiles }, "Добавить фото")]
          : h("p", {}, "Скоро здесь появятся наши фото ❤️")));
      return;
    }
    let group = null;
    let key = "";
    photos.forEach((p, i) => {
      const d = new Date(p.created_at);
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      if (k !== key) {
        key = k;
        const title = MONTHS[d.getMonth()];
        g.append(h("h2", { class: "month" }, title[0].toUpperCase() + title.slice(1) + " ", h("span", {}, String(d.getFullYear()))));
        group = h("div", { class: "grid" });
        g.append(group);
      }
      const img = h("img", { src: p.thumbUrl, alt: p.caption || "Наше фото", loading: "lazy", decoding: "async" });
      if (p.width && p.height) { img.width = p.width; img.height = p.height; }
      const stats = [];
      if (p.likeCount) stats.push(h("span", { class: "st-heart" }, icon("heart"), String(p.likeCount)));
      if (p.commentCount) stats.push(h("span", {}, icon("comment"), String(p.commentCount)));
      if (p.music) stats.push(h("span", { title: "У фото есть песня" }, icon("note")));
      const foot = p.caption || stats.length
        ? h("span", { class: "tile-foot" }, h("span", { class: "tile-cap" }, p.caption), stats.length ? h("span", { class: "tile-stats" }, stats) : null)
        : null;
      group.append(h("button", { type: "button", class: "tile", onclick: () => openLightbox(i) }, img, foot));
    });
  }

  function relock() {
    ss.del("as-gate");
    location.reload();
  }

  /* ---------- upload (only the couple) ---------- */

  function pickFiles() { $("file-input").click(); }

  async function decode(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch {}
    }
    return new Promise((res, rej) => {
      const img = new Image();
      const u = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(u); res(img); };
      img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("decode")); };
      img.src = u;
    });
  }

  function resize(src, max, quality) {
    const w0 = src.naturalWidth || src.width;
    const h0 = src.naturalHeight || src.height;
    const k = Math.min(1, max / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k));
    const hh = Math.max(1, Math.round(h0 * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = hh;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, hh);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, w, hh);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res({ blob: b, w, h: hh }) : rej(new Error("encode"))), "image/jpeg", quality));
  }

  async function addPhoto({ full, thumb, width, height }) {
    const id = crypto.randomUUID();
    const full_path = `full/${id}.jpg`;
    const thumb_path = `thumb/${id}.jpg`;
    const opts = { contentType: "image/jpeg", cacheControl: "31536000" };
    check(await sb.storage.from(BUCKET).upload(full_path, full, opts));
    try {
      check(await sb.storage.from(BUCKET).upload(thumb_path, thumb, opts));
      const { data, error } = await sb.from("photos")
        .insert({ id, full_path, thumb_path, width, height, author: me.name }).select().single();
      if (error) throw error;
      return toPhoto(data, (await sign([thumb_path]))[0]);
    } catch (e) {
      await sb.storage.from(BUCKET).remove([full_path, thumb_path]);
      throw e;
    }
  }

  let uploading = false;
  async function uploadFiles(fileList) {
    if (!me || !me.couple) return;
    const files = [...fileList].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (!files.length) return;
    if (uploading) { toast("Подождите, ещё загружаются прошлые фото"); return; }
    uploading = true;
    $("add-btn").disabled = true;
    let ok = 0, fail = 0;
    for (let n = 0; n < files.length; n++) {
      toast(files.length > 1 ? `Загружаю ${n + 1} из ${files.length}…` : "Загружаю фото…", 0);
      try {
        const src = await decode(files[n]);
        const full = await resize(src, 2560, 0.88);
        const thumb = await resize(src, 720, 0.8);
        if (src.close) src.close();
        photos.unshift(await addPhoto({ full: full.blob, thumb: thumb.blob, width: full.w, height: full.h }));
        renderGallery();
        ok++;
      } catch (e) {
        console.error(e);
        fail++;
      }
    }
    uploading = false;
    $("add-btn").disabled = false;
    if (fail && !ok) toast("Не получилось загрузить фото 😔 Попробуйте ещё раз", 4000);
    else if (fail) toast(`Добавлено ${ok} фото, ${fail} не загрузилось`, 4000);
    else toast(ok > 1 ? `Добавлено ${ok} фото ❤️` : "Фото добавлено ❤️");
  }

  /* ---------- photo view: likes, comments, music ---------- */

  let lb = -1;
  let lbToken = 0;
  let detail = { likes: [], comments: [] };

  function openLightbox(i) {
    lb = i;
    const box = $("lightbox");
    box.hidden = false;
    box.scrollTop = 0;
    document.body.classList.add("no-scroll");
    history.pushState({ lb: true }, "");
    showPhoto();
  }

  function hideLightbox() {
    if (lb < 0) return;
    lb = -1;
    lbToken++;
    $("lightbox").hidden = true;
    $("lb-img").removeAttribute("src");
    $("lb-music").textContent = "";
    document.body.classList.remove("no-scroll");
    resumeMain();
  }

  function closeLightbox() {
    if (history.state && history.state.lb) history.back();
    else hideLightbox();
  }

  function showPhoto() {
    const p = photos[lb];
    if (!p) return closeLightbox();
    const token = ++lbToken;
    const img = $("lb-img");
    img.src = p.thumbUrl;
    img.alt = p.caption || "Наше фото";
    $("lb-caption").hidden = !me.couple;
    $("lb-caption").value = p.caption;
    $("lb-caption-text").textContent = p.caption;
    $("lb-caption-text").hidden = me.couple || !p.caption;
    $("lb-meta").textContent = (ADDED[p.author] ? `${ADDED[p.author]} ${p.author} · ` : "") + dayLabel(new Date(p.created_at));
    $("lb-prev").disabled = lb <= 0;
    $("lb-next").disabled = lb >= photos.length - 1;
    $("lb-delete").hidden = !me.couple;
    $("lb-side").scrollTop = 0;
    $("lb-cinput").value = "";
    fitTextarea();
    detail = { likes: [], comments: [] };
    renderLikes(p, true);
    renderComments(p, true);
    renderPhotoMusic(p);
    sign([p.full_path]).then(([url]) => {
      const full = new Image();
      full.onload = () => { if (token === lbToken) img.src = url; };
      full.src = url;
    }).catch((e) => console.error(e));
    loadDetails(p, token);
  }

  async function loadDetails(p, token) {
    try {
      const [l, c] = await Promise.all([
        sb.from("likes").select("user_id, name, is_couple, created_at").eq("photo_id", p.id).order("created_at"),
        sb.from("comments").select("id, user_id, name, is_couple, body, created_at").eq("photo_id", p.id).order("created_at"),
      ]);
      if (l.error) throw l.error;
      if (c.error) throw c.error;
      if (token !== lbToken) return;
      detail = { likes: l.data, comments: c.data };
      const changed = p.likeCount !== l.data.length || p.commentCount !== c.data.length;
      p.likeCount = l.data.length;
      p.commentCount = c.data.length;
      if (changed) renderGallery();
      renderLikes(p);
      renderComments(p);
      if (me.couple && [...l.data, ...c.data].some((x) => !x.is_couple && !people.has(x.user_id))) {
        await loadPeople();
        if (token === lbToken) { renderLikes(p); renderComments(p); }
      }
    } catch (e) {
      console.error(e);
      if (token !== lbToken) return;
      $("lb-clist").textContent = "";
      $("lb-clist").append(h("li", { class: "c-empty" }, "Не получилось загрузить комментарии."));
    }
  }

  const withEmail = (x) => {
    const email = me.couple && !x.is_couple ? (people.get(x.user_id) || {}).email : "";
    return email || "";
  };

  function renderLikes(p, loading) {
    const btn = $("lb-like");
    const liked = !loading && detail.likes.some((x) => x.user_id === me.id);
    btn.classList.toggle("on", liked);
    btn.setAttribute("aria-pressed", String(liked));
    btn.disabled = !!loading;
    const n = loading ? p.likeCount : detail.likes.length;
    $("lb-like-count").textContent = n ? String(n) : "";
    const line = $("lb-likers");
    line.textContent = "";
    if (loading || !detail.likes.length) return;
    line.textContent = "Понравилось: " + detail.likes.map((x) => {
      const email = withEmail(x);
      return email ? `${x.name} (${email})` : x.name;
    }).join(", ");
  }

  function renderComments(p, loading) {
    const list = $("lb-clist");
    list.textContent = "";
    const n = loading ? p.commentCount : detail.comments.length;
    $("lb-ccount").textContent = n ? String(n) : "";
    $("lb-ccount-top").textContent = n ? String(n) : "";
    if (loading) { list.append(h("li", { class: "c-empty" }, "Загружаю комментарии…")); return; }
    if (!detail.comments.length) { list.append(h("li", { class: "c-empty" }, "Пока нет комментариев. Напишите первым!")); return; }
    for (const c of detail.comments) {
      const email = withEmail(c);
      const canDelete = c.user_id === me.id || me.couple;
      list.append(h("li", { class: "comment" + (c.is_couple ? " from-couple" : "") },
        h("div", { class: "c-head" },
          h("b", {}, c.name),
          c.is_couple ? h("span", { class: "c-badge", title: "Автор альбома" }, icon("heart")) : null,
          email ? h("span", { class: "c-email" }, email) : null,
          h("span", { class: "c-time" }, ago(c.created_at)),
          canDelete ? h("button", { type: "button", class: "c-del", "aria-label": "Удалить комментарий", title: "Удалить", onclick: () => deleteComment(c) }, icon("close")) : null),
        h("p", { class: "c-body" }, c.body)));
    }
  }

  let likeBusy = false;
  async function toggleLike(onlyAdd) {
    const p = photos[lb];
    if (!p || likeBusy || $("lb-like").disabled) return;
    const liked = detail.likes.some((x) => x.user_id === me.id);
    if (liked && onlyAdd) return;
    likeBusy = true;
    try {
      if (liked) {
        check(await sb.from("likes").delete().eq("photo_id", p.id).eq("user_id", me.id));
        detail.likes = detail.likes.filter((x) => x.user_id !== me.id);
      } else {
        const { data, error } = await sb.from("likes").insert({ photo_id: p.id })
          .select("user_id, name, is_couple, created_at").single();
        if (error) throw error;
        detail.likes.push(data);
        const b = $("lb-like");
        b.classList.remove("pop");
        void b.offsetWidth;
        b.classList.add("pop");
      }
      p.likeCount = detail.likes.length;
      renderLikes(p);
      renderGallery();
    } catch (e) {
      console.error(e);
      toast("Не получилось поставить лайк");
    } finally {
      likeBusy = false;
    }
  }

  function burst() {
    const b = $("lb-burst");
    b.classList.remove("go");
    void b.offsetWidth;
    b.classList.add("go");
  }

  async function addComment(e) {
    e.preventDefault();
    const p = photos[lb];
    const input = $("lb-cinput");
    const body = input.value.trim();
    if (!p || !body) return;
    const btn = $("lb-csend");
    btn.disabled = true;
    try {
      const { data, error } = await sb.from("comments").insert({ photo_id: p.id, body })
        .select("id, user_id, name, is_couple, body, created_at").single();
      if (error) throw error;
      if (photos[lb] === p) {
        detail.comments.push(data);
        input.value = "";
        fitTextarea();
        renderComments(p);
        const last = $("lb-clist").lastElementChild;
        if (last) last.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      p.commentCount++;
      renderGallery();
    } catch (err) {
      console.error(err);
      toast("Не получилось отправить комментарий");
    } finally {
      btn.disabled = false;
    }
  }

  async function deleteComment(c) {
    if (!confirm("Удалить этот комментарий?")) return;
    const p = photos[lb];
    try {
      check(await sb.from("comments").delete().eq("id", c.id));
    } catch (e) {
      console.error(e);
      toast("Не получилось удалить комментарий");
      return;
    }
    detail.comments = detail.comments.filter((x) => x.id !== c.id);
    if (p) {
      p.commentCount = detail.comments.length;
      renderComments(p);
      renderGallery();
    }
  }

  function fitTextarea() {
    const t = $("lb-cinput");
    t.style.height = "auto";
    t.style.height = Math.min(160, t.scrollHeight + 2) + "px";
  }

  function step(dir) {
    const n = lb + dir;
    if (lb < 0 || n < 0 || n >= photos.length) return;
    if (me.couple) saveCaption();
    lb = n;
    showPhoto();
  }

  async function saveCaption() {
    const p = photos[lb];
    if (!p || !me.couple) return;
    const v = $("lb-caption").value.trim();
    if (v === p.caption) return;
    const old = p.caption;
    p.caption = v;
    try {
      check(await sb.from("photos").update({ caption: v }).eq("id", p.id));
      renderGallery();
      toast("Подпись сохранена");
    } catch (e) {
      console.error(e);
      p.caption = old;
      toast("Не получилось сохранить подпись");
    }
  }

  async function deletePhoto() {
    const p = photos[lb];
    if (!p || !me.couple) return;
    if (!confirm("Удалить это фото? Оно пропадёт у всех, вместе с лайками и комментариями.")) return;
    try {
      check(await sb.from("photos").delete().eq("id", p.id));
      await sb.storage.from(BUCKET).remove([p.full_path, p.thumb_path]);
    } catch (e) {
      console.error(e);
      toast("Не получилось удалить фото");
      return;
    }
    delete urlCache[p.full_path];
    delete urlCache[p.thumb_path];
    saveUrlCache();
    photos = photos.filter((x) => x !== p);
    renderGallery();
    toast("Фото удалено");
    if (!photos.length) return closeLightbox();
    if (lb >= photos.length) lb = photos.length - 1;
    showPhoto();
  }

  async function downloadPhoto() {
    const p = photos[lb];
    if (!p) return;
    try {
      const [url] = await sign([p.full_path]);
      const res = await fetch(url);
      if (!res.ok) throw new Error("download " + res.status);
      const u = URL.createObjectURL(await res.blob());
      const a = h("a", { href: u, download: `aziz-sevinch-${new Date(p.created_at).toISOString().slice(0, 10)}.jpg` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 10000);
    } catch (e) {
      console.error(e);
      toast("Не получилось скачать фото");
    }
  }

  /* ---------- music (Яндекс Музыка) ---------- */

  const cleanTitle = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const htmlText = (s) => new DOMParser().parseFromString(s, "text/html").body.textContent;

  // Название песни: из HTML-кода Яндекса («Слушайте <a>Трек</a> — <a>Исполнитель</a> на Яндекс Музыке»)
  // или из текста, который стоит перед ссылкой.
  function musicTitle(raw) {
    const links = [...raw.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => cleanTitle(htmlText(m[1]))).filter(Boolean);
    if (links.length) return cleanTitle(links.length > 1 ? `${links[0]} — ${links.slice(1).join(", ")}` : links[0]);
    if (/<iframe/i.test(raw)) return "";
    const before = raw.split(/https?:\/\//i)[0]
      .replace(/слушайте|на яндекс[\s.]*музыке|яндекс[\s.]*музыка/gi, " ")
      .replace(/[«»"“”:]+/g, " ");
    const t = cleanTitle(before).replace(/^[\s—–-]+|[\s—–-]+$/g, "");
    return t.length >= 2 ? t : "";
  }

  // Принимает ссылку на трек, альбом или плейлист либо HTML-код плеера и возвращает адрес плеера.
  function parseMusic(input) {
    let s = String(input || "").trim();
    let height = 0;
    const title = musicTitle(s);
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(s);
    if (src) {
      const hm = /height\s*[:=]\s*["']?(\d+)/i.exec(s);
      if (hm) height = +hm[1];
      s = src[1].replace(/&amp;/g, "&");
    } else {
      const link = /https:\/\/music\.yandex\.[a-z.]+\/\S+/i.exec(s);
      if (link) s = link[0];
    }
    let u;
    try { u = new URL(s); } catch { return null; }
    if (u.protocol !== "https:" || !/^music\.yandex\.[a-z.]+$/.test(u.hostname)) return null;
    const base = `https://${u.hostname}/iframe/`;
    const p = u.pathname;
    let m, out = null, kind = "list";
    if (p.startsWith("/iframe")) { out = u.href; kind = /track/.test(u.href) ? "track" : "list"; }
    else if ((m = /^\/album\/(\d+)\/track\/(\d+)/.exec(p))) { out = `${base}#track/${m[2]}/${m[1]}`; kind = "track"; }
    else if ((m = /^\/track\/(\d+)/.exec(p))) {
      const album = u.searchParams.get("albumId") || u.searchParams.get("album");
      out = album ? `${base}#track/${m[1]}/${album}` : `${base}#track/${m[1]}`;
      kind = "track";
    }
    else if ((m = /^\/album\/(\d+)/.exec(p))) out = `${base}#album/${m[1]}`;
    else if ((m = /^\/users\/([^/]+)\/playlists\/(\d+)/.exec(p))) out = `${base}#playlist/${m[1]}/${m[2]}`;
    else if ((m = /^\/playlists\/([\w.-]+)/.exec(p))) out = `${base}#playlist/${m[1]}`;
    if (!out) return null;
    if (!height) height = kind === "track" ? 180 : 420;
    const res = { src: out, height: Math.min(560, Math.max(100, height)) };
    if (title) res.title = title;
    return res;
  }

  // Сохранённое значение снова проверяется: в плеер попадают только адреса Яндекс Музыки.
  function storedMusic(json) {
    if (!json) return null;
    try {
      const o = JSON.parse(json);
      const m = parseMusic(o.src);
      if (!m) return null;
      if (o.height) m.height = Math.min(560, Math.max(100, +o.height || m.height));
      const t = typeof o.title === "string" ? cleanTitle(o.title) : "";
      if (t) m.title = t; else delete m.title;
      return m;
    } catch { return null; }
  }

  // Обычная страница песни в Яндекс Музыке: на телефоне она открывается в приложении.
  function musicPage(src) {
    let u;
    try { u = new URL(src); } catch { return ""; }
    const host = u.hostname;
    const path = (u.hash ? u.hash.slice(1) : u.pathname.replace(/^\/iframe\/?/, "")).replace(/^\/+/, "");
    let m;
    if ((m = /^track\/(\d+)\/(\d+)/.exec(path))) return `https://${host}/album/${m[2]}/track/${m[1]}`;
    if ((m = /^album\/(\d+)\/track\/(\d+)/.exec(path))) return `https://${host}/album/${m[1]}/track/${m[2]}`;
    if ((m = /^track\/(\d+)/.exec(path))) return `https://${host}/track/${m[1]}`;
    if ((m = /^album\/(\d+)/.exec(path))) return `https://${host}/album/${m[1]}`;
    if ((m = /^playlist\/([^/]+)\/(\d+)/.exec(path))) return `https://${host}/users/${m[1]}/playlists/${m[2]}`;
    if ((m = /^playlist\/([\w.-]+)/.exec(path))) return `https://${host}/playlists/${m[1]}`;
    return `https://${host}/`;
  }

  // На телефоне встроенный плеер Яндекса часто просит капчу, поэтому там вместо него
  // карточка песни, которая открывает её в приложении Яндекс Музыки.
  const phone = matchMedia("(hover: none) and (pointer: coarse)");

  const musicFrame = (m) => h("iframe", {
    src: m.src, title: "Яндекс Музыка", allow: "autoplay; clipboard-write; encrypted-media", style: `height:${m.height}px`,
  });

  const musicCard = (m) => h("div", { class: "song-card" },
    h("span", { class: "song-disc" }, icon("note")),
    h("span", { class: "song-text" },
      h("b", {}, m.title || "Яндекс Музыка"),
      m.title ? h("small", {}, "Яндекс Музыка") : null),
    h("a", { class: "btn btn-primary btn-sm", href: musicPage(m.src), target: "_blank", rel: "noopener" }, "▶ Слушать"));

  const musicView = (m) => (phone.matches ? musicCard(m) : musicFrame(m));

  let mainMusic = null;
  let mainSuspended = false;

  function applyMain() {
    const frame = $("music-frame");
    frame.textContent = "";
    $("music").hidden = !mainMusic && !me.couple;
    $("music-change").hidden = !me.couple;
    $("music-hint").hidden = !mainMusic;
    $("music-hint").textContent = phone.matches
      ? "Песня откроется в приложении Яндекс Музыки и будет играть, пока вы листаете фото."
      : "Нажмите ▶ в плеере — музыка будет играть, пока вы листаете фото.";
    if (mainMusic) { frame.append(musicView(mainMusic)); return; }
    if (me.couple) {
      frame.append(h("div", { class: "music-empty" },
        h("p", {}, "Здесь будет играть наша песня"),
        h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openMusicDialog("main") }, "Добавить песню")));
    }
  }

  async function initMusic() {
    try {
      const { data, error } = await sb.from("settings").select("value").eq("key", "music").maybeSingle();
      if (error) throw error;
      mainMusic = storedMusic(data && data.value);
    } catch (e) { console.error(e); }
    if (!mainMusic && CFG.music) mainMusic = parseMusic(CFG.music);
    applyMain();
    setMusicOpen(!!mainMusic);
  }

  // Песня фото и общая песня не должны играть одновременно: когда включают песню фото,
  // общий плеер выгружается, а после закрытия фото возвращается.
  function suspendMain() {
    if (mainSuspended || !mainMusic) return;
    mainSuspended = true;
    $("music-frame").textContent = "";
  }
  function resumeMain() {
    if (!mainSuspended) return;
    mainSuspended = false;
    applyMain();
  }

  function renderPhotoMusic(p) {
    const box = $("lb-music");
    box.textContent = "";
    const m = storedMusic(p.music);
    if (m) {
      box.append(
        h("div", { class: "lbm-head" }, icon("note"), h("span", {}, "Песня этого фото"),
          me.couple ? h("button", { type: "button", class: "link", onclick: () => openMusicDialog("photo") }, "Сменить") : null),
        musicView(m));
    } else if (me.couple) {
      box.append(h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: () => openMusicDialog("photo") },
        icon("note"), "Добавить песню к фото"));
    }
  }

  // Плеер в углу сворачивается, когда листают фото; музыка при этом не прерывается.
  let musicY = 0;
  function setMusicOpen(open) {
    $("music").classList.toggle("open", open);
    $("music-toggle").setAttribute("aria-expanded", String(open));
    musicY = window.scrollY;
  }

  let musicTarget = "main";
  let musicNow = null;      // песня, которую меняют (или null)
  let musicPrefill = "";    // ссылка, подставленная в поле при открытии
  let nameTouched = false;  // название вписали руками — не перезаписывать его

  function openMusicDialog(target) {
    musicTarget = target;
    const forPhoto = target === "photo";
    musicNow = forPhoto ? storedMusic(photos[lb] && photos[lb].music) : mainMusic;
    musicPrefill = musicNow ? musicPage(musicNow.src) : "";
    nameTouched = false;
    $("music-title").textContent = forPhoto ? "Песня для этого фото" : "Наша песня";
    $("music-note").textContent = forPhoto
      ? "Её сможет включить каждый, кто откроет это фото."
      : "Она играет на всём сайте — у вас и у гостей.";
    $("music-remove").hidden = !musicNow;
    $("music-input").value = musicPrefill;
    $("music-name").value = musicNow && musicNow.title || "";
    $("music-error").textContent = "";
    $("music-dialog").showModal();
    if (!phone.matches) $("music-input").focus();
  }

  // Когда вставляют HTML-код, название песни подставляется само.
  function musicInputChanged() {
    if (nameTouched) return;
    const v = $("music-input").value;
    $("music-name").value = v.trim() === musicPrefill ? (musicNow && musicNow.title || "") : musicTitle(v);
  }

  async function storeMusic(m) {
    const val = m ? JSON.stringify(m) : null;
    if (musicTarget === "photo") {
      const p = photos[lb];
      if (!p) return;
      check(await sb.from("photos").update({ music: val }).eq("id", p.id));
      p.music = val;
      renderPhotoMusic(p);
      renderGallery();
    } else {
      if (val) check(await sb.from("settings").upsert({ key: "music", value: val, updated_at: new Date().toISOString() }));
      else check(await sb.from("settings").delete().eq("key", "music"));
      mainMusic = m;
      mainSuspended = false;
      applyMain();
      setMusicOpen(!!m);
    }
  }

  async function musicAction(m, okText) {
    $("music-save").disabled = true;
    $("music-remove").disabled = true;
    try {
      await storeMusic(m);
      $("music-dialog").close();
      toast(okText);
    } catch (err) {
      console.error(err);
      $("music-error").textContent = "Не получилось сохранить, попробуйте ещё раз.";
    } finally {
      $("music-save").disabled = false;
      $("music-remove").disabled = false;
    }
  }

  function saveMusic(e) {
    e.preventDefault();
    const raw = $("music-input").value.trim();
    const m = musicNow && raw === musicPrefill ? { ...musicNow } : parseMusic(raw);
    if (!m) {
      $("music-error").textContent = "Не похоже на ссылку Яндекс Музыки. Лучше всего вставить «HTML-код» из меню «Поделиться».";
      return;
    }
    const title = cleanTitle($("music-name").value);
    if (title) m.title = title; else delete m.title;
    musicAction(m, "Песня сохранена 🎵");
  }

  /* ---------- floating hearts on the gate ---------- */

  function hearts() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = document.querySelector(".hearts");
    for (let i = 0; i < 16; i++) {
      const s = 8 + Math.random() * 18;
      box.append(h("i", {
        style: `left:${Math.random() * 100}%;width:${s}px;height:${s}px;` +
          `animation-duration:${10 + Math.random() * 14}s;animation-delay:${-Math.random() * 20}s;` +
          `opacity:${0.15 + Math.random() * 0.35}`,
      }));
    }
  }

  /* ---------- wiring ---------- */

  function wire() {
    $("add-btn").addEventListener("click", pickFiles);
    $("file-input").addEventListener("change", (e) => {
      const files = e.target.files;
      if (files && files.length) uploadFiles(files);
      e.target.value = "";
    });

    $("lb-close").addEventListener("click", closeLightbox);
    $("lb-prev").addEventListener("click", () => step(-1));
    $("lb-next").addEventListener("click", () => step(1));
    $("lb-delete").addEventListener("click", deletePhoto);
    $("lb-download").addEventListener("click", downloadPhoto);
    $("lb-like").addEventListener("click", () => toggleLike(false));
    $("lb-to-comments").addEventListener("click", () => {
      $("lb-cform").scrollIntoView({ block: "center", behavior: "smooth" });
      $("lb-cinput").focus({ preventScroll: true });
    });
    $("lb-caption").addEventListener("change", saveCaption);
    $("lb-caption").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
    $("lb-cform").addEventListener("submit", addComment);
    $("lb-cinput").addEventListener("input", fitTextarea);
    $("lb-cinput").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(hover: hover)").matches) {
        e.preventDefault();
        $("lb-cform").requestSubmit();
      }
    });
    const stage = $("lb-stage");
    stage.addEventListener("click", (e) => { if (e.target === stage) closeLightbox(); });
    stage.addEventListener("dblclick", (e) => {
      if (e.target.id !== "lb-img") return;
      burst();
      toggleLike(true);
    });
    window.addEventListener("popstate", hideLightbox);

    let tx = null, ty = 0;
    stage.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) { tx = null; return; }
      tx = e.touches[0].clientX;
      ty = e.touches[0].clientY;
    }, { passive: true });
    stage.addEventListener("touchend", (e) => {
      if (tx == null) return;
      const dx = e.changedTouches[0].clientX - tx;
      const dy = e.changedTouches[0].clientY - ty;
      tx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    });

    document.addEventListener("keydown", (e) => {
      if (lb < 0 || $("music-dialog").open) return;
      const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === "Escape" && !typing) closeLightbox();
      else if (typing) return;
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    });

    // Нажали на плеер песни фото — выгружаем общий плеер, чтобы песни не играли вместе.
    window.addEventListener("blur", () => setTimeout(() => {
      const a = document.activeElement;
      if (a && a.tagName === "IFRAME" && $("lb-music").contains(a)) suspendMain();
    }, 0));

    $("music-toggle").addEventListener("click", () => setMusicOpen(!$("music").classList.contains("open")));
    $("music-change").addEventListener("click", () => openMusicDialog("main"));
    $("music-change-2").addEventListener("click", () => openMusicDialog("main"));
    $("music-form").addEventListener("submit", saveMusic);
    $("music-input").addEventListener("input", musicInputChanged);
    $("music-name").addEventListener("input", () => { nameTouched = true; });
    $("music-cancel").addEventListener("click", () => $("music-dialog").close());
    $("music-remove").addEventListener("click", () => musicAction(null, "Песня убрана"));
    window.addEventListener("scroll", () => {
      if ($("music").classList.contains("open") && Math.abs(window.scrollY - musicY) > 240) setMusicOpen(false);
    }, { passive: true });

    $("logout-btn").addEventListener("click", async () => {
      await sb.auth.signOut().catch(() => {});
      ls.del("as-urls");
      ls.del("as-guest");
      relock();
    });

    // Перетаскивание фото на страницу (на компьютере, только для вас двоих)
    let depth = 0;
    const canDrop = (e) => appOpen && me && me.couple && e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    window.addEventListener("dragenter", (e) => { if (!canDrop(e)) return; depth++; $("drop").hidden = false; });
    window.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; $("drop").hidden = true; } });
    window.addEventListener("dragover", (e) => { if (canDrop(e)) e.preventDefault(); });
    window.addEventListener("drop", (e) => {
      if (!canDrop(e)) return;
      e.preventDefault();
      depth = 0;
      $("drop").hidden = true;
      uploadFiles(e.dataTransfer.files);
    });

    // Вернулись на вкладку — подтягиваем новые фото, лайки и комментарии
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && appOpen && lb < 0 && !uploading && Date.now() - lastLoad > 30000) loadPhotos();
    });
  }

  async function start() {
    wire();
    hearts();
    if (!configured) {
      const box = gateScreen(null);
      box.append(h("h2", {}, "Альбом ещё настраивается"), h("p", { class: "sub" }, "Загляните чуть позже ❤️"));
      return;
    }
    try {
      const session = await currentSession();
      if (session && coupleName(session.user.email)) {
        if (ss.get("as-gate") === "1") return await enterApp();
        return showQuestion(0);
      }
      if (session) return await enterApp();
    } catch (e) {
      console.error(e);
      return showWelcome("Не получилось открыть альбом. Проверьте интернет.");
    }
    showWelcome();
  }

  start();
})();
