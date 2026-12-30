// Finds form fields by their visible label and fills only what profile.json answers.

export const HOSTS = [
  [/^jobs\.lever\.co$/, (u) => u.replace(/\/(apply\/?)?$/, "") + "/apply"],
  [/^jobs\.ashbyhq\.com$/, (u) => u.replace(/\/(application\/?)?$/, "") + "/application"],
  [/^apply\.workable\.com$/, (u) => u.replace(/\/(apply\/?)?$/, "") + "/apply/"],
  [/^[a-z0-9-]+\.applytojob\.com$/, (u) => u],
  [/^(job-)?boards\.greenhouse\.io$/, (u) => u],
];

export function applyUrl(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:") return null;
  const hit = HOSTS.find(([re]) => re.test(u.hostname));
  return hit ? hit[1](u.origin + u.pathname) : null;
}

// Personal characteristics and consent are always left to you.
const PRIVATE = /gender|race|ethnic|veteran|disab|religio|sexual|orientation|pronoun|marital|date of birth|\bdob\b|\bage\b|caste|passport|aadhaar|\bpan\b|social security|\bssn\b|consent|\bagree|privacy|certify|acknowledge/i;

export function answerFor(label, p) {
  if (PRIVATE.test(label)) return null;
  for (const a of p.answers || [])
    if (a.answer && new RegExp(a.match, "i").test(label)) return String(a.answer);
  const full = [p.firstName, p.lastName].filter(Boolean).join(" ");
  const rules = [
    [/first name|given name/i, p.firstName],
    [/last name|surname|family name/i, p.lastName],
    [/e-?mail/i, p.email],
    [/phone|mobile/i, p.phone],
    [/linked ?in/i, p.linkedin],
    [/git ?hub/i, p.github],
    [/portfolio|personal (web)?site|^website/i, p.website],
    [/current (company|employer)|^company/i, p.currentCompany],
    [/cover letter/i, p.coverLetter],
    [/^(current )?(location|city|address)\b/i, p.location],
    [/^(your |full |legal )*name\b/i, full],
  ];
  for (const [re, v] of rules) if (re.test(label)) return v || null;
  return null;
}

function scan() {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const own = (e) => {
    const by = (e.getAttribute("aria-labelledby") || "").split(" ").map((i) => i && document.getElementById(i)?.textContent).filter(Boolean).join(" ");
    return clean(by || e.labels?.[0]?.textContent || e.getAttribute("aria-label") || e.closest("fieldset")?.querySelector("legend")?.textContent || e.closest("li,.field,.application-question,[data-field-path]")?.querySelector("label,.application-label")?.textContent || e.placeholder || e.name);
  };
  const group = (e) => clean(e.closest("fieldset")?.querySelector("legend")?.textContent
    || e.closest("[role=radiogroup],[role=group]")?.getAttribute("aria-label")
    || e.closest("li,.field,.application-question,[data-field-path]")?.querySelector(".application-label,legend,label")?.textContent || e.name);
  const out = [], seen = new Set();
  let n = 0;
  for (const e of document.querySelectorAll("input,textarea,select")) {
    const type = e.tagName === "INPUT" ? e.type : e.tagName.toLowerCase();
    if (["hidden", "submit", "button", "image", "reset", "search"].includes(type) || e.disabled) continue;
    if (/captcha/i.test(e.name + e.id)) continue;
    const choice = type === "radio" || type === "checkbox";
    if (type !== "file" && !choice && !vis(e)) continue;
    if (choice && !vis(e) && !(e.labels?.[0] && vis(e.labels[0]))) continue;
    e.dataset.jobbot = String(++n);
    if (type === "radio") {
      if (seen.has(e.name)) continue;
      seen.add(e.name);
      const all = [...document.querySelectorAll('input[type=radio]')].filter((x) => x.name === e.name);
      const label = group(e);
      out.push({ n, type, name: e.name, label, required: all.some((x) => x.required) || /[*✱]/.test(label), filled: all.some((x) => x.checked) });
      continue;
    }
    const label = own(e);
    out.push({ n, type, label, combo: e.getAttribute("role") === "combobox", accept: e.accept || "",
      required: e.required || e.getAttribute("aria-required") === "true" || /[*✱]/.test(label),
      filled: type === "checkbox" ? e.checked : type === "file" ? e.files.length > 0 : !!e.value });
  }
  return out;
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function fillFrame(frame, p, resume) {
  // The résumé goes first: some sites read it and pre-fill other fields.
  let fields = await frame.evaluate(scan);
  const files = fields.filter((f) => f.type === "file");
  const cv = files.find((f) => /resume|résumé|\bcv\b/i.test(f.label) && !/cover/i.test(f.label)) || (files.length === 1 && !/cover|photo|picture/i.test(files[0].label) ? files[0] : null);
  if (cv && !cv.filled) {
    await frame.locator(`[data-jobbot="${cv.n}"]`).setInputFiles(resume);
    await frame.waitForTimeout(3000);
    fields = await frame.evaluate(scan);
  }
  for (const f of fields) {
    if (f.type === "file" || f.type === "checkbox") continue;
    const v = answerFor(f.label, p);
    if (!v) continue;
    const el = frame.locator(`[data-jobbot="${f.n}"]`);
    try {
      if (f.type === "select") {
        const opts = await el.locator("option").allTextContents();
        const o = opts.find((x) => same(x, v));
        if (o) await el.selectOption({ label: o.trim() });
      } else if (f.type === "radio") {
        const boxes = frame.locator("input[type=radio]");
        for (let i = 0; i < (await boxes.count()); i++) {
          const b = boxes.nth(i);
          const t = await b.evaluate((e) => [e.name, e.labels?.[0]?.textContent || e.value]);
          if (t[0] === f.name && same(t[1], v)) { await b.check({ force: true }); break; }
        }
      } else if (f.combo) {
        await el.fill(v);
        await frame.waitForTimeout(1200);
        const o = frame.getByRole("option");
        for (let i = 0; i < (await o.count()); i++)
          if ((await o.nth(i).innerText()).toLowerCase().startsWith(v.toLowerCase())) { await o.nth(i).click(); break; }
      } else {
        await el.fill(v);
      }
    } catch { /* left for you; it shows up as missing below */ }
  }
  return !!cv;
}

export async function inspect(page) {
  const missing = [];
  let resumeIn = false;
  for (const fr of page.frames()) {
    const fields = await fr.evaluate(scan).catch(() => []);
    for (const f of fields) {
      if (f.type === "file" && f.filled) resumeIn = true;
      if (f.required && !f.filled) missing.push(f.label.slice(0, 90) || f.type);
    }
  }
  return { missing: [...new Set(missing)], resumeIn };
}

export async function fill(page, p, resume) {
  let sawResume = false;
  for (const fr of page.frames()) if (await fillFrame(fr, p, resume).catch(() => false)) sawResume = true;
  return sawResume;
}

// Detects human checks so the tool can stop. It never tries to solve them.
export async function humanCheck(page) {
  for (const fr of page.frames()) {
    const hit = await fr.evaluate(() => {
      for (const e of document.querySelectorAll('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="turnstile"],iframe[src*="challenges.cloudflare"],.g-recaptcha,.h-captcha,.cf-turnstile')) {
        const r = e.getBoundingClientRect();
        if (r.width > 200 && r.height > 50 && r.bottom > 0 && r.right > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest(".grecaptcha-badge")) return true;
      }
      return /human check|verify you are human/i.test(document.body?.innerText || "");
    }).catch(() => false);
    if (hit) return true;
  }
  return false;
}
