(() => {
  "use strict";

  const CFG = window.SITE_CONFIG || {};
  const SALT = "aziz-sevinch";
  const ITERATIONS = 150000;
  const PEOPLE = { "Азиз": "добавил", "Севинч": "добавила" };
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

  /* ---------- storage: Supabase or this browser (demo) ---------- */

  function supaStore() {
    const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "as-auth" },
    });
    const BUCKET = "photos";
    const TTL = 7 * 86400; // секунд
    let cache = {};
    try { cache = JSON.parse(ls.get("as-urls") || "{}") || {}; } catch {}
    const saveCache = () => {
      const now = Date.now();
      for (const k of Object.keys(cache)) if (cache[k].exp < now) delete cache[k];
      ls.set("as-urls", JSON.stringify(cache));
    };

    // Ссылки на фото подписаны и живут неделю; храним их, чтобы браузер брал фото из кэша.
    async function sign(paths) {
      const now = Date.now();
      const need = paths.filter((p) => !(cache[p] && cache[p].exp > now + 3600e3));
      if (need.length) {
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(need, TTL);
        if (error) throw error;
        for (const r of data) if (r.signedUrl) cache[r.path] = { url: r.signedUrl, exp: now + TTL * 1000 };
        saveCache();
      }
      return paths.map((p) => (cache[p] ? cache[p].url : ""));
    }

    const check = ({ error }) => { if (error) throw error; };

    return {
      shared: true,
      async hasSession() {
        const { data } = await sb.auth.getSession();
        return !!(data && data.session);
      },
      async login(password) {
        check(await sb.auth.signInWithPassword({ email: CFG.loginEmail, password }));
      },
      async logout() {
        await sb.auth.signOut();
        ls.del("as-urls");
      },
      async list() {
        const { data, error } = await sb.from("photos").select("*").order("created_at", { ascending: false });
        if (error) throw error;
        const thumbs = await sign(data.map((r) => r.thumb_path));
        return data.map((r, i) => ({ ...r, thumbUrl: thumbs[i] }));
      },
      async fullUrl(item) {
        return (await sign([item.full_path]))[0];
      },
      async fullBlob(item) {
        const res = await fetch(await this.fullUrl(item));
        if (!res.ok) throw new Error("download " + res.status);
        return res.blob();
      },
      async add({ full, thumb, width, height, author }) {
        const id = crypto.randomUUID();
        const full_path = `full/${id}.jpg`;
        const thumb_path = `thumb/${id}.jpg`;
        const opts = { contentType: "image/jpeg", cacheControl: "31536000" };
        check(await sb.storage.from(BUCKET).upload(full_path, full, opts));
        try {
          check(await sb.storage.from(BUCKET).upload(thumb_path, thumb, opts));
          const { data, error } = await sb.from("photos")
            .insert({ id, full_path, thumb_path, width, height, author }).select().single();
          if (error) throw error;
          return { ...data, thumbUrl: (await sign([thumb_path]))[0] };
        } catch (e) {
          await sb.storage.from(BUCKET).remove([full_path, thumb_path]);
          throw e;
        }
      },
      async setCaption(item, caption) {
        check(await sb.from("photos").update({ caption }).eq("id", item.id));
      },
      async remove(item) {
        check(await sb.from("photos").delete().eq("id", item.id));
        await sb.storage.from(BUCKET).remove([item.full_path, item.thumb_path]);
        delete cache[item.full_path];
        delete cache[item.thumb_path];
        saveCache();
      },
      async getSetting(key) {
        const { data, error } = await sb.from("settings").select("value").eq("key", key).maybeSingle();
        if (error) throw error;
        return data ? data.value : null;
      },
      async setSetting(key, value) {
        check(await sb.from("settings").upsert({ key, value, updated_at: new Date().toISOString() }));
      },
    };
  }

  function localStore() {
    let dbp;
    const open = () => (dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open("aziz-sevinch", 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("photos", { keyPath: "id" });
        r.result.createObjectStore("settings");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = async (name, mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(name, mode);
        const req = fn(t.objectStore(name));
        t.oncomplete = () => res(req ? req.result : undefined);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error);
      });
    };
    const urls = new Map();
    const url = (key, blob) => {
      if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob));
      return urls.get(key);
    };
    return {
      shared: false,
      async hasSession() { return true; },
      async login() {},
      async logout() {},
      async list() {
        const all = await tx("photos", "readonly", (s) => s.getAll());
        all.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        return all.map((r) => ({ ...r, thumbUrl: url(r.id + ":t", r.thumb) }));
      },
      async fullUrl(item) { return url(item.id + ":f", item.full); },
      async fullBlob(item) { return item.full; },
      async add({ full, thumb, width, height, author }) {
        const r = { id: crypto.randomUUID(), full, thumb, width, height, author, caption: "", created_at: new Date().toISOString() };
        await tx("photos", "readwrite", (s) => s.put(r));
        return { ...r, thumbUrl: url(r.id + ":t", thumb) };
      },
      async setCaption(item, caption) {
        const r = await tx("photos", "readonly", (s) => s.get(item.id));
        if (r) { r.caption = caption; await tx("photos", "readwrite", (s) => s.put(r)); }
      },
      async remove(item) { await tx("photos", "readwrite", (s) => s.delete(item.id)); },
      async getSetting(key) { return (await tx("settings", "readonly", (s) => s.get(key))) ?? null; },
      async setSetting(key, value) { await tx("settings", "readwrite", (s) => s.put(value, key)); },
    };
  }

  const store = CFG.supabaseUrl && CFG.supabaseKey && window.supabase ? supaStore() : localStore();

  /* ---------- quiz ---------- */

  const QUIZ = CFG.quiz || [];
  const answers = {};
  const YES = ["Верно! ❤️", "Правильно 😍", "Да! 🥰", "Конечно 💞"];
  const NO = ["Неа 🙈", "Подумай ещё 😏", "Мимо 💔", "Не-а, попробуй снова", "Холодно 🥶"];

  const author = () => ls.get("as-author") || "";

  function renderSteps(active) {
    const steps = $("steps");
    steps.textContent = "";
    QUIZ.forEach((_, i) => steps.append(h("span", { class: i < active ? "done" : i === active ? "on" : "" })));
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

  function showQuestion(i) {
    if (i >= QUIZ.length) return showWho();
    const q = QUIZ[i];
    renderSteps(i);
    const box = $("question");
    box.textContent = "";
    box.append(h("p", { class: "q-num" }, `Вопрос ${i + 1} из ${QUIZ.length}`), h("h2", {}, q.text));
    const mood = h("p", { class: "mood", role: "status" });

    if (q.dates) {
      const inputs = q.dates.map((name) => {
        const input = h("input", {
          type: "text", inputMode: "numeric", autocomplete: "off", maxLength: 10,
          placeholder: "ДД.ММ.ГГГГ", id: "d-" + name, oninput: maskDate,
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
        if (bad) { setMood(mood, "Напишите дату так: 30.12.2000", "no"); shake(); return; }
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
      box.append(form, mood);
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
    box.append(list, mood);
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

  function showWho() {
    renderSteps(QUIZ.length);
    const box = $("question");
    box.textContent = "";
    if (author()) return enter();
    box.append(
      h("p", { class: "q-num" }, "Все ответы верные"),
      h("h2", {}, "Это точно вы ❤️ А кто сейчас заходит?"),
      h("div", { class: "options two" },
        Object.keys(PEOPLE).map((name) => h("button", {
          type: "button", class: "option center",
          onclick: () => { ls.set("as-author", name); enter(); },
        }, name))),
    );
  }

  async function password() {
    return sha(`${SALT}:pw:${QUIZ.map((q) => answers[q.id]).join("|")}`);
  }

  async function enter() {
    const box = $("question");
    box.textContent = "";
    const status = h("p", { class: "mood" }, "Открываю наш альбом…");
    box.append(h("h2", {}, `Привет, ${author()} ❤️`), status);
    try {
      if (QUIZ.every((q) => answers[q.id])) await store.login(await password());
    } catch (e) {
      console.error(e);
      status.className = "mood no";
      status.textContent = "Не получилось подключиться к альбому. Проверьте интернет.";
      box.append(h("button", { type: "button", class: "btn btn-primary btn-wide", onclick: enter }, "Попробовать ещё раз"));
      return;
    }
    try { sessionStorage.setItem("as-gate", "1"); } catch {}
    openApp();
  }

  /* ---------- album ---------- */

  let photos = [];
  let lastLoad = 0;
  let appOpen = false;

  function openApp() {
    appOpen = true;
    const gate = $("gate");
    gate.classList.add("leaving");
    setTimeout(() => { gate.hidden = true; }, 650);
    $("app").hidden = false;
    $("demo-banner").hidden = store.shared;
    renderTogether();
    renderWho();
    initMusic();
    loadPhotos();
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

  function renderWho() {
    const a = author();
    $("who-btn").textContent = a ? `Я — ${a} (сменить)` : "Кто я?";
  }

  async function loadPhotos() {
    const g = $("gallery");
    if (!photos.length) {
      g.textContent = "";
      g.append(h("p", { class: "loading" }, "Загружаю наши фото…"));
    }
    try {
      photos = await store.list();
      lastLoad = Date.now();
      renderGallery();
    } catch (e) {
      console.error(e);
      if (!(await store.hasSession().catch(() => false))) return relock();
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
        h("p", {}, "Загрузите первое совместное фото — оно сразу появится у вас обоих."),
        h("button", { type: "button", class: "btn btn-primary", onclick: pickFiles }, "Добавить фото")));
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
      group.append(h("button", { type: "button", class: "tile", onclick: () => openLightbox(i) },
        img, p.caption ? h("span", { class: "tile-cap" }, p.caption) : null));
    });
  }

  function relock() {
    try { sessionStorage.removeItem("as-gate"); } catch {}
    location.reload();
  }

  /* ---------- upload ---------- */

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

  let uploading = false;
  async function uploadFiles(fileList) {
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
        const item = await store.add({ full: full.blob, thumb: thumb.blob, width: full.w, height: full.h, author: author() });
        photos.unshift(item);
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

  /* ---------- lightbox ---------- */

  let lb = -1;
  let lbToken = 0;

  function openLightbox(i) {
    lb = i;
    $("lightbox").hidden = false;
    document.body.classList.add("no-scroll");
    history.pushState({ lb: true }, "");
    showPhoto();
    $("lb-close").focus({ preventScroll: true });
  }

  function hideLightbox() {
    if (lb < 0) return;
    lb = -1;
    $("lightbox").hidden = true;
    $("lb-img").removeAttribute("src");
    document.body.classList.remove("no-scroll");
  }

  function closeLightbox() {
    if (history.state && history.state.lb) history.back();
    else hideLightbox();
  }

  async function showPhoto() {
    const p = photos[lb];
    if (!p) return closeLightbox();
    const token = ++lbToken;
    const img = $("lb-img");
    img.src = p.thumbUrl;
    img.alt = p.caption || "Наше фото";
    $("lb-caption").value = p.caption || "";
    const d = new Date(p.created_at);
    const who = p.author && PEOPLE[p.author] ? `${PEOPLE[p.author]} ${p.author} · ` : "";
    $("lb-meta").textContent = who + dayLabel(d);
    $("lb-prev").disabled = lb <= 0;
    $("lb-next").disabled = lb >= photos.length - 1;
    try {
      const url = await store.fullUrl(p);
      const full = new Image();
      full.onload = () => { if (token === lbToken) img.src = url; };
      full.src = url;
    } catch (e) { console.error(e); }
  }

  function step(dir) {
    const n = lb + dir;
    if (lb < 0 || n < 0 || n >= photos.length) return;
    saveCaption();
    lb = n;
    showPhoto();
  }

  async function saveCaption() {
    const p = photos[lb];
    if (!p) return;
    const v = $("lb-caption").value.trim();
    if (v === (p.caption || "")) return;
    const old = p.caption;
    p.caption = v;
    try {
      await store.setCaption(p, v);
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
    if (!p) return;
    if (!confirm("Удалить это фото? Оно пропадёт у вас обоих.")) return;
    try {
      await store.remove(p);
    } catch (e) {
      console.error(e);
      toast("Не получилось удалить фото");
      return;
    }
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
      const blob = await store.fullBlob(p);
      const u = URL.createObjectURL(blob);
      const d = new Date(p.created_at);
      const a = h("a", { href: u, download: `aziz-sevinch-${d.toISOString().slice(0, 10)}.jpg` });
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

  // Принимает ссылку на трек/альбом/плейлист или HTML-код плеера и возвращает адрес плеера.
  function parseMusic(input) {
    let s = String(input || "").trim();
    let height = 0;
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(s);
    if (src) {
      const hm = /height\s*[:=]\s*["']?(\d+)/i.exec(s);
      if (hm) height = +hm[1];
      s = src[1].replace(/&amp;/g, "&");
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
    return { src: out, height: Math.min(560, Math.max(100, height)) };
  }

  function applyMusic(m) {
    const frame = $("music-frame");
    frame.textContent = "";
    $("music-hint").hidden = !m;
    if (!m) {
      frame.append(h("div", { class: "music-empty" },
        h("p", {}, "Здесь будет играть наша песня"),
        h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: openMusicDialog }, "Добавить песню")));
      return;
    }
    frame.append(h("iframe", {
      src: m.src, title: "Яндекс Музыка", allow: "autoplay; clipboard-write; encrypted-media",
      style: `height:${m.height}px`,
    }));
  }

  async function initMusic() {
    $("music").hidden = false;
    setMusicOpen(true);
    let m = null;
    try {
      const saved = await store.getSetting("music");
      if (saved) {
        const o = JSON.parse(saved);
        m = parseMusic(o.src);
        if (m && o.height) m.height = Math.min(560, Math.max(100, +o.height || m.height));
      }
    } catch (e) { console.error(e); }
    if (!m && CFG.music) m = parseMusic(CFG.music);
    applyMusic(m);
  }

  // Открытый плеер сворачивается, когда листают фото. Он остаётся на странице, музыка не прерывается.
  let musicY = 0;
  function setMusicOpen(open) {
    $("music").classList.toggle("open", open);
    $("music-toggle").setAttribute("aria-expanded", String(open));
    musicY = window.scrollY;
  }
  window.addEventListener("scroll", () => {
    if ($("music").classList.contains("open") && Math.abs(window.scrollY - musicY) > 240) setMusicOpen(false);
  }, { passive: true });

  function openMusicDialog() {
    $("music-input").value = "";
    $("music-error").textContent = "";
    $("music-dialog").showModal();
    $("music-input").focus();
  }

  async function saveMusic(e) {
    e.preventDefault();
    const m = parseMusic($("music-input").value);
    if (!m) {
      $("music-error").textContent = "Не похоже на ссылку Яндекс Музыки. Лучше всего вставить «HTML-код» из меню «Поделиться».";
      return;
    }
    $("music-save").disabled = true;
    try {
      await store.setSetting("music", JSON.stringify(m));
      applyMusic(m);
      setMusicOpen(true);
      $("music-dialog").close();
      toast("Песня сохранена 🎵");
    } catch (err) {
      console.error(err);
      $("music-error").textContent = "Не получилось сохранить, попробуйте ещё раз.";
    } finally {
      $("music-save").disabled = false;
    }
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
    $("lb-caption").addEventListener("change", saveCaption);
    $("lb-caption").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
    $("lb-stage").addEventListener("click", (e) => { if (e.target.id === "lb-stage") closeLightbox(); });
    window.addEventListener("popstate", hideLightbox);

    let tx = null;
    const stage = $("lb-stage");
    stage.addEventListener("touchstart", (e) => { tx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener("touchend", (e) => {
      if (tx == null) return;
      const dx = e.changedTouches[0].clientX - tx;
      tx = null;
      if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    });

    document.addEventListener("keydown", (e) => {
      if (lb < 0 || e.target.id === "lb-caption") return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    });

    $("music-toggle").addEventListener("click", () => setMusicOpen(!$("music").classList.contains("open")));
    $("music-change").addEventListener("click", openMusicDialog);
    $("music-change-2").addEventListener("click", openMusicDialog);
    $("music-form").addEventListener("submit", saveMusic);
    $("music-cancel").addEventListener("click", () => $("music-dialog").close());

    $("who-btn").addEventListener("click", () => {
      const names = Object.keys(PEOPLE);
      const next = names[(names.indexOf(author()) + 1) % names.length];
      ls.set("as-author", next);
      renderWho();
      toast(`Теперь фото будут подписаны: ${next}`);
    });
    $("logout-btn").addEventListener("click", async () => {
      await store.logout().catch(() => {});
      relock();
    });

    // Перетаскивание фото на страницу (на компьютере)
    let depth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    window.addEventListener("dragenter", (e) => { if (!appOpen || !hasFiles(e)) return; depth++; $("drop").hidden = false; });
    window.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; $("drop").hidden = true; } });
    window.addEventListener("dragover", (e) => { if (appOpen && hasFiles(e)) e.preventDefault(); });
    window.addEventListener("drop", (e) => {
      if (!appOpen || !hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      $("drop").hidden = true;
      uploadFiles(e.dataTransfer.files);
    });

    // Вернулись на вкладку — подтягиваем новые фото второго человека
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && appOpen && lb < 0 && !uploading && Date.now() - lastLoad > 30000) loadPhotos();
    });
  }

  async function start() {
    wire();
    hearts();
    let passed = false;
    try { passed = sessionStorage.getItem("as-gate") === "1"; } catch {}
    if (passed && author() && (await store.hasSession().catch(() => false))) {
      $("gate").hidden = true;
      openApp();
      return;
    }
    showQuestion(0);
  }

  start();
})();
