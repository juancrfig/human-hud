import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = "http://localhost:5174/";
const port = 9333;
const profile = await mkdtemp(join(tmpdir(), "human-hud-tabs-"));
const chrome = spawn("chromium", [
  "--headless",
  "--no-sandbox",
  "--disable-gpu",
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  url,
], { stdio: "ignore" });

async function sleep(ms) { await new Promise((resolve) => setTimeout(resolve, ms)); }
async function page() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const target = pages.find((entry) => entry.type === "page" && entry.url === url);
      if (target) return target;
    } catch {}
    await sleep(100);
  }
  throw new Error("Chromium did not open the Human HUD page");
}

function cdp(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1_000_000);
    const timeout = setTimeout(() => reject(new Error(`Timed out: ${method}`)), 2_000);
    const listener = (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      clearTimeout(timeout);
      ws.removeEventListener("message", listener);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    };
    ws.addEventListener("message", listener);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(ws, expression) {
  const result = await cdp(ws, "Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

async function waitForTabs(ws) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await evaluate(ws, 'Boolean(document.querySelector(\'[role="tab"][aria-label="Health"]\'))')) return;
    await sleep(100);
  }
  const diagnostics = await evaluate(ws, `JSON.stringify({
    root: document.querySelector("#root")?.innerText,
    overlay: document.querySelector("vite-error-overlay")?.shadowRoot?.textContent?.trim(),
    scripts: [...document.scripts].map((script) => script.src || "inline")
  })`);
  throw new Error(`Health tab did not render: ${diagnostics}`);
}

async function pointerClick(ws, label) {
  const box = await evaluate(ws, `(() => {
    const tab = document.querySelector('[role="tab"][aria-label="${label}"]');
    if (!tab) throw new Error("Missing ${label} tab");
    const rect = tab.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await cdp(ws, "Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
  await cdp(ws, "Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
  await sleep(80);
  return evaluate(ws, `(() => {
    const hit = document.elementFromPoint(${box.x}, ${box.y});
    return JSON.stringify({ hit: hit?.id || hit?.className || hit?.tagName, pointerEvents: getComputedStyle(document.querySelector('[role="tab"][aria-label="${label}"]')).pointerEvents });
  })()`);
}

try {
  const target = await page();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.addEventListener("open", resolve, { once: true }); });
  await waitForTabs(ws);

  const healthHit = await pointerClick(ws, "Health");
  const health = await evaluate(ws, `JSON.stringify({
    active: document.querySelector('[role="tab"][data-active]')?.getAttribute("aria-label"),
    hasJourney: Boolean(document.querySelector(".journey")),
    hasDay: Boolean(document.querySelector(".day"))
  })`);
  if (health !== '{"active":"Health","hasJourney":false,"hasDay":true}') throw new Error(`Health tab failed: ${health}; pointer=${healthHit}`);

  await pointerClick(ws, "Journey");
  const journey = await evaluate(ws, `JSON.stringify({
    active: document.querySelector('[role="tab"][data-active]')?.getAttribute("aria-label"),
    hasJourney: Boolean(document.querySelector(".journey")),
    hasDay: Boolean(document.querySelector(".day"))
  })`);
  if (journey !== '{"active":"Journey","hasJourney":true,"hasDay":true}') throw new Error(`Journey tab failed: ${journey}`);

  console.log("PASS tabs: blank rooms retain the global date selector; Journey restores its HUD");
  ws.close();
} finally {
  chrome.kill();
  await once(chrome, "exit").catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
