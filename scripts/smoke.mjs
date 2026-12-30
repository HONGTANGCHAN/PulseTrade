import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const artifactDirectory = path.join(root, "artifacts");
const baseUrl = process.env.BASE_URL ?? "http://localhost:5173";
const chromePath =
  process.env.CHROME_PATH ??
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

await fs.mkdir(artifactDirectory, { recursive: true });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

const context = await browser.newContext({
  viewport: { width: 1440, height: 1050 },
  colorScheme: "dark",
});
const page = await context.newPage();
const browserErrors = [];
const networkFailures = [];
page.on("console", (message) => {
  if (message.type() === "error") browserErrors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => browserErrors.push(`pageerror: ${error.message}`));
page.on("requestfailed", (request) => {
  networkFailures.push(
    `${request.method()} ${request.url()}: ${request.failure()?.errorText ?? "failed"}`,
  );
});
page.on("response", (response) => {
  if (response.status() >= 400) {
    networkFailures.push(`${response.status()} ${response.url()}`);
  }
});

try {
  await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 40_000 });
  await page.locator(".stock-row").first().waitFor({ timeout: 30_000 });
  assert.equal(await page.locator(".stock-row").count(), 22, "Expected 22 stocks to load");
  assert.match(await page.locator(".stock-list").innerText(), /SPCX/);
  assert.match(await page.locator(".market-status").innerText(), /Market data connected/);
  await page.screenshot({
    path: path.join(artifactDirectory, "desktop.png"),
    fullPage: true,
  });

  // After editing cash, the new balance must appear immediately and be usable for a purchase.
  await page.locator(".asset-tile--button").click();
  await page.locator("#cash-balance").fill("250000");
  await page.getByRole("button", { name: "Apply new balance" }).click();
  await page.locator(".toast--visible").waitFor();
  assert.match(await page.locator(".asset-tile--button").innerText(), /\$250,000\.00/);

  await page.locator(".stock-row").first().getByRole("button", { name: "Buy" }).click();
  await page.locator("#order-quantity").fill("2.5");
  await page.getByRole("button", { name: /Confirm buy/ }).click();
  await page.locator(".position-row").waitFor();
  assert.equal(await page.locator(".position-row").count(), 1);
  assert.equal(await page.locator(".transaction-row").count(), 1);

  // Cash, positions, and transactions should be restored from localStorage after reload.
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".stock-row").first().waitFor({ timeout: 30_000 });
  assert.equal(await page.locator(".position-row").count(), 1);
  assert.equal(await page.locator(".transaction-row").count(), 1);
  assert.match(await page.locator(".asset-tile--button").innerText(), /\$24[0-9],[0-9]{3}\.[0-9]{2}/);

  // Over-buying and over-selling must keep the order modal open and show clear errors.
  await page.locator(".stock-row").first().getByRole("button", { name: "Buy" }).click();
  await page.locator("#order-quantity").fill("1000000");
  await page.getByRole("button", { name: /Confirm buy/ }).click();
  assert.match(await page.locator(".inline-error").innerText(), /Insufficient cash/);
  await page.locator(".modal-card .icon-button").click();

  await page.locator(".stock-row").first().getByRole("button", { name: "Sell" }).click();
  await page.locator("#order-quantity").fill("100");
  await page.getByRole("button", { name: /Confirm sell/ }).click();
  assert.match(await page.locator(".inline-error").innerText(), /Insufficient shares/);
  await page.locator(".modal-card .icon-button").click();

  // Check horizontal overflow on mobile and save a screenshot for visual verification.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(overflow <= 1, `Mobile layout must not overflow horizontally; exceeded by ${overflow}px`);
  await page.screenshot({
    path: path.join(artifactDirectory, "mobile.png"),
    fullPage: true,
  });

  assert.deepEqual(browserErrors, [], `Browser reported errors: ${browserErrors.join("; ")}`);
  console.log(
    "Smoke test passed: market, cash, trade, persistence, validation, responsive layout.",
  );
} catch (error) {
  console.error("Browser errors:", browserErrors);
  console.error("Network failures:", networkFailures);
  throw error;
} finally {
  await browser.close();
}
