/* Mushaf reader.
   Shows the page images of the Madinah Mushaf (Hafs, 1441 AH edition) published by the
   King Fahd Complex, one page at a time, turning right to left like the printed Mushaf.
   The page images are described by mushaf/pages.js (window.MUSHAF_PAGES): the pages as
   drawn from the Complex's file are in mushaf/p/001 … 604, and the pages shown are the
   same ones with the paper and decoration colours changed, in the folder that file
   names (mushaf/g). When that file is missing the reader stays closed and the page
   shows the Complex's official app instead. */
(function () {
  "use strict";

  // Start page of each surah in the 604-page Madinah Mushaf (Hafs).
  var SURAHS = [
    ["الفاتحة", 1], ["البقرة", 2], ["آل عمران", 50], ["النساء", 77], ["المائدة", 106], ["الأنعام", 128],
    ["الأعراف", 151], ["الأنفال", 177], ["التوبة", 187], ["يونس", 208], ["هود", 221], ["يوسف", 235],
    ["الرعد", 249], ["إبراهيم", 255], ["الحجر", 262], ["النحل", 267], ["الإسراء", 282], ["الكهف", 293],
    ["مريم", 305], ["طه", 312], ["الأنبياء", 322], ["الحج", 332], ["المؤمنون", 342], ["النور", 350],
    ["الفرقان", 359], ["الشعراء", 367], ["النمل", 377], ["القصص", 385], ["العنكبوت", 396], ["الروم", 404],
    ["لقمان", 411], ["السجدة", 415], ["الأحزاب", 418], ["سبأ", 428], ["فاطر", 434], ["يس", 440],
    ["الصافات", 446], ["ص", 453], ["الزمر", 458], ["غافر", 467], ["فصلت", 477], ["الشورى", 483],
    ["الزخرف", 489], ["الدخان", 496], ["الجاثية", 499], ["الأحقاف", 502], ["محمد", 507], ["الفتح", 511],
    ["الحجرات", 515], ["ق", 518], ["الذاريات", 520], ["الطور", 523], ["النجم", 526], ["القمر", 528],
    ["الرحمن", 531], ["الواقعة", 534], ["الحديد", 537], ["المجادلة", 542], ["الحشر", 545], ["الممتحنة", 549],
    ["الصف", 551], ["الجمعة", 553], ["المنافقون", 554], ["التغابن", 556], ["الطلاق", 558], ["التحريم", 560],
    ["الملك", 562], ["القلم", 564], ["الحاقة", 566], ["المعارج", 568], ["نوح", 570], ["الجن", 572],
    ["المزمل", 574], ["المدثر", 575], ["القيامة", 577], ["الإنسان", 578], ["المرسلات", 580], ["النبأ", 582],
    ["النازعات", 583], ["عبس", 585], ["التكوير", 586], ["الانفطار", 587], ["المطففين", 587], ["الانشقاق", 589],
    ["البروج", 590], ["الطارق", 591], ["الأعلى", 591], ["الغاشية", 592], ["الفجر", 593], ["البلد", 594],
    ["الشمس", 595], ["الليل", 595], ["الضحى", 596], ["الشرح", 596], ["التين", 597], ["العلق", 597],
    ["القدر", 598], ["البينة", 598], ["الزلزلة", 599], ["العاديات", 599], ["القارعة", 600], ["التكاثر", 600],
    ["العصر", 601], ["الهمزة", 601], ["الفيل", 601], ["قريش", 602], ["الماعون", 602], ["الكوثر", 602],
    ["الكافرون", 603], ["النصر", 603], ["المسد", 603], ["الإخلاص", 604], ["الفلق", 604], ["الناس", 604]
  ];
  // Start page of each of the thirty parts (juz).
  var JUZ = [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282,
             302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582];

  var PAGE_KEY = "mawaqit-mushaf-page";
  var PAGE_CACHE = "mawaqit-mushaf-v2";

  // The index above is for the 604-page Mushaf only, so nothing else is accepted.
  var info = window.MUSHAF_PAGES;
  var TOTAL = info && info.count === 604 && /^[a-z0-9]{2,5}$/.test(info.ext || "") ? 604 : 0;
  var DIR = info && /^[a-z0-9]{1,8}$/.test(info.dir || "") ? info.dir : "p";

  var DIGITS = "٠١٢٣٤٥٦٧٨٩";
  function ar(n) {
    return String(n).replace(/[0-9]/g, function (d) { return DIGITS.charAt(Number(d)); });
  }
  function fromAnyDigits(text) {
    var latin = String(text).replace(/[٠-٩]/g, function (d) { return String(DIGITS.indexOf(d)); });
    return parseInt(latin, 10);
  }
  function pad3(n) { return ("00" + n).slice(-3); }
  function pageUrl(n) { return "mushaf/" + DIR + "/" + pad3(n) + "." + info.ext; }
  function clampPage(n) { return Math.max(1, Math.min(TOTAL, n)); }
  function juzOf(page) {
    var j = 1;
    for (var i = 0; i < JUZ.length; i++) { if (JUZ[i] <= page) { j = i + 1; } }
    return j;
  }
  function byId(id) { return document.getElementById(id); }

  var view = byId("view-mushaf");
  var reader = byId("mushaf-reader");
  var fallback = byId("mushaf-fallback");
  var scroller = byId("mushaf-scroller");
  var where = byId("mushaf-where");
  var prevBtn = byId("mushaf-prev");
  var nextBtn = byId("mushaf-next");
  var indexOpen = byId("mushaf-index-open");
  var indexDialog = byId("mushaf-index");

  var slides = [];      // slides[0] is page 1
  var notes = [];       // the short line shown until a page's image arrives
  var images = [];
  var withImage = {};   // pages whose image is loading or loaded
  var current = 0;      // 0 until the reader has been opened
  var isOpen = false;
  var holdUntil = 0;    // scroll events before this time come from our own jump

  function remembered() {
    try { return parseInt(localStorage.getItem(PAGE_KEY), 10) || 0; } catch (e) { return 0; }
  }
  function remember(n) {
    try { localStorage.setItem(PAGE_KEY, String(n)); } catch (e) { /* storage may be unavailable */ }
  }

  // ---- Page images: only the pages around the open one are kept loaded ----
  function plainNote(n) { return "صفحة " + ar(n); }

  function load(n) {
    if (n < 1 || n > TOTAL || withImage[n]) { return; }
    withImage[n] = true;
    var slide = slides[n - 1];
    var note = notes[n - 1];
    var img = images[n - 1];
    slide.classList.remove("failed");
    note.textContent = plainNote(n);
    img.onload = function () { slide.classList.add("loaded"); };
    img.onerror = function () {
      delete withImage[n];
      slide.classList.remove("loaded");
      slide.classList.add("failed");
      note.textContent = "تعذّر تحميل الصفحة " + ar(n) + ". تأكد من الاتصال ثم المس هنا لإعادة المحاولة.";
    };
    img.src = pageUrl(n);
  }
  function unload(n) {
    var slide = slides[n - 1];
    var img = images[n - 1];
    img.onload = null;
    img.onerror = null;
    img.removeAttribute("src");
    slide.classList.remove("loaded");
    delete withImage[n];
  }
  function loadAround(n) {
    for (var k = n - 1; k <= n + 2; k++) { load(k); }
    Object.keys(withImage).forEach(function (key) {
      var p = Number(key);
      if (Math.abs(p - n) > 4) { unload(p); }
    });
  }

  function buildSlides() {
    if (slides.length) { return; }
    var all = document.createDocumentFragment();
    for (var n = 1; n <= TOTAL; n++) {
      var slide = document.createElement("div");
      slide.className = "mushaf-slide";
      slide.dataset.page = String(n);
      var note = document.createElement("span");
      note.className = "slide-note";
      note.textContent = plainNote(n);
      var img = document.createElement("img");
      img.alt = "الصفحة " + ar(n) + " من المصحف الشريف";
      img.decoding = "async";
      img.draggable = false;
      // The leaf has the shape of the printed page; its frame is drawn by the style sheet.
      var leaf = document.createElement("div");
      leaf.className = "leaf";
      leaf.appendChild(note);
      leaf.appendChild(img);
      slide.appendChild(leaf);
      all.appendChild(slide);
      slides.push(slide);
      notes.push(note);
      images.push(img);
    }
    scroller.appendChild(all);
    if (info.width > 0 && info.height > 0) {
      scroller.style.setProperty("--page-ratio", info.width + " / " + info.height);
    }
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("click", function (event) {
      var slide = event.target.closest ? event.target.closest(".mushaf-slide.failed") : null;
      if (slide) { load(Number(slide.dataset.page)); }
    });
  }

  // ---- Room for the page ----
  // The page gets the room first: it is made as large as the screen allows inside its
  // frame. Only the height left over goes to the two cartouches, which shrink on a
  // shorter screen and are left out when there is no room for them.
  var FRAME = 6;        // the width of the frame around the leaf, as in the style sheet
  var lowAndWide = window.matchMedia ? window.matchMedia("(orientation: landscape) and (max-height: 560px)") : null;
  function fit() {
    var w = scroller.clientWidth;
    var h = scroller.clientHeight;
    if (!w || !h) { return; }
    var ratio = info.width > 0 && info.height > 0 ? info.width / info.height : 1200 / 1730;
    var sideways = !!(lowAndWide && lowAndWide.matches);
    var leafW = Math.floor(sideways ? w - 4 * FRAME : Math.min(w - 4 * FRAME, (h - 2 * FRAME - 8) * ratio));
    var cart = 0;
    var gap = 6;
    if (!sideways) {
      var left = h - leafW / ratio - 2 * FRAME - 8;       // height not used by the framed page
      cart = Math.min(46, Math.floor((left - 2 * gap) / 2));
      if (cart < 18) { cart = 0; }
    }
    scroller.style.setProperty("--leaf-w", Math.max(120, leafW) + "px");
    scroller.style.setProperty("--cart-h", cart + "px");
    scroller.style.setProperty("--cart-gap", (cart ? gap : 0) + "px");
    scroller.classList.toggle("no-cart", !cart);
  }

  // The browser's own bar takes the reader's green while the Mushaf is open.
  var barColour = null;
  function tintBrowser(on) {
    if (on && !barColour) {
      barColour = document.createElement("meta");
      barColour.name = "theme-color";
      barColour.content = "#0C4A35";
      document.head.appendChild(barColour);
    } else if (!on && barColour) {
      barColour.parentNode.removeChild(barColour);
      barColour = null;
    }
  }

  // ---- Which page is open ----
  function show(n) {
    current = n;
    loadAround(n);
    where.textContent = "صفحة " + ar(n) + " · الجزء " + ar(juzOf(n));
    prevBtn.disabled = n <= 1;
    nextBtn.disabled = n >= TOTAL;
    remember(n);
    if (isOpen) {
      try { history.replaceState(null, "", "#mushaf/" + n); } catch (e) { /* address stays as it is */ }
    }
  }
  function goTo(n, smooth) {
    n = clampPage(n);
    if (smooth && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      smooth = false;
    }
    if (!smooth) {
      show(n);
      settled = n;
      scroller.scrollTop = 0;
      holdUntil = Date.now() + 250;
    } else {
      load(n);
    }
    slides[n - 1].scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest", inline: "center" });
  }
  // When a page is taller than the screen (phone held sideways) it is read by moving
  // down it, so a newly turned page must start at its top. This is done once the
  // turning movement has ended, so that the movement itself is not cut short.
  var settled = 0;
  var settleTimer = 0;
  function settle() {
    if (current === settled) { return; }
    settled = current;
    if (scroller.scrollTop > 0) { scroller.scrollTop = 0; }
  }
  var waiting = false;
  function onScroll() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 160);
    if (waiting) { return; }
    waiting = true;
    requestAnimationFrame(function () {
      waiting = false;
      var width = scroller.clientWidth;
      if (!width || Date.now() < holdUntil) { return; }
      // In a right-to-left scroller the offset grows negative; older engines count it positive.
      var n = clampPage(Math.round(Math.abs(scroller.scrollLeft) / width) + 1);
      if (n !== current) { show(n); }
    });
  }

  // ---- Index of surahs and parts ----
  var indexBuilt = false;
  function indexRow(number, name, page) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button";
    b.className = "index-row";
    var num = document.createElement("span");
    num.className = "idx-num";
    num.textContent = ar(number);
    var label = document.createElement("span");
    label.className = "idx-name";
    label.textContent = name;
    var pg = document.createElement("span");
    pg.className = "idx-page";
    pg.textContent = "صفحة " + ar(page);
    b.appendChild(num);
    b.appendChild(label);
    b.appendChild(pg);
    b.addEventListener("click", function () {
      closeIndex();
      goTo(page, false);
    });
    li.appendChild(b);
    return li;
  }
  function buildIndex() {
    if (indexBuilt) { return; }
    indexBuilt = true;
    var surahList = byId("index-surahs");
    SURAHS.forEach(function (s, i) { surahList.appendChild(indexRow(i + 1, s[0], s[1])); });
    var juzList = byId("index-juz");
    JUZ.forEach(function (page, i) { juzList.appendChild(indexRow(i + 1, "الجزء " + ar(i + 1), page)); });
  }
  function chooseIndexTab(which) {
    byId("idx-tab-surah").setAttribute("aria-selected", which === "surah" ? "true" : "false");
    byId("idx-tab-juz").setAttribute("aria-selected", which === "juz" ? "true" : "false");
    byId("index-surahs").hidden = which !== "surah";
    byId("index-juz").hidden = which !== "juz";
  }
  function openIndex() {
    buildIndex();
    byId("goto-page").value = "";
    byId("goto-error").hidden = true;
    if (indexDialog.showModal) { indexDialog.showModal(); } else { indexDialog.setAttribute("open", ""); }
    refreshOffline();
  }
  function closeIndex() {
    if (indexDialog.close) { indexDialog.close(); } else { indexDialog.removeAttribute("open"); }
  }

  // ---- Keeping the whole Mushaf on the phone ----
  var offlineBox = byId("mushaf-offline");
  var offlineStatus = byId("offline-status");
  var offlineBtn = byId("offline-save");
  var offlineBar = byId("offline-progress");
  var canKeep = TOTAL > 0 && window.isSecureContext && "serviceWorker" in navigator && "caches" in window;
  var saving = false;
  var stopSaving = false;

  function megabytes() {
    return info && info.bytes ? Math.max(1, Math.round(info.bytes / 1048576)) : 0;
  }
  function offlineText(saved) {
    if (saved >= TOTAL) { return "المصحف كاملاً محفوظ في جوالك، ويفتح بعد الآن بلا إنترنت."; }
    var size = megabytes() ? " (نحو " + ar(megabytes()) + " ميغابايت، ويُفضَّل عبر الواي فاي)" : "";
    if (saved > 0) { return "المحفوظ في جوالك " + ar(saved) + " من " + ar(TOTAL) + " صفحة" + size + "."; }
    return "احفظ المصحف كاملاً في جوالك لتقرأه بعد ذلك بلا إنترنت" + size + ".";
  }
  function savedCount() {
    return caches.open(PAGE_CACHE).then(function (cache) { return cache.keys(); }).then(function (keys) {
      var ours = new RegExp("/mushaf/" + DIR + "/\\d{3}\\.[a-z0-9]+$");
      return keys.filter(function (request) { return ours.test(request.url); }).length;
    });
  }
  function paintOffline(saved) {
    offlineBar.max = TOTAL;
    offlineBar.value = saved;
    offlineBar.hidden = !(saving || (saved > 0 && saved < TOTAL));
    offlineStatus.textContent = offlineText(saved);
    offlineBtn.hidden = saved >= TOTAL && !saving;
    offlineBtn.textContent = saving ? "إيقاف الحفظ" : (saved > 0 ? "إكمال الحفظ" : "حفظ المصحف كاملاً في الجوال");
  }
  function refreshOffline() {
    if (!canKeep || saving) { return; }
    savedCount().then(paintOffline, function () { offlineBox.hidden = true; });
  }
  async function saveAll() {
    if (saving) { stopSaving = true; return; }
    saving = true;
    stopSaving = false;
    var problem = "";
    try {
      if (navigator.storage && navigator.storage.persist) {
        try { await navigator.storage.persist(); } catch (e) { /* the browser decides */ }
      }
      var cache = await caches.open(PAGE_CACHE);
      var saved = await savedCount();
      var next = 1;
      paintOffline(saved);
      var worker = async function () {
        while (!stopSaving && next <= TOTAL) {
          var n = next++;
          var url = new URL(pageUrl(n), location.href).href;
          try {
            if (!(await cache.match(url))) {
              var response = await fetch(url);
              if (!response.ok) { throw new Error("status " + response.status); }
              await cache.put(url, response);
              saved++;
            }
          } catch (e) {
            stopSaving = true;
            problem = e && e.name === "QuotaExceededError"
              ? "لا توجد مساحة كافية في الجوال لحفظ المصحف كاملاً."
              : "توقف الحفظ: تأكد من الاتصال ثم اضغط «إكمال الحفظ».";
          }
          paintOffline(saved);
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    } catch (e) {
      problem = "تعذّر الحفظ في هذا المتصفح.";
    }
    saving = false;
    var total = await savedCount().catch(function () { return 0; });
    paintOffline(total);
    if (problem && total < TOTAL) { offlineStatus.textContent = problem + " " + offlineText(total); }
  }
  function setupOffline() {
    if (!canKeep) { return; }
    navigator.serviceWorker.register("sw.js").then(function () {
      offlineBox.hidden = false;
      offlineBtn.addEventListener("click", saveAll);
      refreshOffline();
    }, function () { /* no offline keeping here; reading online still works */ });
  }

  // ---- Wiring ----
  function wire() {
    prevBtn.addEventListener("click", function () { goTo(current - 1, true); });
    nextBtn.addEventListener("click", function () { goTo(current + 1, true); });
    where.addEventListener("click", openIndex);
    indexOpen.addEventListener("click", openIndex);
    byId("mushaf-index-close").addEventListener("click", closeIndex);
    indexDialog.addEventListener("click", function (event) {
      if (event.target === indexDialog) { closeIndex(); }   // a touch outside the sheet
    });
    byId("idx-tab-surah").addEventListener("click", function () { chooseIndexTab("surah"); });
    byId("idx-tab-juz").addEventListener("click", function () { chooseIndexTab("juz"); });
    byId("mushaf-goto").addEventListener("submit", function (event) {
      event.preventDefault();
      var n = fromAnyDigits(byId("goto-page").value);
      if (!(n >= 1 && n <= TOTAL)) {
        byId("goto-error").hidden = false;
        return;
      }
      closeIndex();
      goTo(n, false);
    });
    document.addEventListener("keydown", function (event) {
      if (!isOpen || indexDialog.open) { return; }
      if (event.key === "ArrowLeft" || event.key === "PageDown") { goTo(current + 1, true); event.preventDefault(); }
      if (event.key === "ArrowRight" || event.key === "PageUp") { goTo(current - 1, true); event.preventDefault(); }
    });
    window.addEventListener("resize", function () {
      if (!isOpen || !current) { return; }
      var keep = current;
      holdUntil = Date.now() + 400;
      requestAnimationFrame(function () { fit(); goTo(keep, false); });
    });
  }

  window.MushafReader = {
    available: TOTAL > 0,
    /* Opens the reader at the given page, or at the page read last time. */
    open: function (page) {
      if (!TOTAL) {
        reader.hidden = true;
        indexOpen.hidden = true;
        fallback.hidden = false;
        return;
      }
      isOpen = true;
      document.body.classList.add("reading");
      fallback.hidden = true;
      reader.hidden = false;
      indexOpen.hidden = false;
      tintBrowser(true);
      buildSlides();
      fit();
      goTo(page >= 1 && page <= TOTAL ? page : (remembered() || 1), false);
    },
    close: function () {
      isOpen = false;
      document.body.classList.remove("reading");
      tintBrowser(false);
      if (indexDialog.open) { closeIndex(); }
    }
  };

  if (TOTAL) {
    wire();
    setupOffline();
  }
})();
