// v65: phone layout polish, balanced grids, screen transitions, clearer progress dots.
// Run from the repo root: node tests/v65-polish.mjs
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
if (version.version !== "65" || version.cache !== "theo-car-match-v65") fail("version.json " + JSON.stringify(version));
if (!index.includes('APP_VERSION = "65"')) fail("APP_VERSION is not 65");
if (!sw.includes('var CACHE = "theo-car-match-v65"')) fail("sw cache is not v65");
if (sw.includes("theo-car-match-v64")) fail("sw still names the v64 cache");
if (!index.includes("prefers-reduced-motion: no-preference")) fail("missing reduced-motion guard for screen transitions");
if (!index.includes("@keyframes screen-in")) fail("missing screen-in transition");
if (!index.includes("btn-reset")) fail("missing reset button");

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

function overlaps(a, b) {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

async function pickPlayer(page) {
  const pickerVisible = await page.evaluate(function () {
    const picker = document.getElementById("player-picker");
    return picker && !picker.hidden;
  });
  if (pickerVisible) {
    await page.locator("#player-picker-grid .player-tile").first().click();
    await page.waitForTimeout(250);
  }
}

async function boxes(page) {
  return page.evaluate(function () {
    function box(sel) {
      const el = typeof sel === "string" ? document.querySelector(sel) : sel;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }
    return {
      banner: box("#start-screen .banner"),
      gear: box("#settings-btn"),
      chip: box("#player-chip"),
      games: Array.prototype.map.call(document.querySelectorAll("#start-actions .game-card"), function (el) {
        const r = el.getBoundingClientRect();
        return { label: (el.querySelector(".gc-label") || {}).textContent, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }),
      cards: Array.prototype.map.call(document.querySelectorAll("#name-grid .name-choice"), function (el) {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }),
      roadTop: document.querySelector(".road").getBoundingClientRect().top,
      reset: box("#reset-all-btn"),
      done: box("#settings-done-btn"),
      pip: (function () {
        const el = document.querySelector(".b-pips:not([hidden]) .pip");
        if (!el) return null;
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, on: document.querySelector(".b-pips .pip.on") ? getComputedStyle(document.querySelector(".b-pips .pip.on")).backgroundColor : "" };
      })()
    };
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

  try {
    const portrait = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await portrait.newPage();
    const errors = [];
    page.on("pageerror", function (err) { errors.push(String(err)); });
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.goHome; }, null, { timeout: 15000 });
    await pickPlayer(page);

    const start = await boxes(page);
    const rows = {};
    start.games.forEach(function (g) {
      const key = Math.round(g.top);
      rows[key] = (rows[key] || 0) + 1;
    });
    const rowCounts = Object.keys(rows).sort(function (a, b) { return a - b; }).map(function (k) { return rows[k]; });
    if (rowCounts.join("+") !== "4+3") fail("portrait start rows " + rowCounts.join("+") + " " + JSON.stringify(start.games));
    start.games.forEach(function (g) {
      if (g.width < 64 || g.height < 64) fail("portrait start target too small " + g.label + " " + g.width + "x" + g.height);
      if (g.bottom > start.roadTop + 2) fail("portrait start card overlaps road " + g.label);
    });

    await page.evaluate(function () {
      window.TheoCarMatch.setNameSettings({ choices: "5", harder: false });
      window.TheoCarMatch.setNameForceTricks({ look: false, rotate: false, two: false, missing: false, timer: false });
      window.TheoCarMatch.startNameGame();
    });
    await page.waitForFunction(function () { return document.querySelectorAll("#name-grid .name-choice").length === 5; }, null, { timeout: 10000 });
    await page.waitForTimeout(700);
    const name = await boxes(page);
    if (name.cards.length !== 5) fail("portrait name card count " + name.cards.length);
    const last = name.cards[4];
    const gridMid = (name.cards[0].left + name.cards[1].right) / 2;
    const lastMid = (last.left + last.right) / 2;
    if (Math.abs(lastMid - gridMid) > 8) fail("portrait 5th card is not centred " + lastMid + " vs " + gridMid);
    name.cards.forEach(function (c, i) {
      if (c.width < 72 || c.height < 72) fail("portrait name card too small " + i);
      if (c.bottom > name.roadTop + 2) fail("portrait name card overlaps road " + i);
    });
    await page.locator("#name-grid .name-choice").first().click({ timeout: 3000 });

    await page.evaluate(function () { window.TheoCarMatch.goHome(); window.TheoCarMatch.startShadow(); });
    await page.waitForTimeout(400);
    const shadow = await boxes(page);
    if (!shadow.pip) fail("shadow pips missing");
    else if (shadow.pip.bg === "rgb(197, 202, 233)") fail("upcoming pip still low contrast " + shadow.pip.bg);

    await page.evaluate(function () { window.TheoCarMatch.goHome(); window.TheoCarMatch.openSettings(); });
    await page.waitForTimeout(250);
    await page.evaluate(function () {
      const reset = document.getElementById("reset-all-btn");
      if (reset) reset.scrollIntoView({ block: "end" });
    });
    const settings = await boxes(page);
    const resetBg = await page.evaluate(function () { return getComputedStyle(document.getElementById("reset-all-btn")).backgroundColor; });
    if (resetBg === "rgb(239, 83, 80)") fail("reset all is still the bright red primary");
    await page.click("#reset-all-btn");
    const confirmOpen = await page.evaluate(function () { return !document.getElementById("reset-confirm").hidden; });
    if (!confirmOpen) fail("reset confirmation did not open");
    await page.click("#reset-no");
    await page.click("#settings-done-btn");

    if (errors.length) fail("portrait page errors " + errors.join(" | "));
    await portrait.close();

    const landscape = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const land = await landscape.newPage();
    const landErrors = [];
    land.on("pageerror", function (err) { landErrors.push(String(err)); });
    await land.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    await land.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.goHome; }, null, { timeout: 15000 });
    await pickPlayer(land);
    const lstart = await boxes(land);
    if (overlaps(lstart.banner, lstart.gear)) fail("landscape banner overlaps gear " + JSON.stringify({ banner: lstart.banner, gear: lstart.gear }));
    if (lstart.chip && overlaps(lstart.banner, lstart.chip)) fail("landscape banner overlaps player chip " + JSON.stringify({ banner: lstart.banner, chip: lstart.chip }));
    lstart.games.forEach(function (g) {
      if (g.bottom > lstart.roadTop + 4) fail("landscape start card overlaps road " + g.label);
    });

    await land.evaluate(function () {
      window.TheoCarMatch.setNameSettings({ choices: "5", harder: false });
      window.TheoCarMatch.setNameForceTricks({ look: false, rotate: false, two: false, missing: false, timer: false });
      window.TheoCarMatch.startNameGame();
    });
    await land.waitForFunction(function () { return document.querySelectorAll("#name-grid .name-choice").length === 5; }, null, { timeout: 10000 });
    await land.waitForTimeout(700);
    const lname = await boxes(land);
    lname.cards.forEach(function (c, i) {
      if (c.width < 64 || c.height < 64) fail("landscape name card too small " + i + " " + c.width);
      if (c.bottom > lname.roadTop + 2) fail("landscape name card overlaps road " + i + " bottom " + c.bottom + " road " + lname.roadTop);
    });
    await land.locator("#name-grid .name-choice").first().click({ timeout: 3000 });
    if (landErrors.length) fail("landscape page errors " + landErrors.join(" | "));
    await landscape.close();

    const reduced = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const rpage = await reduced.newPage();
    await rpage.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    await rpage.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.startNameGame; }, null, { timeout: 15000 });
    await pickPlayer(rpage);
    const motion = await rpage.evaluate(function () {
      const start = document.getElementById("start-screen");
      const anim = getComputedStyle(start).animationName;
      window.TheoCarMatch.startNameGame();
      return { reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches, anim: anim, nameHidden: document.getElementById("name-screen").hidden };
    });
    if (!motion.reduce) fail("reduced motion was not applied");
    if (motion.anim && motion.anim !== "none") fail("screen animation still running with reduced motion " + motion.anim);
    if (motion.nameHidden) fail("name screen did not open with reduced motion");
    await rpage.locator("#names-btn").count();
    await reduced.close();
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error(failures.length + " failure(s):");
    failures.forEach(function (f) { console.error(" - " + f); });
    process.exit(1);
  }
  console.log("v65 polish checks passed");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
