// Opens the site in a real browser and uses it: what a visitor does first has to work before and after a deploy.
// The other tests never start the compiler.
// usage: node tools/try.ts URL BLOOD_VERSION     needs Google Chrome

import { chromium } from "playwright-core";
import { pack } from "../src/session.ts";

const [url, version] = process.argv.slice(2);
if (!url || !version) throw new Error("usage: node tools/try.ts URL BLOOD_VERSION");

/** What to type, and what the page has to answer. */
const TRIED: [string, string][] = [
  ["fn double(x: u64) -> u64 { x * 2 }", "defined double"],
  ["double(21)", "42 : u64"],
  ['test "doubles" { assert double(2) == 4 }', "pass doubles"],
  ['test "wrong" { assert double(2) == 5 }', "failed assertion_failed"],
  ['1u64 + "a"', "error type_mismatch"],
  ["@derive(std.Json) struct P { n: u64 }", "defined P"],
  ["std.json.encode(P { n: 1 })", '"{\\"n\\":1}" : str'],
];
const LIFE = "Game of Life, step";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto(`${url}/#${await pack({ blood: version, inputs: TRIED.map(([src]) => src) })}`);
  // The download, then the inputs. `Ready` comes when the last one has its answer.
  await page.locator("#state", { hasText: /^Ready|couldn't start/ }).waitFor({ timeout: 180_000 });
  const entries = await page.locator(".entry").allInnerTexts();
  for (const [i, [src, answer]] of TRIED.entries()) {
    if (!entries[i]?.includes(answer))
      errors.push(`${src}\n  should answer: ${answer}\n  the page has: ${entries[i] ?? "nothing"}`);
  }
  const shown = await page.locator("#release").innerText();
  if (shown !== `Blood ${version}`) errors.push(`The page says ${shown}`);

  await page.getByRole("button", { name: "Game of Life" }).click();
  await page.locator("#screen", { hasText: LIFE }).waitFor({ timeout: 90_000 });
  // It has to move, too.
  const first = await page.locator("#screen").innerText();
  await page.waitForFunction((was) => document.getElementById("screen")?.innerText !== was, first);

  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`${url} works, with Blood ${version}`);
} finally {
  await browser.close();
}
