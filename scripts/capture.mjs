import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "ai-insights");
const sessions = JSON.parse(
  readFileSync(path.join(root, "scripts", "demo-sessions.json"), "utf8"),
);
const python = path.join(root, "backend", ".venv", "bin", "python");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function demoCtl(...args) {
  const result = spawnSync(python, [path.join(root, "scripts", "seed_demo.py"), ...args], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `demo ctl failed: ${args.join(" ")}`);
  }
  console.log(result.stdout.trim());
}

function hideDevOverlay() {
  const style = document.createElement("style");
  style.textContent =
    "nextjs-portal, [data-nextjs-dev-overlay], [data-next-badge-root] { display: none !important; visibility: hidden !important; }";
  document.documentElement.appendChild(style);
  const hide = () => {
    document.querySelectorAll("nextjs-portal, [data-nextjs-dev-overlay]").forEach((node) => {
      node.style.display = "none";
    });
  };
  hide();
  new MutationObserver(hide).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

async function newPage(browser, { sessionKey, theme, video = false, width = 1440, height = 1700 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: video ? 1 : 2,
    colorScheme: theme === "light" ? "light" : "dark",
    recordVideo: video ? { dir: outDir, size: { width, height } } : undefined,
  });
  if (sessionKey) {
    await context.addCookies([
      {
        name: "sessionid",
        value: sessionKey,
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
  }
  await context.addInitScript(hideDevOverlay);
  await context.addInitScript((nextTheme) => {
    localStorage.setItem(
      "pomodoro-plus:preferences",
      JSON.stringify({
        state: { theme: nextTheme, soundEnabled: false },
        version: 0,
      }),
    );
  }, theme);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  return { context, page };
}

async function openInsights(page) {
  await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
  await page.getByTitle("Insights").click();
}

async function shot(page, name) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("body *")) {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (
        style.position === "fixed" &&
        rect.width > 0 &&
        rect.width < 96 &&
        rect.height < 96 &&
        rect.left < 120 &&
        rect.top > window.innerHeight - 140
      ) {
        el.remove();
      }
    }
  });
  await page.setViewportSize({ width: 1440, height: 2400 });
  await sleep(150);
  const height = await page.evaluate(() => {
    const node = document.querySelector("main section:last-of-type");
    const bottom = node ? node.getBoundingClientRect().bottom : 800;
    return Math.ceil(bottom + 28);
  });
  await page.setViewportSize({
    width: 1440,
    height: Math.min(2800, Math.max(720, height)),
  });
  await sleep(200);
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("shot", name);
}

async function captureStills(browser) {
  for (const theme of ["dark", "light"]) {
    const signedOut = await newPage(browser, { theme });
    await openInsights(signedOut.page);
    await signedOut.page.getByText("Sign in to generate AI-powered productivity insights").waitFor();
    await shot(signedOut.page, `insights-signed-out-${theme}`);
    await signedOut.context.close();

    const sparse = await newPage(browser, { sessionKey: sessions.sparse, theme });
    await openInsights(sparse.page);
    await sparse.page.getByText("Complete at least 10 focus sessions").waitFor();
    await shot(sparse.page, `insights-need-more-sessions-${theme}`);
    await sparse.context.close();
  }

  for (const theme of ["dark", "light"]) {
    demoCtl("theme", "avery@pomodoro.test", theme);
    demoCtl("clear-insights", "avery@pomodoro.test");

    const { context, page } = await newPage(browser, {
      sessionKey: sessions.avery,
      theme,
    });

    let releaseLatest;
    const latestGate = new Promise((resolve) => {
      releaseLatest = resolve;
    });
    await page.route("**/api/insights/latest/**", async (route) => {
      await latestGate;
      try {
        const response = await route.fetch();
        await route.fulfill({ response });
      } catch (error) {
        console.log("latest route skipped", error.message);
      }
    });

    await openInsights(page);
    await page.getByText("Loading your latest insight").waitFor();
    await shot(page, `insights-loading-${theme}`);
    releaseLatest();
    await page.getByText("No insight for this range yet").waitFor();
    await page.unroute("**/api/insights/latest/**").catch(() => undefined);
    await page.getByText("No insight for this range yet").waitFor();
    await shot(page, `insights-empty-${theme}`);

    await page.getByTitle("History").click();
    await page.getByText("Deep Work").first().waitFor();
    await shot(page, `history-${theme}`);

    await page.getByTitle("Insights").click();
    await page.getByRole("button", { name: "Generate insight" }).click();
    await page.locator(".animate-pulse").first().waitFor();
    await sleep(400);
    await shot(page, `insights-generating-${theme}`);
    await page.getByRole("heading", { name: "Summary" }).waitFor({ timeout: 30000 });
    await sleep(500);
    await shot(page, `insights-result-${theme}`);
    await context.close();
  }
}

async function captureVideo(browser) {
  demoCtl("clear-insights", "film@pomodoro.test");
  demoCtl("theme", "film@pomodoro.test", "dark");

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir: outDir, size: { width: 1280, height: 800 } },
    colorScheme: "dark",
  });
  await context.addInitScript(hideDevOverlay);
  await context.addInitScript(() => {
    localStorage.setItem(
      "pomodoro-plus:preferences",
      JSON.stringify({
        state: { theme: "dark", soundEnabled: false },
        version: 0,
      }),
    );
    localStorage.setItem(
      "pomodoro-plus:settings",
      JSON.stringify({
        state: {
          focusMinutes: 1,
          breakMinutes: 1,
          longBreakMinutes: 1,
          cycle: 4,
          templateLabel: "Classic",
          activeTag: "Writing",
        },
        version: 0,
      }),
    );
    localStorage.setItem(
      "pomodoro-plus:session",
      JSON.stringify({
        state: {
          isPaused: true,
          mode: "focus",
          secondsLeft: 60,
          count: 1,
          elapsedSeconds: 0,
          startedAt: null,
          pauseCount: 0,
          extensionCount: 0,
          minutesExtended: 0,
          plannedSeconds: 60,
          lastActiveAt: null,
        },
        version: 1,
      }),
    );
  });

  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.clock.install();
  await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
  await page.getByText("1:00").waitFor();
  await sleep(1800);
  await page.getByTitle("Start timer").click();
  await sleep(1500);
  await page.clock.runFor("00:15");
  await sleep(700);
  await page.clock.runFor("00:15");
  await sleep(700);
  await page.clock.runFor("00:20");
  await sleep(700);
  await page.clock.runFor("00:15");
  await page.getByText("Break").waitFor();
  await sleep(1800);
  await page.clock.resume();

  await page.getByTitle("History").click();
  await page.getByText("Writing").first().waitFor();
  await sleep(2500);

  await page.getByTitle("Insights").click();
  await page.locator("main").getByRole("button", { name: "Sign in with Google" }).waitFor();
  await sleep(3500);

  await context.addCookies([
    {
      name: "sessionid",
      value: sessions.film,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
  await page.getByTitle("Settings").click();
  await page.getByText("Signed in as").waitFor();
  await sleep(2200);

  await page.getByTitle("History").click();
  await page.getByText("Deep Work").first().waitFor();
  await sleep(2500);

  await page.getByTitle("Insights").click();
  await page.getByRole("button", { name: "Generate insight" }).click();
  await page.locator(".animate-pulse").first().waitFor();
  await sleep(1800);
  await page.getByRole("heading", { name: "Summary" }).waitFor({ timeout: 30000 });
  await sleep(1500);
  await page.mouse.wheel(0, 500);
  await sleep(2500);

  const video = page.video();
  await context.close();
  const saved = await video.path();
  console.log("video", saved);
}

const browser = await chromium.launch({ headless: true });
try {
  if (!process.argv.includes("--video-only")) {
    await captureStills(browser);
  }
  if (!process.argv.includes("--stills-only")) {
    await captureVideo(browser);
  }
} finally {
  await browser.close();
}
