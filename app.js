/* Little Luxuries shop: loads products.json, loose search, category tabs, filters, sort, email pop-up. */
(function () {
  "use strict";
  var PAGE = 48;
  var state = { q: "", cat: "", sub: "", f: "all", sort: "featured", shown: PAGE };
  var all = [], taxonomy = [];
  var PAGE_CAT = document.body.getAttribute("data-cat") || "";  // category pages (/kitchen/ etc.) open on their own tab
  var $ = function (id) { return document.getElementById(id); };
  var grid = $("grid"), count = $("count"), empty = $("empty"), more = $("more"), qEl = $("q"), sortEl = $("sort");

  /* ---------- text helpers ---------- */
  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9$]+/g, " ").trim();
  }
  function stem(w) {
    if (w.length <= 3) return w;
    if (/ies$/.test(w)) return w.slice(0, -3) + "y";
    if (/(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (/s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function toks(s) { return norm(s).split(" ").filter(Boolean).map(stem); }
  var SYN = {
    candle: ["candle", "room fragrance", "candles fragrance"],
    coffee: ["coffee", "espresso", "pour over", "moka", "latte", "cometeer"],
    espresso: ["espresso", "coffee"],
    headphone: ["headphone", "earbud", "earphone", "airpod", "audio"],
    earbud: ["earbud", "airpod", "headphone"],
    soap: ["soap", "hand wash", "body wash", "cleanser", "bath"],
    luggage: ["luggage", "suitcase", "carry on", "carryon", "duffel", "duffle", "weekender"],
    suitcase: ["suitcase", "luggage", "carry on"],
    bag: ["bag", "tote", "backpack", "duffel", "purse"],
    shoe: ["shoe", "sneaker", "boot", "loafer", "footwear", "sandal"],
    sneaker: ["sneaker", "shoe", "footwear"],
    speaker: ["speaker", "soundbar", "audio"],
    sunglass: ["sunglass", "eyewear", "shade"],
    glass: ["glass", "eyewear", "glassware", "drinkware"],
    pan: ["pan", "skillet", "cookware", "pot"],
    mug: ["mug", "cup", "tumbler", "drinkware"],
    cup: ["cup", "mug", "tumbler"],
    tumbler: ["tumbler", "bottle", "drinkware"],
    knife: ["knife", "knive", "cutlery"],
    pillow: ["pillow", "bedding"],
    sheet: ["sheet", "bedding", "duvet"],
    blanket: ["blanket", "throw"],
    rug: ["rug", "carpet"],
    chair: ["chair", "seating", "furniture"],
    couch: ["couch", "sofa"],
    sofa: ["sofa", "couch"],
    lamp: ["lamp", "light", "lighting"],
    tv: ["tv", "television", "home theater"],
    gift: ["gift"],
    perfume: ["perfume", "fragrance", "cologne", "eau"],
    cologne: ["cologne", "fragrance", "perfume"],
    tequila: ["tequila", "mezcal"],
    wine: ["wine", "barware"],
    tea: ["tea", "matcha"],
    chocolate: ["chocolate", "sweet", "candy"]
  };
  function lev1(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      var rowMin = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }

  function index(p) {
    p._brand = toks(p.brand);
    p._title = toks(p.title);
    p._cat = toks([p.sub, p.shopmy_category].join(" "));  // the broad tab name ("Style & Travel") would make every bag match "travel"
    p._ep = toks(p.store || "");  // episode titles are left out: a luggage episode shouldn't make its soap match "luggage"
    p._all = " " + [p._brand, p._title, p._cat, p._ep].map(function (a) { return a.join(" "); }).join(" ") + " ";
  }
  function hasPrefix(arr, t) {
    for (var i = 0; i < arr.length; i++) if (arr[i].indexOf(t) === 0) return true;
    return false;
  }
  function fuzzy(arr, t) {
    if (t.length < 4) return false;
    var max = t.length >= 8 ? 2 : 1;
    for (var i = 0; i < arr.length; i++) if (lev1(t, arr[i], max)) return true;
    return false;
  }
  function scoreTok(p, t) {
    var s = 0;
    if (hasPrefix(p._brand, t)) s = Math.max(s, 6);
    if (hasPrefix(p._title, t)) s = Math.max(s, 5);
    if (hasPrefix(p._cat, t)) s = Math.max(s, 3);
    if (hasPrefix(p._ep, t)) s = Math.max(s, 1);
    if (!s && t.length >= 4 && p._all.indexOf(t) > -1) s = 2;
    if (!s && SYN[t]) {
      for (var i = 0; i < SYN[t].length; i++) {
        var syn = " " + toks(SYN[t][i]).join(" ");
        if (p._all.indexOf(syn) > -1) { s = 3; break; }
      }
    }
    if (!s && allowFuzzy && (fuzzy(p._brand, t) || fuzzy(p._title, t))) s = 2;
    return s;
  }
  var allowFuzzy = false;  // typo matching runs only when the exact search finds nothing ("trudom" -> Trudon, but "candles" never matches "handles")
  function nameHit(p, t) {  // the word is in the product's own name or brand (not just its category)
    if (hasPrefix(p._brand, t) || hasPrefix(p._title, t)) return true;
    var syns = SYN[t] || [];
    for (var i = 0; i < syns.length; i++) {
      var w = toks(syns[i]);
      if (w.length === 1 && (hasPrefix(p._title, w[0]) || hasPrefix(p._brand, w[0]))) return true;
    }
    return false;
  }
  function searchPass(list, q) {
    var all = toks(q).filter(function (t) { return ["the", "and", "a", "for", "of", "with"].indexOf(t) < 0; });
    // one- and two-letter words ("le" in "le labo") match half the catalog by prefix; keep them only if nothing else is typed
    var qt = all.filter(function (t) { return t.length >= 3 || /\d/.test(t); });
    if (!qt.length) qt = all;
    if (!qt.length) return list.slice();
    var andHits = [], orHits = [], best = 0;
    list.forEach(function (p) {
      var total = 0, matched = 0, named = 0;
      qt.forEach(function (t) { var s = scoreTok(p, t); if (s) { matched++; total += s; if (nameHit(p, t)) named++; } });
      if (matched === qt.length) andHits.push([total, p, named === qt.length]);
      else if (matched) { orHits.push([total, p, false, matched]); if (matched > best) best = matched; }
    });
    var hits;
    if (andHits.length) {
      // when enough products have every word in their own name, drop the ones that only matched by category
      var named = andHits.filter(function (h) { return h[2]; });
      hits = named.length >= 3 ? named : andHits;
    } else {
      hits = orHits.filter(function (h) { return h[3] === best; });  // partial matches: only the closest ones
    }
    hits.sort(function (a, b) { return b[0] - a[0]; });
    return hits.map(function (h) { h[1]._score = h[0]; return h[1]; });
  }
  function search(list, q) {
    allowFuzzy = false;
    var r = searchPass(list, q);
    if (!r.length) { allowFuzzy = true; r = searchPass(list, q); allowFuzzy = false; }
    return r;
  }

  /* ---------- render ---------- */
  function money(n) {
    if (n == null) return "";
    var r = Math.round(n * 100) / 100;
    return "$" + r.toLocaleString("en-US", { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function card(p) {
    var amazon = p.link_type === "amazon";
    var priceHtml;
    if (amazon && p.price == null) priceHtml = '<span class="see">See price on Amazon</span>';
    else if (p.price == null) priceHtml = '<span class="see">See price</span>';
    else {
      priceHtml = '<span class="now">' + money(p.price) + "</span>";
      if (p.discount) priceHtml += '<span class="was">' + money(p.list_price) + '</span><span class="off">' + p.discount + "% off</span>";
    }
    var where = amazon ? "Shop at Amazon" : "Shop";
    var rel = 'target="_blank" rel="noopener sponsored"';
    return '<li class="card">' +
      '<a class="img" href="' + esc(p.link) + '" ' + rel + ' tabindex="-1" aria-hidden="true">' +
      '<img loading="lazy" decoding="async" src="' + esc(p.image) + '" alt="' + esc((p.brand || "") + " " + p.title) + '" onerror="this.style.visibility=\'hidden\'"></a>' +
      '<p class="brand">' + esc(p.brand || p.store || "") + "</p>" +
      '<h3 class="name">' + esc(p.title) + "</h3>" +
      (p.take ? '<p class="take">“' + esc(p.take) + "”</p>" : "") +
      '<div class="price">' + priceHtml + "</div>" +
      '<a class="shopit" href="' + esc(p.link) + '" ' + rel + ">" + where + '<span class="sr"> ' + esc(p.brand) + " " + esc(p.title) + "</span></a>" +
      "</li>";
  }

  function current() {
    var list = all;
    if (state.cat) list = list.filter(function (p) { return p.category === state.cat; });
    if (state.cat && state.sub) list = list.filter(function (p) { return p.sub === state.sub; });
    if (state.f === "sale") list = list.filter(function (p) { return p.discount; });
    if (state.f === "under50") list = list.filter(function (p) { return p.price != null && p.price <= 50; });
    var searched = !!state.q.trim();
    list = searched ? search(list, state.q) : list.slice();
    var by = {
      "new": function (a, b) { return (b.added || "").localeCompare(a.added || ""); },
      discount: function (a, b) { return (b.discount || 0) - (a.discount || 0); },
      low: function (a, b) { return (a.price == null ? 1e9 : a.price) - (b.price == null ? 1e9 : b.price); },
      high: function (a, b) { return (b.price == null ? -1 : b.price) - (a.price == null ? -1 : a.price); }
    }[state.sort];
    if (by) list.sort(by);
    else if (!searched) list.sort(function (a, b) { return a._order - b._order; });
    return list;
  }

  function render() {
    var list = current();
    var shown = list.slice(0, state.shown);
    grid.innerHTML = shown.map(card).join("");
    var n = list.length, label;
    var where = state.cat ? state.cat + (state.sub ? " › " + state.sub : "") : "";
    if (state.q.trim()) label = n + (n === 1 ? " result" : " results") + " for “" + state.q.trim() + "”" + (where ? " in " + where : "");
    else label = (where || "Everything") + " · " + n + (n === 1 ? " piece" : " pieces");
    count.textContent = label;
    empty.hidden = n > 0;
    more.hidden = shown.length >= n;
    document.querySelectorAll("#tabs button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.cat === state.cat)); });
    document.querySelectorAll("#filters button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.f === state.f)); });
    sortEl.value = state.sort;
    syncUrl();
  }

  function syncUrl() {
    try {
      var u = new URL(location.href);
      ["q", "cat", "sub", "f", "sort"].forEach(function (k) { u.searchParams.delete(k); });
      if (state.q.trim()) u.searchParams.set("q", state.q.trim());
      if (state.cat && state.cat !== PAGE_CAT) u.searchParams.set("cat", state.cat);
      if (state.cat && state.sub) u.searchParams.set("sub", state.sub);
      if (state.f !== "all") u.searchParams.set("f", state.f);
      if (state.sort !== "featured") u.searchParams.set("sort", state.sort);
      history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
    } catch (e) {}
  }
  function readUrl() {
    try {
      var sp = new URLSearchParams(location.search);
      state.q = sp.get("q") || "";
      var c = sp.get("cat") || PAGE_CAT;
      state.cat = ["Home", "Kitchen", "Tech", "Style & Travel"].indexOf(c) > -1 ? c : "";
      var s = sp.get("sub") || "", tax = taxonomy.filter(function (x) { return x.name === state.cat; })[0];
      state.sub = tax && tax.subs.some(function (x) { return x.name === s; }) ? s : "";
      state.f = ["all", "sale", "under50"].indexOf(sp.get("f")) > -1 ? sp.get("f") : "all";
      state.sort = ["featured", "new", "discount", "low", "high"].indexOf(sp.get("sort")) > -1 ? sp.get("sort") : "featured";
      qEl.value = state.q;
    } catch (e) {}
  }

  /* ---------- events ---------- */
  var t;
  qEl.addEventListener("input", function () {
    clearTimeout(t);
    t = setTimeout(function () { state.q = qEl.value; state.shown = PAGE; render(); }, 120);
  });
  qEl.addEventListener("keydown", function (e) { if (e.key === "Enter") qEl.blur(); });
  /* ---------- category dropdowns ---------- */
  var menu = $("menu"), openCat = "", hoverable = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches, closeT;
  function menuFor(cat) {
    var tax = taxonomy.filter(function (c) { return c.name === cat; })[0];
    if (!tax) return "";
    var total = all.filter(function (p) { return p.category === cat; }).length;
    var html = '<button type="button" role="menuitem" class="all" data-sub=""' + (state.cat === cat && !state.sub ? ' aria-current="true"' : "") +
      ">All " + esc(cat) + '<span class="n">' + total + "</span></button>";
    tax.subs.forEach(function (s) {
      html += '<button type="button" role="menuitem" data-sub="' + esc(s.name) + '"' + (state.cat === cat && state.sub === s.name ? ' aria-current="true"' : "") +
        ">" + esc(s.name) + '<span class="n">' + s.count + "</span></button>";
    });
    return html;
  }
  function showMenu(cat, btn) {
    clearTimeout(closeT);
    openCat = cat;
    menu.innerHTML = menuFor(cat);
    menu.dataset.cat = cat;
    if (window.innerWidth >= 720) {
      var wrap = $("tabs-wrap").getBoundingClientRect(), r = btn.getBoundingClientRect();
      menu.style.left = Math.max(0, Math.min(r.left - wrap.left - 18, wrap.width - 260)) + "px";
    } else menu.style.left = "";
    menu.hidden = false;
    document.querySelectorAll("#tabs button").forEach(function (b) { b.setAttribute("aria-expanded", String(b === btn)); });
  }
  function hideMenu() {
    openCat = ""; menu.hidden = true;
    document.querySelectorAll("#tabs button").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
  }
  $("tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var cat = b.dataset.cat;
    if (hoverable) {
      // mouse: tab goes straight to the whole category; the menu opens on hover
      state.cat = cat; state.sub = ""; state.shown = PAGE; hideMenu(); render(); return;
    }
    // touch: first tap opens the menu, tapping the open tab closes it
    if (openCat === cat) { hideMenu(); return; }
    showMenu(cat, b);
  });
  if (hoverable) {
    $("tabs").addEventListener("mouseover", function (e) {
      var b = e.target.closest("button"); if (b && openCat !== b.dataset.cat) showMenu(b.dataset.cat, b);
    });
    $("tabs-wrap").addEventListener("mouseleave", function () { closeT = setTimeout(hideMenu, 180); });
    $("tabs-wrap").addEventListener("mouseenter", function () { clearTimeout(closeT); });
  }
  menu.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    state.cat = menu.dataset.cat; state.sub = b.dataset.sub; state.shown = PAGE;
    hideMenu(); render();
    var top = $("count").getBoundingClientRect().top + window.scrollY - 12;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: "smooth" });
  });
  document.addEventListener("click", function (e) { if (!menu.hidden && !e.target.closest("#tabs-wrap")) hideMenu(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) hideMenu(); });
  $("filters").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    state.f = b.dataset.f; state.shown = PAGE; render();
  });
  sortEl.addEventListener("change", function () { state.sort = sortEl.value; state.shown = PAGE; render(); });
  if (!PAGE_CAT) $("home-link").addEventListener("click", function (e) {  // on category pages the wordmark is a plain link home
    e.preventDefault(); state = { q: "", cat: "", sub: "", f: "all", sort: "featured", shown: PAGE }; qEl.value = ""; hideMenu(); render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  more.addEventListener("click", function () { state.shown += PAGE; render(); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) {
      if (es[0].isIntersecting && !more.hidden) { state.shown += PAGE; render(); }
    }, { rootMargin: "600px" }).observe(more);
  }

  /* ---------- email pop-up ---------- */
  var KEY = "ll-email";
  function store(v) { try { if (v == null) return localStorage.getItem(KEY); localStorage.setItem(KEY, v); } catch (e) { return null; } }
  var modal = $("email"), form = $("email-form"), thanks = $("email-thanks"), lastFocus = null;
  function openEmail() {
    if (!modal.hidden) return;
    lastFocus = document.activeElement;
    modal.hidden = false;
    setTimeout(function () { try { $("email-input").focus({ preventScroll: true }); } catch (e) {} }, 50);
  }
  function closeEmail(snooze) {
    modal.hidden = true;
    if (snooze && store() !== "subscribed") store("snoozed:" + Date.now());
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function shouldAuto() {
    var v = store();
    if (!v) return true;
    if (v === "subscribed") return false;
    var at = +String(v).split(":")[1] || 0;
    return Date.now() - at > 14 * 864e5;
  }
  $("email-close").addEventListener("click", function () { closeEmail(true); });
  $("email-no").addEventListener("click", function () { closeEmail(true); });
  $("open-email").addEventListener("click", openEmail);
  modal.addEventListener("click", function (e) { if (e.target === modal) closeEmail(true); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !modal.hidden) closeEmail(true); });
  form.addEventListener("submit", function (e) {
    var input = $("email-input");
    if (!input.checkValidity()) { e.preventDefault(); input.reportValidity(); return; }
    $("f-first-url").value = location.href;
    $("f-current-url").value = location.href;
    $("f-referrer").value = document.referrer || "";
    form.hidden = true; thanks.hidden = false; $("email-no").textContent = "Close";
    store("subscribed");
  });
  if (shouldAuto()) {
    var fired = false;
    var fire = function () { if (fired) return; fired = true; window.removeEventListener("scroll", onScroll); openEmail(); };
    var onScroll = function () { if (window.scrollY > window.innerHeight * 1.2) fire(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    setTimeout(fire, 15000);
  }

  /* ---------- boot ---------- */
  Promise.all([
    fetch("products.json", { cache: "no-cache" }).then(function (r) { return r.json(); }),
    fetch("taxonomy.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).catch(function () { return []; })
  ]).then(function (res) {
    var data = res[0]; taxonomy = res[1];
    all = data;
    all.forEach(function (p, i) { p._order = i; index(p); });
    readUrl();
    render();
  }).catch(function () {
    count.textContent = "The catalog didn't load. Refresh the page to try again.";
  });
})();
