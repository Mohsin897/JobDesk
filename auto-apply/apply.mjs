import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { applyUrl, fill, inspect, humanCheck } from "./form.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const at = (f) => path.resolve(DIR, f);
const API = process.env.JOBDESK_API || "http://localhost:5199/api";
const read = (f, d) => (fs.existsSync(at(f)) ? JSON.parse(fs.readFileSync(at(f), "utf8")) : d);
const DONE = /application (has been |was )?(successfully )?(submitted|received)|thank(s| you) for (applying|your application|your interest)|successfully submitted/i;

const bodyText = async (page) => {
  const t = [];
  for (const f of page.frames()) t.push(await f.evaluate(() => document.body?.innerText || "").catch(() => ""));
  return t.join("\n");
};

async function submitButton(page) {
  for (const f of page.frames()) {
    const b = f.getByRole("button", { name: /^\s*(submit( your)?( application)?|send application)\s*$/i });
    for (let i = 0; i < (await b.count()); i++) if (await b.nth(i).isVisible()) return b.nth(i);
  }
  return null;
}

export async function processJob(context, job, profile, resume, { auto, ask, wait = 12000 }) {
  const target = applyUrl(job.url);
  if (!target) return { status: "manual", note: "This site needs its own account. Apply by hand." };
  const page = await context.newPage();
  let keep = false;
  try {
    await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(2500);
    if (DONE.test(await bodyText(page))) return { status: "needs_you", note: "Page already shows a confirmation. Check it." };
    await fill(page, profile, resume);
    const { missing, resumeIn } = await inspect(page);
    const check = await humanCheck(page);
    const btn = await submitButton(page);
    const why = [];
    if (!resumeIn) why.push("resume not attached");
    if (missing.length) why.push("unanswered: " + missing.join("; "));
    if (check) why.push("human check on the page");
    if (!btn) why.push("no submit button found");

    if (auto && !why.length) {
      await btn.click();
      await page.waitForTimeout(wait);
      if (DONE.test(await bodyText(page))) return { status: "submitted", note: "Submitted automatically" };
      why.push("no confirmation seen after submitting, so check before trying again");
    }
    if (!ask) { keep = auto; return { status: "needs_you", note: why.join(" | ") || "Ready for review" }; }

    if (why.length) console.log("  Needs you: " + why.join(" | "));
    console.log("  Check the form in the browser, finish it, and press its Submit button.");
    const a = (await ask("  Did it go through? [y = submitted, n = skip] ")).trim().toLowerCase();
    return a.startsWith("y") ? { status: "submitted", note: "You submitted it" } : { status: "skipped", note: why.join(" | ") };
  } catch (e) {
    return { status: "needs_you", note: "Error: " + e.message.split("\n")[0] };
  } finally {
    if (!keep) await page.close().catch(() => {});
  }
}

async function main() {
  const auto = process.argv.includes("--auto");
  const profile = read("profile.json", {});
  const blank = ["firstName", "lastName", "email", "phone"].filter((k) => !profile[k]);
  if (blank.length) throw new Error("Fill these in profile.json first: " + blank.join(", "));
  const resume = at(profile.resume || "resume.pdf");
  if (!fs.existsSync(resume)) throw new Error("Resume not found: " + resume);
  // With the portal on your computer the queue comes from it. With the online one, use its queue.json.
  let local = true;
  const queue = await fetch(API + "/queue").then((r) => r.json()).catch(() => { local = false; return read("queue.json", null); });
  if (!queue) throw new Error("No queue found. Start the portal on this computer, or download queue.json from the online one into this folder.");
  if (!queue.jobs?.length) throw new Error("Nothing is queued for auto-apply. Queue some roles in the portal first.");

  const ledger = read("history.json", {});
  const todo = queue.jobs.filter((j) => ledger[j.url]?.status !== "submitted").slice(0, profile.maxPerRun || 10);
  const results = queue.jobs.filter((j) => ledger[j.url]?.status === "submitted").map((j) => ({ id: j.id, ...ledger[j.url] }));

  // Tell the portal about anything submitted on an earlier run.
  const report = (rows) => local && fetch(API + "/results", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ results: rows }) })
    .then((r) => { if (!r.ok) throw new Error(); }).catch(() => console.log("  Couldn't update the portal. It is saved in history.json."));
  if (results.length) {
    fs.writeFileSync(at("results.json"), JSON.stringify({ results }, null, 2));
    await report(results);
  }

  const opt = { headless: false, viewport: null };
  const context = await chromium.launchPersistentContext(at("browser-profile"), { ...opt, channel: "chrome" })
    .catch(() => chromium.launchPersistentContext(at("browser-profile"), opt));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  for (const job of todo) {
    console.log(`\n${job.company}: ${job.title}`);
    const r = await processJob(context, job, profile, resume, { auto, ask: auto ? null : (q) => rl.question(q) });
    console.log("  " + r.status + (r.note ? ": " + r.note : ""));
    const row = { ...r, at: new Date().toISOString() };
    ledger[job.url] = row;
    results.push({ id: job.id, ...row });
    fs.writeFileSync(at("history.json"), JSON.stringify(ledger, null, 2));
    fs.writeFileSync(at("results.json"), JSON.stringify({ results }, null, 2));
    await report([results.at(-1)]);
  }
  if (auto && results.some((r) => r.status === "needs_you"))
    await rl.question("\nThe unfinished forms are open in the browser. Finish them there, mark those applied in the portal, then press Enter here to close. ");
  rl.close();
  await context.close();
  console.log(local ? "\nDone. Your portal is up to date." : "\nDone. Load results.json in the online portal.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => { console.error(e.message); process.exit(1); });
