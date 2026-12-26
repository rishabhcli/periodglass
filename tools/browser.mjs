import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.argv[2] || "http://127.0.0.1:4146/";
const b = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
});
try {
  for (const [width, height] of [
    [1366, 768],
    [1600, 950],
    [390, 844],
    [320, 640],
  ]) {
    const p = await b.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    const el = (s) => p.locator(s);
    const click = (s) => el(s).click();
    const check = async (label, axe = false) => {
      const dims = await p.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
        Array.from(document.querySelectorAll("button,dialog[open],.term"))
          .filter((e) => e.offsetWidth > 0 && e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.outerHTML.slice(0, 90)),
      ]);
      assert.equal(dims[0], dims[1], `${width} ${label} overflow`);
      assert.deepEqual(dims[2], [], label + " clipped");
      if (axe) {
        const violations = await p.evaluate(async () =>
          (
            await axe.run(document, {
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                  "best-practice",
                ],
              },
            })
          ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
        );
        assert.deepEqual(violations, [], label + " accessibility");
      }
    };
    const snap = async (label, fullPage = true) => {
      if (process.env.SHOTS)
        await p.screenshot({
          path: `${process.env.SHOTS}/${label}-${width}.png`,
          fullPage,
        });
    };
    const download = async () => {
      const [d] = await Promise.all([
        p.waitForEvent("download"),
        click("#export"),
      ]);
      return JSON.parse(await fs.readFile(await d.path(), "utf8"));
    };
    const query = async (s) => {
      await el("#ask").fill(s);
      await el("#ask").press("Enter");
    };
    await p.goto(base);
    if (
      new URL(p.url()).hostname === "rawcdn.githack.com" &&
      (await p.title()).includes("External Content Notice")
    )
      await p.getByRole("button", { name: "Open the page" }).click();

    await el(".amount").waitFor();
    await p.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    await check("opening", true);
    await snap("home");
    assert.equal(await el(".amount").innerText(), "$28.702B");
    assert.equal(await el(".term a").count(), 2);
    assert.equal((await download()).value, 28702000000);
    await click("#trace");
    await check("run", true);
    await snap("run", false);
    await p.keyboard.press("Escape");
    assert.equal(await p.evaluate(() => document.activeElement.id), "trace");
    await p.keyboard.press("/");
    assert.equal(await p.evaluate(() => document.activeElement.id), "ask");
    await query("What about Q3?");
    assert.equal(await el(".amount").innerText(), "$34.369B");
    await query("MSFT FY2025 Q3 CFO");
    assert.equal(await el(".pill").innerText(), "Reconciled");
    await check("match");
    await click('[data-ask*="Amazon"]');
    assert.match(await el("#evidence").innerText(), /113.903B/);
    assert.equal(await el(".amount").innerText(), "$17.015B");
    await check("trailing");
    await click('[data-ask*="Nvidia"]');
    assert.equal(await el(".amount").innerText(), "Figures differ");
    const held = await download();
    assert.equal(held.value, null);
    assert.equal(held.conflict.length, 3);
    assert.ok(
      held.conflict.every((f) =>
        f.url.startsWith("https://www.sec.gov/Archives/"),
      ),
    );
    await check("dispute", true);
    await p.evaluate(() => scrollTo(0, 0));
    await snap("dispute");
    await el("#metric").selectOption("capex");
    await check("empty");
    assert.equal(await el(".amount").innerText(), "No figure");
    await click("#reset");
    await query("MSFT profit margin");
    assert.ok(await el("#notice").isVisible());
    assert.equal(await el(".amount").innerText(), "$28.702B");
    await click('[data-ask*="free cash"]');
    assert.equal(await el(".amount").innerText(), "$20.881B");
    await check("free cash");
    const cash = await download();
    assert.equal(cash.refs.length, 4);
    assert.equal(
      cash.refs.reduce((s, f) => s + f.sign * f.val, 0),
      cash.value,
    );
    await click('[data-q="3"]');
    await click('.bar[data-i="4"]');
    await check("bars");
    assert.equal(await el("#fy").inputValue(), "2025");
    assert.match(p.url(), /#AAPL\/fcf\/2025\/1$/);
    await click("#lab");
    await check("lab", true);
    await snap("eval", false);
    assert.equal(await el("[data-case]").count(), 24);
    await click('[data-case="0"]');
    await check("trace", true);
    await snap("trace", false);
    assert.match(await el("#panel").innerText(), /82.627B/);
    await click("#back");
    await click("#close");
    await click("#guide");
    await check("guide");
    await click("#close");
    await p.reload();
    await el(".amount").waitFor();
    assert.equal(await el("#metric").inputValue(), "fcf");
    assert.equal(await el(".amount").innerText(), "$26.995B");
    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      width,
      height,
      "question, memory, comparison, withheld, missing, export, fiscal controls, trace, focus, reload and axe",
    );
    await p.close();
  }
} finally {
  await b.close();
}
