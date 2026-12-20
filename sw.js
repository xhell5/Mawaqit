/* Keeps this page and the Mushaf pages on the phone, so that the Mushaf opens
   without internet after it has been saved. Only this site's own files are kept;
   everything else (fonts, links to other sites) goes to the network as usual. */
"use strict";

var SHELL_CACHE = "mawaqit-shell-v2";
var PAGE_CACHE = "mawaqit-mushaf-v2";
var SHELL_FILES = ["./", "index.html", "mushaf.js", "adhkar.js", "mushaf/pages.js"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      // One missing file must not stop the others from being kept.
      return Promise.all(SHELL_FILES.map(function (file) {
        return cache.add(file).catch(function () { /* fetched again on the next visit */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      // Other sites under the same address keep their own stores: only ours are cleaned.
      return Promise.all(names.filter(function (name) {
        return name.indexOf("mawaqit-") === 0 && name !== SHELL_CACHE && name !== PAGE_CACHE;
      }).map(function (name) { return caches.delete(name); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") { return; }
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) { return; }

  if (/\/mushaf\/[a-z0-9]{1,8}\/\d{3}\.[a-z0-9]+$/.test(url.pathname)) {
    // A Mushaf page never changes: the phone's copy first, the network only once.
    event.respondWith(
      caches.open(PAGE_CACHE).then(function (cache) {
        return cache.match(request.url).then(function (kept) {
          if (kept) { return kept; }
          return fetch(request).then(function (response) {
            if (response.ok) { cache.put(request.url, response.clone()); }
            return response;
          });
        });
      })
    );
    return;
  }

  // The page itself: the network first so that corrections show, the phone's copy offline.
  event.respondWith(
    fetch(request).then(function (response) {
      if (response.ok) {
        var copy = response.clone();
        caches.open(SHELL_CACHE).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    }).catch(function () {
      return caches.match(request, { ignoreSearch: true }).then(function (kept) {
        if (kept) { return kept; }
        if (request.mode === "navigate") { return caches.match("index.html"); }
        return Response.error();
      });
    })
  );
});
