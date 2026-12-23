/* Theo's Car Match service worker — cache-first so the game opens offline
   even when the home computer is unreachable (mobile data). Never caches /api. */
var CACHE = "theo-car-match-v65";
// v64: the page and manifest are network-first. A slow phone still gets the cached page quickly,
// and the network copy is stored for the next launch. sw.js and version.json are not cached here.
// v65: phone layout polish. Cache name bumps so home-screen copies pick up the new shell.
var CORE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/favicon-16.png",
  "./images/car-front.webp",
  "./vendor/qrcode.js"
];
var OPTIONAL = [
  "./version.json",
  "./sounds/rosie.mp3",
  "./sounds/tugger.mp3",
  "./sounds/skye.mp3",
  "./sounds/pip.mp3",
  "./sounds/sunny.mp3",
  "./sounds/hank.mp3",
  "./sounds/officer.mp3",
  "./sounds/lets-match.mp3",
  "./sounds/revs/01-idle-blip.mp3",
  "./sounds/revs/02-idle-blip-high.mp3",
  "./sounds/revs/03-double-blip.mp3",
  "./sounds/revs/04-triple-blip.mp3",
  "./sounds/revs/05-long-rev-up.mp3",
  "./sounds/revs/06-rev-up-hold.mp3",
  "./sounds/revs/07-burble-crackle.mp3",
  "./sounds/revs/08-aggressive-short.mp3",
  "./sounds/revs/09-slow-rumble-blip.mp3",
  "./sounds/revs/10-long-crackle-down.mp3",
  "./sounds/revs/11-two-step.mp3",
  "./sounds/revs/12-gentle-blip.mp3",
  "./sounds/hooray/01-girl-woohoo.mp3",
  "./sounds/hooray/02-yay.mp3",
  "./sounds/hooray/03-joyful-yay.mp3",
  "./sounds/hooray/04-celebration-yay.mp3",
  "./sounds/hooray/05-hooray.mp3",
  "./sounds/fart/01-short.mp3",
  "./sounds/fart/02-fluffy.mp3",
  "./sounds/fart/03-squeaky.mp3"
];
// v36: Build a car voice clips (natural voice, see sounds/build/NOTES.md), cached for offline play.
var BUILD_VOICE = ["n-7", "n-8", "all-wheels", "other-side", "x-exhaust", "sh-intro", "sh-try", "sh-done", "sh-more", "sh-find", "dg-parts", "dg-extras", "dg-extra", "p-body", "p-roof", "p-top", "v-rubbish", "x-bin", "x-amber", "x-recycle", "x-arm", "x-bags", "built-red-rubbish", "built-blue-rubbish", "built-yellow-rubbish", "built-green-rubbish", "built-orange-rubbish", "built-purple-rubbish", "what-build", "road", "construction", "pick-colour", "add-wheels", "add-tracks", "add-roller",
  "pick-extras", "pick-extra", "ready-go", "vroom", "beep-beep", "great-building", "n-1", "n-2", "n-3",
  "n-4", "n-5", "n-6", "c-red", "c-blue", "c-yellow", "c-green", "c-orange", "c-purple", "v-car", "v-ute",
  "v-truck", "v-bus", "v-fire", "v-excavator", "v-dump", "v-roller", "v-backhoe", "v-forklift", "v-loader",
  "x-spoiler", "x-lights", "x-worklights", "x-siren", "x-beacon", "x-ladder", "x-roofbox", "x-surfboard",
  "x-stripes", "x-stripes-plain", "x-flames", "x-stars", "x-plate", "x-sign", "x-dog", "x-flag",
  "x-bikerack", "x-towbar", "x-bullbar", "x-spotlights", "x-snorkel", "x-mudflaps", "x-hosereel", "x-cannon",
  "x-cones", "x-dirt", "x-bigbucket", "x-claw", "x-breaker", "x-pallet", "built-red-car", "built-red-ute", "built-red-truck",
  "built-red-bus", "built-red-fire", "built-red-excavator", "built-red-dump", "built-red-roller",
  "built-red-backhoe", "built-red-forklift", "built-red-loader", "built-blue-car", "built-blue-ute", "built-blue-truck",
  "built-blue-bus", "built-blue-fire", "built-blue-excavator",
  "built-blue-dump", "built-blue-roller", "built-blue-backhoe", "built-blue-forklift",
  "built-blue-loader", "built-yellow-car", "built-yellow-ute",
  "built-yellow-truck", "built-yellow-bus", "built-yellow-fire", "built-yellow-excavator",
  "built-yellow-dump", "built-yellow-roller", "built-yellow-backhoe", "built-yellow-forklift",
  "built-yellow-loader", "built-green-car", "built-green-ute",
  "built-green-truck", "built-green-bus", "built-green-fire",
  "built-green-excavator", "built-green-dump", "built-green-roller", "built-green-backhoe",
  "built-green-forklift", "built-green-loader", "built-orange-car", "built-orange-ute", "built-orange-truck", "built-orange-bus", "built-orange-fire", "built-orange-excavator", "built-orange-dump", "built-orange-roller",
  "built-orange-backhoe", "built-orange-forklift", "built-orange-loader", "built-purple-car",
  "built-purple-ute", "built-purple-truck", "built-purple-bus",
  "built-purple-fire", "built-purple-excavator", "built-purple-dump", "built-purple-roller",
  "built-purple-backhoe", "built-purple-forklift", "built-purple-loader", 
];
// v47: Shapes game voice (Alba) + Classic clips
BUILD_VOICE = BUILD_VOICE.concat(["shp-square", "shp-q-square", "shp-triangle", "shp-q-triangle", "shp-rectangle", "shp-q-rectangle", "shp-circle", "shp-q-circle", "shp-oval", "shp-q-oval", "shp-star", "shp-q-star", "shp-heart", "shp-q-heart", "shp-diamond", "shp-q-diamond", "shp-semicircle", "shp-q-semicircle", "shp-crescent", "shp-q-crescent", "shp-arrow", "shp-q-arrow", "shp-cross", "shp-q-cross", "shp-pentagon", "shp-q-pentagon", "shp-hexagon", "shp-q-hexagon", "shp-octagon", "shp-q-octagon", "shp-intro", "shp-more", "shp-find"]);
OPTIONAL = OPTIONAL.concat(["shp-square", "shp-q-square", "shp-triangle", "shp-q-triangle", "shp-rectangle", "shp-q-rectangle", "shp-circle", "shp-q-circle", "shp-oval", "shp-q-oval", "shp-star", "shp-q-star", "shp-heart", "shp-q-heart", "shp-diamond", "shp-q-diamond", "shp-semicircle", "shp-q-semicircle", "shp-crescent", "shp-q-crescent", "shp-arrow", "shp-q-arrow", "shp-cross", "shp-q-cross", "shp-pentagon", "shp-q-pentagon", "shp-hexagon", "shp-q-hexagon", "shp-octagon", "shp-q-octagon", "shp-intro", "shp-more", "shp-find", "shp-try", "shp-done"].map(function (k) { return "./sounds/classic/" + k + ".mp3"; }));
// v48: Numbers game voice (Alba) + Classic clips: number words only
BUILD_VOICE = BUILD_VOICE.concat(["num-0","num-1","num-2","num-3","num-4","num-5","num-6","num-7","num-8","num-9","num-10","num-11","num-12","num-13","num-14","num-15","num-16","num-17","num-18","num-19","num-20"]);
OPTIONAL = OPTIONAL.concat(["num-0","num-1","num-2","num-3","num-4","num-5","num-6","num-7","num-8","num-9","num-10","num-11","num-12","num-13","num-14","num-15","num-16","num-17","num-18","num-19","num-20"].map(function (k) { return "./sounds/classic/" + k + ".mp3"; }));
// v50: Numbers game kids yays and big farts (CC0, see sounds/numbers/CREDITS.md)
OPTIONAL = OPTIONAL.concat(["fart-1", "fart-3", "fart-4", "fart-5", "fart-6", "yay-1", "yay-2", "yay-3", "yay-4", "yay-5", "yay-6", "yay-7"].map(function (k) { return "./sounds/numbers/" + k + ".mp3"; }));
// v62: Letters clips (Alba + Cori L/I/J/K) in sounds/letters/, the default Letters voice
OPTIONAL = OPTIONAL.concat("abcdefghijklmnopqrstuvwxyz".split("").map(function (c) { return "./sounds/letters/let-" + c + ".mp3"; }));
// v53: Letters game clips (Alba in build/, Classic in classic/) and bundled Classic name clips
BUILD_VOICE = BUILD_VOICE.concat(["let-a","let-b","let-c","let-d","let-e","let-f","let-g","let-h","let-i","let-j","let-k","let-l","let-m","let-n","let-o","let-p","let-q","let-r","let-s","let-t","let-u","let-v","let-w","let-x","let-y","let-z"]);
OPTIONAL = OPTIONAL.concat(["let-a","let-b","let-c","let-d","let-e","let-f","let-g","let-h","let-i","let-j","let-k","let-l","let-m","let-n","let-o","let-p","let-q","let-r","let-s","let-t","let-u","let-v","let-w","let-x","let-y","let-z"].map(function (k) { return "./sounds/classic/" + k + ".mp3"; }));
OPTIONAL = OPTIONAL.concat(["cruise","do","doc","fillmore","flo","francesco","guido","gwee-doh","inside","laney","lightning-mcqueen","lightning","luigi","mack","mater","mcqueen","nick","ramone","ryan","sal","sally","sarge","sheriff","shields"].map(function (k) { return "./sounds/classic/" + k + ".mp3"; }));
OPTIONAL = OPTIONAL.concat(BUILD_VOICE.map(function (k) { return "./sounds/build/" + k + ".mp3"; }));
// v37: the rest of the game speaks with the same natural voice clips (see sounds/voice/NOTES.md), cached for offline play.
var GAME_VOICE = ["berry", "cars-or-photos", "cruise", "dart", "do", "doc", "dot",
  "fillmore", "flo", "francesco", "guido", "gwee-doh", "hank", "hello", "inside", "laney", "lets-match-the-cars",
  "lets-match-the-family", "lightning", "lightning-mcqueen", "luigi", "mack", "mater",
  "mcqueen", "moss", "nick", "officer", "officer-dot", "pip", "racer", "ramone", "rosie",
  "rosie-racer", "ryan", "sal", "sally", "sarge", "sheriff", "shields", "skye", "sunny", "tugger",
  "wheres", 
];
// v46: Name game "Find X, then Y", "Who's missing?", "Look carefully!" (Alba). v59: "Pick both" replaces "Super fast!".
GAME_VOICE = GAME_VOICE.concat(["find", "then", "whos-missing", "look-carefully", "pick-both"]);
OPTIONAL = OPTIONAL.concat(GAME_VOICE.map(function (k) { return "./sounds/voice/" + k + ".mp3"; }));
// v59: Classic has no pick-both file (Sound of Text isn't reproducible offline); the device voice says it.
OPTIONAL = OPTIONAL.concat(["berry", "moss", "dart", "rosie", "racer", "officer", "dot", "find", "then", "whos-missing", "look-carefully"].map(function (k) { return "./sounds/classic/" + k + ".mp3"; }));

// v54: family-name clips are not in the GitHub Pages build; the full build adds them at stage time (tools/make-full-build.py).
// v55: Parent Settings tabs wrap inside the panel at every width (tablet and desktop), like iPhone
// v56: Letters/Numbers announcement plays alone: numQuiet() stops leftover yay/hooray/fart audio and device speech first; letter fallback text has no "!"
// v57: Build Back on the paint step (and other Build steps), keeping chosen parts; Connection pairing QR (#pair= fragment, no query string)
// v58: paint colour taps only repaint; the step advances only when Done is pressed (no auto-advance timer)
// v59: leaving Build clears that player's garage; two-in-a-row says "Pick both" (no "Super fast!" cheer); Who's missing starts off; cars and photos share the Name "Where's ...?" voice; those prompts play a little faster
// v60: Letters shows a single capital by default; Emma "a" is the bare letter name (no leading "an")
var FAMILY_CLIPS = /*FAMILY_CLIPS_BEGIN*/{ voice: [], classic: [], build: [] }/*FAMILY_CLIPS_END*/;
OPTIONAL = OPTIONAL.concat(FAMILY_CLIPS.voice.map(function (k) { return "./sounds/voice/" + k + ".mp3"; }), FAMILY_CLIPS.classic.map(function (k) { return "./sounds/classic/" + k + ".mp3"; }), FAMILY_CLIPS.build.map(function (k) { return "./sounds/build/" + k + ".mp3"; }));

function addBestEffort(cache, urls) {
  return Promise.all(urls.map(function (u) {
    return cache.add(u).then(function () { return true; }, function () { return false; });
  }));
}

function shellReady(cache) {
  var opts = { ignoreSearch: true };
  return cache.match("./index.html", opts).then(function (hit) {
    return hit || cache.match("index.html", opts);
  }).then(function (hit) {
    return hit || cache.match("./", opts);
  }).then(function (hit) {
    return hit || cache.match("/", opts);
  });
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return addBestEffort(cache, CORE).then(function () {
        return shellReady(cache).then(function (shell) {
          if (!shell) return cache.addAll(CORE);
        });
      }).then(function () {
        return addBestEffort(cache, OPTIONAL);
      });
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return shellReady(cache).then(function (shell) {
        if (!shell) return;
        return caches.keys().then(function (keys) {
          return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
            return caches.delete(k);
          }));
        });
      });
    }).then(function () { return self.clients.claim(); })
  );
});

function isApiOrSetup(url) {
  var path = url.pathname || "";
  if (path.indexOf("/api/") !== -1 || path === "/api") return true;
  if (path === "/ca" || path.indexOf("/ca.") === 0 || path === "/setup" || path === "/admin") return true;
  if (path.slice(-13) === "/version.json" || path === "/version.json") return true;
  if (path === "/sw.js" || path.slice(-6) === "/sw.js") return true;
  return false;
}

function isManifest(url) {
  var path = url.pathname || "";
  return path === "/manifest.json" || path.slice(-14) === "/manifest.json";
}

function isNavigation(req, url) {
  if (req.mode === "navigate") return true;
  if (req.destination === "document") return true;
  var path = (url.pathname || "/").replace(/\/+$/, "") || "/";
  var accept = "";
  try { accept = req.headers.get("accept") || ""; } catch (e) {}
  if (accept.indexOf("text/html") !== -1 && (path === "/" || path.slice(-11) === "/index.html" || path === "")) return true;
  return false;
}

function matchShell() {
  var opts = { ignoreSearch: true };
  var base = self.registration && self.registration.scope ? self.registration.scope : self.location.origin + "/";
  var candidates = [
    "./index.html",
    "index.html",
    "./",
    "/",
    new URL("./index.html", base).href,
    new URL("./", base).href,
    new URL("index.html", base).href
  ];
  return caches.keys().then(function (keys) {
    var ordered = keys.filter(function (k) { return k === CACHE; }).concat(keys.filter(function (k) { return k !== CACHE; }));
    function nextCache(i) {
      if (i >= ordered.length) return Promise.resolve(null);
      return caches.open(ordered[i]).then(function (cache) {
        return nextUrl(cache, 0);
      }).then(function (hit) {
        return hit || nextCache(i + 1);
      });
    }
    function nextUrl(cache, j) {
      if (j >= candidates.length) return Promise.resolve(null);
      return cache.match(candidates[j], opts).then(function (hit) {
        return hit || nextUrl(cache, j + 1);
      });
    }
    return nextCache(0);
  });
}

function fetchWithTimeout(req, ms) {
  if (typeof AbortController === "undefined") return fetch(req);
  var ctrl = new AbortController();
  var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms || 3000);
  return fetch(req, { signal: ctrl.signal, credentials: "same-origin" }).then(function (res) {
    clearTimeout(timer);
    return res;
  }, function (err) {
    clearTimeout(timer);
    throw err;
  });
}

function putInCache(req, res) {
  if (!res || !res.ok) return;
  var copy = res.clone();
  caches.open(CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
}

// Network-first for the shell. The page is answered from cache if the network is slow, but the
// fetch is not cancelled, so the fresh copy is waiting the next time the home screen opens.
function networkFirstShell(req, navigation) {
  var net = fetch(req, { cache: "no-store", credentials: "same-origin" });
  var timed = new Promise(function (resolve) {
    setTimeout(function () { resolve("timeout"); }, 2500);
  });
  return Promise.race([
    net.then(function (res) { return res; }, function () { return null; }),
    timed
  ]).then(function (quick) {
    if (quick && quick !== "timeout" && quick.ok) {
      putInCache(req, quick);
      if (navigation) putInCache("./index.html", quick);
      return quick;
    }
    net.then(function (res) {
      if (res && res.ok) {
        putInCache(req, res);
        if (navigation) putInCache("./index.html", res);
      }
    }, function () {});
    var fallback = navigation ? matchShell() : caches.match(req, { ignoreSearch: true });
    return fallback.then(function (hit) {
      if (hit) return hit;
      return net.then(function (res) {
        return res || new Response("Theo's Car Match is offline just now.", { status: 503, statusText: "Offline", headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }, function () {
        return new Response("Theo's Car Match is offline just now.", { status: 503, statusText: "Offline", headers: { "Content-Type": "text/plain; charset=utf-8" } });
      });
    });
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (isApiOrSetup(url)) return;

  if (isNavigation(req, url) || isManifest(url)) {
    event.respondWith(networkFirstShell(req, isNavigation(req, url)));
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) {
        fetchWithTimeout(req, 3000).then(function (res) { putInCache(req, res); }).catch(function () {});
        return hit;
      }
      return fetchWithTimeout(req, 3000).then(function (res) {
        putInCache(req, res);
        return res;
      }).catch(function () {
        if (isNavigation(req, url)) return matchShell();
        return new Response("", { status: 503, statusText: "Offline" });
      }).then(function (res) {
        return res || new Response("", { status: 503, statusText: "Offline" });
      });
    })
  );
});
