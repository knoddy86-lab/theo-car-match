// v63: start-screen picture stays on this device. A chosen car survives reload,
// a chosen photo is squared to 512px and is not written into the sync database.
// Run from the repo root: node tests/v63-start-picture.mjs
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

function mediaCount(page) {
  return page.evaluate(function () {
    return new Promise(function (resolve) {
      var req = indexedDB.open("theo-car-match");
      req.onerror = function () { resolve(-1); };
      req.onsuccess = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("media")) { resolve(0); return; }
        var count = db.transaction("media", "readonly").objectStore("media").count();
        count.onsuccess = function () { resolve(count.result); };
        count.onerror = function () { resolve(-1); };
      };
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
  ctx._base = base;
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", function (err) { errors.push(String(err)); });
  try {
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(function () { return window.TheoCarMatch && window.TheoCarMatch.startPicture; }, null, { timeout: 15000 });
    if (errors.length) fail("page error on load " + errors.join(" | "));

    const ui = await page.evaluate(function () {
      window.TheoCarMatch.openSettings();
      document.getElementById("tab-start").click();
      var input = document.getElementById("start-pic-file");
      var note = document.querySelector("#pane-start .device-only-note").textContent;
      return {
        accept: input.getAttribute("accept"),
        reset: !!document.getElementById("start-pic-reset"),
        hidden: document.getElementById("pane-start").hidden,
        note: note,
        tiles: document.querySelectorAll("#start-pic-grid .start-pic-tile").length,
        kind: window.TheoCarMatch.startPicture().kind,
        src: document.querySelector("#start-hero-hold img").getAttribute("src")
      };
    });
    if (ui.accept !== "image/*") fail("file input accept " + ui.accept);
    if (!ui.reset) fail("missing reset button");
    if (ui.hidden) fail("start pane stayed hidden");
    if (ui.tiles < 11) fail("expected the new car plus the game cars, got " + ui.tiles);
    if (!/home-screen icon/i.test(ui.note) || !/not uploaded or synced/i.test(ui.note)) fail("note " + ui.note);
    if (ui.kind !== "default" || ui.src.indexOf("car-front.webp") < 0) fail("default hero " + JSON.stringify(ui));

    const bad = await page.evaluate(function () { return window.TheoCarMatch.setStartPictureCar("no-such-car"); });
    if (bad !== false) fail("unknown car should be rejected");

    const picked = await page.evaluate(function () { return window.TheoCarMatch.setStartPictureCar("skye"); });
    if (picked !== true) fail("Skye was not accepted");
    const sky = await page.evaluate(function () {
      var img = document.querySelector("#start-hero-hold img");
      return { kind: window.TheoCarMatch.startPicture(), attr: img.getAttribute("data-start-kind"), alt: img.alt, saved: localStorage.getItem("theo-car-match-start-hero") };
    });
    if (sky.kind.kind !== "car" || sky.kind.id !== "skye" || sky.attr !== "car" || sky.alt !== "Skye") fail("Skye hero " + JSON.stringify(sky));
    if (sky.saved.indexOf("skye") < 0) fail("Skye was not saved " + sky.saved);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(function () {
      var img = document.querySelector("#start-hero-hold img");
      return window.TheoCarMatch && img && img.getAttribute("data-start-kind") === "car" && window.TheoCarMatch.startPicture().id === "skye";
    }, null, { timeout: 15000 });

    const before = await mediaCount(page);
    const posts = [];
    page.on("request", function (req) { if (req.method() === "POST") posts.push(req.url()); });
    const photo = await page.evaluate(async function () {
      var canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = 400;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#2266cc";
      ctx.fillRect(0, 0, 800, 400);
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(250, 40, 180, 320);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/png"); });
      var ok = await window.TheoCarMatch.setStartPicturePhoto(blob);
      var img = document.querySelector("#start-hero-hold img");
      if (img.decode) { try { await img.decode(); } catch (e) {} }
      return { ok: ok, kind: window.TheoCarMatch.startPicture().kind, w: img.naturalWidth, h: img.naturalHeight, attr: img.getAttribute("data-start-kind") };
    });
    if (photo.ok !== true || photo.kind !== "photo" || photo.attr !== "photo") fail("photo choice " + JSON.stringify(photo));
    if (photo.w !== 512 || photo.h !== 512) fail("photo should be 512 square, got " + photo.w + "x" + photo.h);
    if (posts.length) fail("choosing a photo sent " + posts.join(", "));
    const after = await mediaCount(page);
    if (before !== after) fail("sync media store changed " + before + " -> " + after);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(function () {
      var img = document.querySelector("#start-hero-hold img");
      return window.TheoCarMatch && window.TheoCarMatch.startPicture().kind === "photo" && img && img.getAttribute("data-start-kind") === "photo" && img.naturalWidth === 512;
    }, null, { timeout: 15000 });

    await page.evaluate(function () { return window.TheoCarMatch.resetStartPicture(); });
    await page.waitForFunction(function () {
      var img = document.querySelector("#start-hero-hold img");
      return window.TheoCarMatch.startPicture().kind === "default" && img && img.getAttribute("src").indexOf("car-front.webp") >= 0;
    }, null, { timeout: 15000 });

    await page.evaluate(function () { window.TheoCarMatch.openSettings(); });
    await page.click("#tab-start");
    await page.locator("#start-pic-file").setInputFiles(path.join("/tmp", "v63-generic.png"));
    await page.waitForFunction(function () {
      var img = document.querySelector("#start-hero-hold img");
      return window.TheoCarMatch.startPicture().kind === "photo" && img && img.getAttribute("data-start-kind") === "photo" && img.naturalWidth === 512 && img.naturalHeight === 512;
    }, null, { timeout: 15000 });
    const chosen = await page.evaluate(function () {
      return document.querySelector("#start-pic-grid .start-pic-tile[aria-pressed='true'] .start-pic-name").textContent;
    });
    if (chosen !== "Your photo") fail("file input did not select Your photo (" + chosen + ")");
    await page.evaluate(function () { return window.TheoCarMatch.resetStartPicture(); });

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
  console.log("v63 start-screen picture checks passed");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
