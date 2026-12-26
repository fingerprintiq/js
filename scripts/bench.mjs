// What the built SDK costs the page it runs on. Everything stays on this machine.
//   pnpm build && pnpm bench                          the current build
//   pnpm bench old=/path/index.js new=dist/index.js   compare builds, taking turns
// Set CHROMIUM_PATH, FIREFOX_PATH or WEBKIT_PATH to use a browser that Playwright did not install for this version.
import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { chromium, firefox, webkit } from "playwright";

const ROUNDS = Number(process.env.ROUNDS ?? 5);
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist/index.js");
const args = process.argv.slice(2);
const builds = (args.length ? args : [`current=${DIST}`]).map((arg) => {
  const [name, file] = arg.split("=");
  return { name, code: fs.readFileSync(file) };
});

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));

// Answers every STUN request with the address 203.0.113.7, so WebRTC finishes without leaving the machine.
const stun = dgram.createSocket("udp4");
stun.on("message", (request, from) => {
  const cookie = request.subarray(4, 8);
  const ip = [203, 0, 113, 7].map((byte, i) => byte ^ cookie[i]);
  const port = 40000 ^ cookie.readUInt16BE(0);
  const address = Buffer.from([0x00, 0x20, 0x00, 0x08, 0x00, 0x01, port >> 8, port & 255, ...ip]);
  stun.send(Buffer.concat([Buffer.from([0x01, 0x01, 0x00, address.length]), request.subarray(4, 20), address]), from.port, from.address);
});
await new Promise((resolve) => stun.bind(0, "127.0.0.1", resolve));

const bodies = [];
const api = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk)).on("end", () => {
    if (req.method === "POST") bodies.push({ url: req.url, bytes: Buffer.concat(chunks).length });
    res.writeHead(200, {
      "content-type": "application/json",
      "access-control-allow-origin": req.headers.origin ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type, x-api-key",
    });
    res.end(JSON.stringify({ visitorId: "iq_bench", followUp: "bench" }));
  });
});
const apiPort = await listen(api);

const rows = Array.from({ length: 1500 }, (_, i) => `<div class=r><span>Item ${i}</span><b>$${i}</b></div>`).join("");
const site = http.createServer((req, res) => {
  const build = builds.find(({ name }) => req.url === `/${name}.js`);
  res.writeHead(200, { "content-type": build ? "text/javascript" : "text/html; charset=utf-8" });
  res.end(build
    ? build.code.toString().replace(/stun:[\w.:]+/g, `stun:127.0.0.1:${stun.address().port}`)
    : `<!doctype html><style>.r{display:flex;gap:8px}</style>${rows}`);
});
const sitePort = await listen(site);

/** Runs in the page. */
async function measure({ build, endpoint, complete }) {
  const { default: FingerprintIQ } = await import(`/${build}.js`);
  await new Promise((resolve) => setTimeout(resolve, 300));

  // A tick every millisecond, ahead of normal tasks. The widest gap between two is the longest block.
  let ticking = true;
  let longest = 0;
  const next = globalThis.scheduler?.postTask
    ? (tick) => scheduler.postTask(tick, { priority: "user-blocking", delay: 1 })
    : (() => { const { port1, port2 } = new MessageChannel(); return (tick) => { port1.onmessage = tick; port2.postMessage(0); }; })();
  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (ticking) next(tick);
  };

  const sent = new Promise((resolve) => new PerformanceObserver((list) => {
    for (const { name, startTime } of list.getEntries()) if (name.endsWith("/v1/identify")) resolve(startTime);
  }).observe({ type: "resource" }));
  next(tick);
  const start = performance.now();
  await new FingerprintIQ({ apiKey: "fiq_test_bench", endpoint, timeout: 20_000 }).identify({ complete });
  const first = (await sent) - start;
  ticking = false;
  return { first, longest };
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// On a Mac, Firefox may quit with "Could not find profile folder" when a tool starts it. In a home of its own it runs.
// It is always the same one, because macOS does not let us delete the folders it makes there.
const home = path.join(os.tmpdir(), "fpiq-bench-home");
fs.mkdirSync(home, { recursive: true });

async function run(engine, slowdown, build, complete) {
  // A new browser each time: caches and the graphics process start cold.
  const browser = await engine.launch({
    executablePath: process.env[`${engine.name().toUpperCase()}_PATH`],
    ...(engine === firefox && { env: { ...process.env, CFFIXED_USER_HOME: home } }),
  });
  try {
    const page = await browser.newPage();
    if (slowdown > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: slowdown });
    await page.goto(`http://localhost:${sitePort}/`);
    bodies.length = 0;
    const result = await page.evaluate(measure, { build, endpoint: `http://127.0.0.1:${apiPort}`, complete });
    return { ...result, bytes: bodies[0].bytes };
  } finally {
    await browser.close();
  }
}

console.table(Object.fromEntries(builds.map(({ name, code }) => [name, { "bundle bytes": code.length, "gzip bytes": gzipSync(code, { level: 9 }).length }])));
const table = {};
// Playwright can slow only Chromium down.
for (const [engine, slowdown] of [[chromium, 1], [chromium, 4], [firefox, 1], [webkit, 1]]) {
  const runs = builds.map(() => ({ first: [], all: [] }));
  for (let round = 0; round < ROUNDS; round++) {
    for (const [i, { name }] of builds.entries()) {
      runs[i].first.push(await run(engine, slowdown, name, false));
      runs[i].all.push(await run(engine, slowdown, name, true));
    }
  }
  for (const [i, { name }] of builds.entries()) {
    const { first, all } = runs[i];
    table[`${engine.name()} ${slowdown}x ${name}`] = {
      "first request ms": Math.round(median(first.map((r) => r.first))),
      "longest block ms": Math.round(median(first.map((r) => r.longest))),
      "first payload bytes": median(first.map((r) => r.bytes)),
      "all signals ms": Math.round(median(all.map((r) => r.first))),
      "longest block, all ms": Math.round(median(all.map((r) => r.longest))),
      "full payload bytes": median(all.map((r) => r.bytes)),
    };
  }
}
console.table(table);
stun.close();
api.close();
site.close();
