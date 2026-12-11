// v64: Parent Settings is a short list of collapsible sections, and an update
// reloads on the start screen rather than in the middle of a game.
// Run from the repo root: node tests/v64-settings-folds.mjs
import { createRequire } from "module";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function loadPlaywright() {
  const places = [
    path.join(root, "node_modules", "playwright-core", "package.json"),
    "/tmp/v60-test/node_modules/playwright-core/package.json"
  ];
  for (const pkg of places) {
    if (!fs.existsSync(pkg)) continue;
    return createRequire(pkg)("playwright-core");
  }
  throw new Error("playwright-core is not installed. See tests/v60-grammar.mjs.");
}
const { chromium } = loadPlaywright();

const failures = [];
function fail(msg) { failures.push(msg); }

const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
if (version.version !== "64" || version.cache !== "theo-car-match-v64") fail("version.json " + JSON.stringify(version));
if (!index.includes('APP_VERSION = "64"')) fail("APP_VERSION is not 64");
if (!index.includes('updateViaCache: "none"')) fail("service worker is not registered with updateViaCache none");
if (!index.includes("function onAppForeground")) fail("missing foreground update check");
if (!index.includes("function safeToReloadForUpdate")) fail("missing safe reload check");
if (!index.includes('postMessage({ type: "SKIP_WAITING" })') && !index.includes('postMessage({ type: "SKIP_WAITING" })')) fail("page does not ask the waiting worker to skipWaiting");
if (index.indexOf("Update ready") < 0) fail("missing Update ready control");
if (!sw.includes('var CACHE = "theo-car-match-v64"')) fail("sw cache is not v64");
if (sw.includes("theo-car-match-v63")) fail("sw still names the v63 cache");
if (!sw.includes("function networkFirstShell")) fail("shell is not network-first");
if (!sw.includes("function isManifest")) fail("manifest is not part of the shell");
if (!sw.includes("clients.claim")) fail("activate does not claim clients");
if (!sw.includes('event.data.type === "SKIP_WAITING"')) fail("worker does not skipWaiting on message");
const kept = ["voice-style-name-cars", "voice-select", "add-card-btn", "start-pic-file", "diff-grow", "name-set-choices", "name-tr-missing", "build-steps", "sh-set-level", "sp-set-level", "nm-set-upto", "lt-set-case", "photo-style", "add-player-btn", "sync-url", "sync-key", "parent-lock-btn", "reset-all-btn", "settings-done-btn", "app-version-label"];
kept.forEach(function (id) { if (!index.includes('id="' + id + '"')) fail("missing control " + id); });

function serve(dir) {
  const types = {
    ".html": "text/html", ".js": "text/javascript", ".json": "application/json",
    ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp3": "audio/mpeg"
  };
  return http.createServer(function (req, res) {
    const url = new URL(req.url, "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const file = path.join(dir, rel);
    if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, function (err, buf) {
      if (err) { res.writeHead(404); res.end("missing"); return; }
      res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(buf);
    });
  });
}

async function main() {
  const server = serve(root);
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const base = "http://127.0.0.1:" + server.address().port + "/index.html";
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", function (err) { errors.push(String(err)); });
  try {
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.openSettings && window.TheoCarMatch.safeToReloadForUpdate; }, null, { timeout: 15000 });
    if (errors.length) fail("page error on load " + errors.join(" | "));

    const closed = await page.evaluate(function () {
      window.TheoCarMatch.openSettings();
      var panes = ["cars", "start", "difficulty", "names", "build", "shadow", "shapes", "numbers", "letters", "photos", "players", "family", "about"];
      var hidden = {};
      panes.forEach(function (name) {
        var pane = document.getElementById("pane-" + name);
        hidden[name] = !pane || pane.hidden;
      });
      var sums = {};
      ["games", "learn", "cars", "start", "players", "family", "about", "difficulty"].forEach(function (name) {
        var el = document.getElementById("sum-" + name);
        sums[name] = el ? el.textContent : "";
      });
      var btn = document.getElementById("fold-games-btn");
      var box = btn ? btn.getBoundingClientRect() : { height: 0, width: 0 };
      return {
        hidden: hidden,
        sums: sums,
        expanded: btn ? btn.getAttribute("aria-expanded") : "",
        height: box.height,
        width: box.width,
        version: document.getElementById("app-version-label").textContent,
        folds: window.TheoCarMatch.settingsFoldState()
      };
    });
    Object.keys(closed.hidden).forEach(function (name) {
      if (!closed.hidden[name]) fail(name + " pane was open by default");
    });
    if (closed.expanded !== "false") fail("games header aria-expanded " + closed.expanded);
    if (closed.height < 44 || closed.width < 200) fail("games tap target " + closed.width + "x" + closed.height);
    ["games", "learn", "cars", "start", "players", "family", "about"].forEach(function (name) {
      var text = closed.sums[name] || "";
      if (!text || text.indexOf("\n") >= 0) fail("summary " + name + " " + JSON.stringify(text));
    });
    if (closed.sums.games.indexOf("Match") !== 0) fail("games summary " + closed.sums.games);
    if (closed.sums.learn.indexOf("Letters") !== 0) fail("learn summary " + closed.sums.learn);
    if (closed.sums.start !== "Red car") fail("start summary " + closed.sums.start);
    if (closed.sums.about !== "Version 64") fail("about summary " + closed.sums.about);
    if (closed.version !== "Version 64") fail("version label " + closed.version);
    Object.keys(closed.folds).forEach(function (name) {
      if (closed.folds[name]) fail("fold " + name + " started open");
    });

    const opened = await page.evaluate(function () {
      document.getElementById("fold-games-btn").click();
      var afterGroup = document.getElementById("pane-difficulty").hidden;
      document.getElementById("tab-difficulty").click();
      return {
        group: document.getElementById("fold-games").classList.contains("is-open"),
        matchAfterGroup: afterGroup,
        match: document.getElementById("pane-difficulty").hidden,
        names: document.getElementById("pane-names").hidden,
        aria: document.getElementById("tab-difficulty").getAttribute("aria-expanded"),
        saved: localStorage.getItem("theo-car-match-settings-folds")
      };
    });
    if (!opened.group) fail("games section did not open");
    if (!opened.matchAfterGroup) fail("opening the group also opened Match");
    if (opened.match) fail("Match stayed hidden");
    if (!opened.names) fail("Names opened with Match");
    if (opened.aria !== "true") fail("Match aria-expanded " + opened.aria);
    if (!opened.saved || opened.saved.indexOf("difficulty") < 0 || opened.saved.indexOf("games") < 0) fail("open state was not saved " + opened.saved);

    await page.evaluate(function () { document.getElementById("tab-difficulty").click(); });
    await page.waitForFunction(function () { return document.getElementById("pane-difficulty").hidden; }, null, { timeout: 2000 });

    const safe = await page.evaluate(function () {
      document.getElementById("settings-screen").hidden = true;
      var onStart = window.TheoCarMatch.safeToReloadForUpdate();
      document.getElementById("start-screen").hidden = true;
      document.getElementById("game-screen").hidden = false;
      var mid = window.TheoCarMatch.safeToReloadForUpdate();
      document.getElementById("game-screen").hidden = true;
      document.getElementById("settings-screen").hidden = false;
      var settings = window.TheoCarMatch.safeToReloadForUpdate();
      document.getElementById("settings-screen").hidden = true;
      document.getElementById("start-screen").hidden = false;
      var home = window.TheoCarMatch.safeToReloadForUpdate();
      var banner = document.getElementById("update-now-btn").textContent;
      return { onStart: onStart, mid: mid, settings: settings, home: home, banner: banner };
    });
    if (!safe.onStart || safe.mid || safe.settings || !safe.home) fail("safe reload " + JSON.stringify(safe));
    if (safe.banner !== "Update ready") fail("banner button " + safe.banner);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.settingsFoldState; }, null, { timeout: 15000 });
    const restored = await page.evaluate(function () {
      return {
        games: document.getElementById("fold-games").classList.contains("is-open"),
        match: document.getElementById("pane-difficulty").hidden,
        state: window.TheoCarMatch.settingsFoldState()
      };
    });
    if (!restored.games || !restored.state.games) fail("games section was not restored " + JSON.stringify(restored));
    if (!restored.match) fail("Match was restored open after it was closed");

    await ctx.close();

    const reduced = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const rpage = await reduced.newPage();
    const rerrors = [];
    rpage.on("pageerror", function (err) { rerrors.push(String(err)); });
    await rpage.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    await rpage.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.openSettings; }, null, { timeout: 15000 });
    const motion = await rpage.evaluate(function () {
      try { localStorage.removeItem("theo-car-match-settings-folds"); } catch (e) {}
      window.TheoCarMatch.openSettings();
      document.getElementById("tab-start").click();
      var open = document.getElementById("pane-start").hidden;
      document.getElementById("tab-start").click();
      return { open: open, closed: document.getElementById("pane-start").hidden, reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches };
    });
    if (!motion.reduce) fail("reduced motion was not applied");
    if (motion.open) fail("start pane stayed hidden with reduced motion");
    if (!motion.closed) fail("start pane did not close immediately with reduced motion");
    if (rerrors.length) fail("reduced motion page error " + rerrors.join(" | "));
    await reduced.close();

    if (errors.length) fail("page errors " + errors.join(" | "));
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    console.error(failures.length + " failure(s):");
    failures.forEach(function (f) { console.error(" - " + f); });
    process.exit(1);
  }
  console.log("v64 settings folds and update checks passed");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
