/* umisama-slide-design-pattern — js/slides.js（依存なし）
   キー: → / Space / PageDown 次へ ・ ← / PageUp 前へ ・ Home / End
         o 一覧 ・ f 全画面 ・ p 印刷(PDF) ・ t タイマー停止/再開
         s スライドを別ウインドウに出し、このタブを発表者ビュー（現在時刻・経過時間・次のスライド・ノート）にする
         .frag の付いた要素は → で1つずつ表示される
   <body data-venue="…" data-credit="…"> がフッターに入る。
   スライド単位で data-venue / data-foot="off" で上書き可。 */
(() => {
  const deck = document.querySelector(".deck");
  const slides = [...deck.querySelectorAll(":scope > .slide")];
  const body = document.body;
  const cfg = deck.dataset;  // data-venue / data-credit は .deck に書く
  let cur = 0;

  // ---- 表示モード：?presenter … 発表者ビュー、?embed … 発表者ビューの中の小窓、どちらも無し … 本体 ----
  const params = new URLSearchParams(location.search);
  const mode = params.has("presenter") ? "presenter" : params.has("embed") ? "embed" : "main";

  // ---- 本体と発表者ビューのやりとり ----
  //   http(s) では BroadcastChannel、file:// でも届くように window.postMessage も併用する。
  //   同じメッセージが2経路で届くので、id で1回だけ処理する。
  const chan = "slides:" + location.pathname;
  const AUDIENCE = "slides-audience";  // スライドを出すポップアップの窓の名前
  const bc = "BroadcastChannel" in window ? new BroadcastChannel(chan) : null;
  const seen = new Set();
  const post = (msg, win) => {
    msg = { ...msg, chan, id: Date.now().toString(36) + Math.random().toString(36).slice(2) };
    try { bc && bc.postMessage(msg); } catch (_) {}
    try { if (win && !win.closed) win.postMessage(msg, "*"); } catch (_) {}
  };
  const listen = (fn) => {
    const take = (m, src) => {
      if (!m || m.chan !== chan || !m.id || seen.has(m.id)) return;
      seen.add(m.id);
      if (seen.size > 200) seen.delete(seen.values().next().value);
      fn(m, src);
    };
    if (bc) bc.onmessage = (e) => take(e.data, null);
    addEventListener("message", (e) => take(e.data, e.source));
  };

  if (mode === "presenter") { runPresenter(); return; }
  if (mode === "embed") body.classList.add("embed");

  // ---- デッキ変数の差し込み：<span data-var="venue"> 等に .deck の data-* を入れる ----
  //   data-prefix は値があるときだけ前に付く（例 " ・ "）。値が空なら要素ごと消える。
  deck.querySelectorAll("[data-var]").forEach((el) => {
    const v = (el.closest("[data-" + el.dataset.var + "]:not([data-var])") || deck).dataset[el.dataset.var] ?? "";
    if (!v) { el.remove(); return; }
    el.textContent = (el.dataset.prefix || "") + v;
  });

  // ---- フッター挿入 ----
  slides.forEach((s, i) => {
    if (s.dataset.foot === "off" || s.classList.contains("cover")) return;
    const venue = s.dataset.venue ?? cfg.venue ?? body.dataset.venue ?? "";
    const f = document.createElement("div");
    f.className = "foot";
    f.innerHTML = `<span class="venue"></span><span class="pg">${String(i + 1).padStart(2, "0")}</span>`;
    f.querySelector(".venue").textContent = venue;
    s.appendChild(f);
  });

  // ---- カタログ用：data-note をクラス名ラベルとして右上に出す ----
  slides.forEach((s) => {
    if (!s.dataset.note) return;
    const t = document.createElement("span");
    t.className = "note-tag";
    t.textContent = s.dataset.note;
    s.appendChild(t);
  });

  // ---- 操作バー：マウスを動かした時だけ表示 ----
  let uiTimer;
  addEventListener("mousemove", () => {
    if (mode === "embed") return;
    body.classList.add("ui");
    clearTimeout(uiTimer);
    uiTimer = setTimeout(() => body.classList.remove("ui"), 1800);
  });

  // ---- 縮尺 ----
  const fit = () => {
    if (body.classList.contains("overview")) return;
    const k = Math.min(innerWidth / 1920, innerHeight / 1080);
    deck.style.transform = `translate(${(innerWidth - 1920 * k) / 2}px, ${(innerHeight - 1080 * k) / 2}px) scale(${k})`;
  };
  addEventListener("resize", fit);

  // ---- 文字の自動フィット（高橋メソッド等） ----
  const fitText = (el) => {
    const box = el.parentElement;
    const maxW = box.clientWidth - 160, maxH = box.clientHeight - 160;
    let size = parseFloat(el.dataset.max || getComputedStyle(el).fontSize);
    el.style.fontSize = size + "px";
    while ((el.scrollWidth > maxW || el.scrollHeight > maxH) && size > 40) { size -= 8; el.style.fontSize = size + "px"; }
  };

  // ---- 弾幕 ----
  const runDanmaku = (s) => {
    const layer = s.querySelector(".layer");
    if (!layer) return;
    layer.innerHTML = "";
    const src = s.querySelector("template.comments");
    const lines = src ? src.content.textContent.split("\n").map(t => t.trim()).filter(Boolean) : [];
    lines.forEach((raw, i) => {
      const c = document.createElement("div");
      let t = raw;
      c.className = "cmt";
      if (t.startsWith("!")) { c.classList.add("red"); t = t.slice(1); }
      if (t.startsWith("#")) { c.classList.add("big"); t = t.slice(1); }
      c.textContent = t;
      c.style.top = (40 + ((i * 137) % 900)) + "px";
      c.style.fontSize = (52 + ((i * 29) % 30)) + "px";
      c.style.animationDuration = (6 + ((i * 7) % 5)) + "s";
      c.style.animationDelay = ((i * 0.45) % 6) + "s";
      layer.appendChild(c);
    });
  };

  // ---- 段階表示（.frag） ----
  const frags = (sl) => [...sl.querySelectorAll(".frag")];
  const syncFrag = (sl) => sl.classList.toggle("revealed", frags(sl).length > 0 && frags(sl).every((f) => f.classList.contains("on")));

  // ---- タイマー（.time[data-min]）：表示で開始、t で一時停止／再開 ----
  let tick = null, remain = 0, total = 0, paused = false;
  const drawTimer = (sl) => {
    const t = sl.querySelector(".time[data-min]");
    if (!t) return;
    const m = Math.floor(remain / 60), sec = remain % 60;
    t.textContent = `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    t.classList.toggle("done", remain <= 0);
    const bar = sl.querySelector(".tbar i");
    if (bar) bar.style.transform = `scaleX(${total ? remain / total : 0})`;
  };
  const startTimer = (sl) => {
    clearInterval(tick); tick = null;
    const t = sl.querySelector(".time[data-min]");
    if (!t) return;
    total = remain = Math.round(parseFloat(t.dataset.min) * 60); paused = false;
    drawTimer(sl);
    tick = setInterval(() => { if (paused || remain <= 0) return; remain--; drawTimer(sl); }, 1000);
  };

  // ---- 表示 ----
  const show = (n, dir) => {
    cur = Math.max(0, Math.min(slides.length - 1, n));
    slides.forEach((s, i) => s.classList.toggle("is-active", i === cur));
    const s = slides[cur];
    frags(s).forEach((f) => f.classList.toggle("on", dir === "back"));
    syncFrag(s);
    s.querySelectorAll("[data-fit]").forEach(fitText);
    if (s.classList.contains("danmaku")) runDanmaku(s);
    startTimer(s);
    try { history.replaceState(null, "", "#" + (cur + 1)); } catch (_) {}
    const pg = document.getElementById("ctrl-pg");
    if (pg) pg.textContent = `${cur + 1} / ${slides.length}`;
    notify();
  };
  const next = () => {
    const s = slides[cur], f = frags(s).find((x) => !x.classList.contains("on"));
    if (f) { f.classList.add("on"); syncFrag(s); notify(); return; }
    if (cur < slides.length - 1) show(cur + 1);
  };
  const prev = () => {
    const s = slides[cur], on = frags(s).filter((x) => x.classList.contains("on"));
    if (on.length) { on[on.length - 1].classList.remove("on"); syncFrag(s); notify(); return; }
    if (cur > 0) show(cur - 1, "back");
  };

  // n ページ目の、最初の k 個の段階表示まで出した状態にする
  const goTo = (n, k) => {
    show(n);
    frags(slides[cur]).forEach((f, i) => f.classList.toggle("on", i < k));
    syncFrag(slides[cur]);
    notify();
  };

  // ---- 発表者ビュー：本体からは今の位置を知らせ、発表者ビューからの操作を受ける ----
  let presWin = window.opener;  // ポップアップの窓なら、開いた元のタブ（＝発表者ビュー）
  function notify() {
    if (mode !== "main") return;
    const frag = frags(slides[cur]).filter((f) => f.classList.contains("on")).length;
    post({ type: "state", cur, frag }, presWin);
  }
  // s：スライドをポップアップの窓に出し、このタブは発表者ビューに切り替える
  const openPresenter = () => {
    if (window.name === AUDIENCE) return;  // ポップアップの窓で押したときは何もしない
    const u = new URL(location.href);
    u.hash = String(cur + 1);
    if (!window.open(u.href, AUDIENCE, "popup,width=1280,height=720")) {
      alert("ポップアップがブロックされました。このページのポップアップを許可してから、もう一度 s を押してください");
      return;
    }
    u.searchParams.set("presenter", "");
    location.href = u.href;
  };
  if (mode === "main") {
    listen((m, src) => {
      if (src) presWin = src;  // 本体を再読み込みしても、発表者ビューからの操作で再びつながる
      if (m.type === "hello") notify();
      else if (m.type === "cmd") {
        if (m.action === "next") next();
        else if (m.action === "prev") prev();
        else if (m.action === "go") goTo(m.n, m.k || 0);
      }
    });
    // 発表者ビューの読み込みを待って、何度か位置を知らせる（BroadcastChannel が届かない file:// 用）
    if (presWin) [500, 1500, 3000].forEach((t) => setTimeout(notify, t));
    const bar = document.querySelector(".ctrl");
    if (bar) {
      const b = document.createElement("button");
      b.type = "button";
      b.id = "ctrl-pv";
      b.textContent = "発表者";
      b.setAttribute("aria-label", "スライドを別ウインドウに出し、発表者ビューにする（s）");
      b.addEventListener("click", (e) => { e.stopPropagation(); openPresenter(); });
      bar.appendChild(b);
    }
  }

  // ---- 発表者ビューの小窓：親から言われたページ・段階表示だけを出す ----
  let embedWant = null;
  function embedApply() {
    if (!embedWant) return;
    show(embedWant.n);
    frags(slides[cur]).forEach((f, i) => f.classList.toggle("on", i < embedWant.k));
    syncFrag(slides[cur]);
  }
  if (mode === "embed") {
    addEventListener("message", (e) => {
      const m = e.data;
      if (e.source !== parent || !m || m.type !== "embed-show") return;
      embedWant = m;
      embedApply();
    });
  }

  addEventListener("keydown", (e) => {
    if (mode === "embed") return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (["ArrowRight", "PageDown", " ", "Enter"].includes(k)) { e.preventDefault(); next(); }
    else if (["ArrowLeft", "PageUp", "Backspace"].includes(k)) { e.preventDefault(); prev(); }
    else if (k === "Home") show(0);
    else if (k === "End") show(slides.length - 1);
    else if (k === "o") toggleOverview();
    else if (k === "f") { try { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())?.catch?.(() => {}); } catch (_) {} }
    else if (k === "p") print();
    else if (k === "t") paused = !paused;
    else if (k === "s") openPresenter();
  });
  const toggleOverview = () => {
    body.classList.toggle("overview");
    if (body.classList.contains("overview")) deck.style.transform = ""; else { fit(); show(cur); }
  };
  deck.addEventListener("click", (e) => {
    if (mode === "embed") return;
    const s = e.target.closest(".slide");
    if (body.classList.contains("overview")) { if (s) { body.classList.remove("overview"); show(slides.indexOf(s)); fit(); } return; }
    if (e.target.closest("a, button")) return;
    (e.clientX < innerWidth / 3 ? prev : next)();   // 左1/3で戻る、それ以外で進む
  });
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); };
  on("ctrl-prev", prev);
  on("ctrl-next", next);
  on("ctrl-ov", toggleOverview);

  // 目次リンク（<a href="#12">）で該当ページへ
  addEventListener("hashchange", () => { const n = parseInt(location.hash.slice(1), 10); if (Number.isFinite(n) && n - 1 !== cur) show(n - 1); });

  const start = parseInt(location.hash.slice(1), 10);
  fit();
  const startIdx = Number.isFinite(start) ? start - 1 : 0;
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    // フォントが揃ったら見出しの大きさを測り直す。待つ間に先へ進んでいたら、そのページのまま
    if (cur === Math.max(0, Math.min(slides.length - 1, startIdx))) show(cur);
    else slides[cur].querySelectorAll("[data-fit]").forEach(fitText);
    embedApply();  // 小窓では、フォント待ちの間に親から言われた位置に戻す
  });
  show(Number.isFinite(start) ? start - 1 : 0);

  // ---- 発表者ビュー本体（?presenter で開いた別ウインドウ） ----
  //   スライドの見た目は ?embed の iframe で本物をそのまま縮小して出す。ノートはこの DOM から読む。
  function runPresenter() {
    body.classList.add("presenter-mode");
    document.title = "発表者ビュー｜" + document.title;
    const total = slides.length;
    let target = window.opener;  // スライドの窓。操作を頼む相手（ポップアップから知らせが届いたら入れ替わる）
    let state = { cur: Math.min(total - 1, Math.max(0, (parseInt(location.hash.slice(1), 10) || 1) - 1)), frag: 0 };
    let startedAt = Date.now();

    const ui = document.createElement("div");
    ui.className = "pv";
    ui.innerHTML = `
      <header class="pv-top">
        <div class="pv-clock" aria-label="現在時刻"></div>
        <div class="pv-elapsed"><span class="pv-k">経過</span><b></b><button type="button" class="pv-reset">リセット</button></div>
        <div class="pv-pg"></div>
      </header>
      <div class="pv-body">
        <section class="pv-now">
          <div class="pv-label">いま<span class="pv-frag"></span></div>
          <div class="pv-frame"><iframe title="いまのスライド" tabindex="-1"></iframe></div>
        </section>
        <section class="pv-side">
          <div class="pv-label pv-next-label">次</div>
          <div class="pv-frame pv-next"><iframe title="次のスライド" tabindex="-1"></iframe><div class="pv-end">おわり</div></div>
          <div class="pv-label">ノート<span class="pv-size"><button type="button" data-d="-2" aria-label="ノートの文字を小さく">A−</button><button type="button" data-d="2" aria-label="ノートの文字を大きく">A＋</button></span></div>
          <div class="pv-notes"></div>
        </section>
      </div>
      <p class="pv-help"></p>`;
    body.appendChild(ui);
    const $ = (sel) => ui.querySelector(sel);
    const HELP = "→ / ← でスライドを送る（スライドの窓も一緒に動く） ・ r で経過時間をリセット ・ s でスライドの窓を開き直す";
    $(".pv-help").textContent = HELP;
    let linked = false;
    setTimeout(() => {
      if (!linked) $(".pv-help").textContent = "スライドの窓とつながっていません。s を押して、スライドの窓を開き直してください";
    }, 3500);

    // スライドの小窓。読み込みが終わったら、出してほしいページを伝える
    const embedUrl = (n) => {
      const u = new URL(location.href);
      u.searchParams.delete("presenter");
      u.searchParams.set("embed", "");
      u.hash = String(n + 1);
      return u.href;
    };
    const push = (f) => { if (f.loaded && f.want) f.el.contentWindow.postMessage({ type: "embed-show", ...f.want }, "*"); };
    const frames = [...ui.querySelectorAll("iframe")].map((el) => {
      const f = { el, want: null, loaded: false };
      el.addEventListener("load", () => { f.loaded = true; push(f); });
      return f;
    });
    const aim = (f, n, k) => {
      f.want = { n, k };
      if (!f.el.src) f.el.src = embedUrl(n);
      push(f);
    };

    const notesBox = $(".pv-notes");
    const render = () => {
      const { cur: n, frag } = state;
      const fragTotal = slides[n].querySelectorAll(".frag").length;
      const nextIsFrag = frag < fragTotal;
      const end = !nextIsFrag && n >= total - 1;
      aim(frames[0], n, frag);
      if (!end) aim(frames[1], nextIsFrag ? n : n + 1, nextIsFrag ? frag + 1 : 0);
      $(".pv-next").classList.toggle("is-end", end);
      $(".pv-next-label").textContent = nextIsFrag ? "次（このページの続き）" : "次";
      $(".pv-frag").textContent = fragTotal ? `段階表示 ${frag} / ${fragTotal}` : "";
      $(".pv-pg").textContent = `${n + 1} / ${total}`;
      const note = slides[n].querySelector("aside.notes");
      if (note && note.textContent.trim()) notesBox.replaceChildren(...note.cloneNode(true).childNodes);
      else notesBox.textContent = "（このページにはノートがありません）";
      notesBox.scrollTop = 0;
    };

    // ノートの文字の大きさ（この PC のブラウザに覚えておく）
    const sizeKey = "slides:notes-size";
    let size = 28;
    try { size = parseInt(localStorage.getItem(sizeKey), 10) || size; } catch (_) {}
    const applySize = () => { notesBox.style.fontSize = size + "px"; };
    ui.querySelectorAll(".pv-size button").forEach((b) => b.addEventListener("click", () => {
      size = Math.min(64, Math.max(16, size + Number(b.dataset.d)));
      try { localStorage.setItem(sizeKey, String(size)); } catch (_) {}
      applySize();
    }));

    // 現在時刻と経過時間
    const two = (v) => String(v).padStart(2, "0");
    const tickClock = () => {
      const d = new Date();
      $(".pv-clock").innerHTML = `${two(d.getHours())}:${two(d.getMinutes())}<small>:${two(d.getSeconds())}</small>`;
      const s = Math.floor((Date.now() - startedAt) / 1000);
      $(".pv-elapsed b").textContent = `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
    };
    const resetElapsed = () => { startedAt = Date.now(); tickClock(); };
    $(".pv-reset").addEventListener("click", resetElapsed);

    // 操作は本体に頼む。本体が動いたら state が返ってきて、こちらも描き直す。
    //   「次へ」ではなく行き先（ページと段階）を送る。同じスライドを別のタブでも開いていると
    //   どのタブも命令を受けるので、相対の「次へ」だとタブごとに位置がずれていくため。
    const fragCount = (n) => slides[n].querySelectorAll(".frag").length;
    const goTo = (n, k) => post({ type: "cmd", action: "go", n, k }, target);
    const goNext = () => {
      const { cur: n, frag: k } = state;
      if (k < fragCount(n)) goTo(n, k + 1);
      else if (n < total - 1) goTo(n + 1, 0);
    };
    const goPrev = () => {
      const { cur: n, frag: k } = state;
      if (k > 0) goTo(n, k - 1);
      else if (n > 0) goTo(n - 1, fragCount(n - 1));
    };
    const openAudience = () => {
      const u = new URL(location.href);
      u.searchParams.delete("presenter");
      u.hash = String(state.cur + 1);
      target = window.open(u.href, AUDIENCE, "popup,width=1280,height=720") || target;
    };
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (["ArrowRight", "PageDown", " ", "Enter"].includes(k)) { e.preventDefault(); goNext(); }
      else if (["ArrowLeft", "PageUp", "Backspace"].includes(k)) { e.preventDefault(); goPrev(); }
      else if (k === "Home") goTo(0, 0);
      else if (k === "End") goTo(total - 1, 0);
      else if (k === "r") resetElapsed();
      else if (k === "s") openAudience();
    });
    listen((m, src) => {
      if (m.type !== "state") return;
      if (src) target = src;
      if (!linked) { linked = true; $(".pv-help").textContent = HELP; }
      state = { cur: m.cur, frag: m.frag };
      render();
    });

    applySize();
    render();
    tickClock();
    setInterval(tickClock, 1000);
    post({ type: "hello" }, target);
  }
})();
