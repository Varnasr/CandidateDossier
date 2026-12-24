#!/usr/bin/env node
/**
 * Static checks for CandidateDossier. No dependencies, no network, no browser.
 *
 * The repository had no CI beyond a Pages deploy, so nothing here was checked by
 * anything. These are the invariants that break silently:
 *
 *  - the CSV column list lives in three places (index.html, candidate_template.csv,
 *    sample_candidate_data.csv) and a change to one makes the others fail to load
 *    with "CSV missing required columns", which looks like a user error
 *  - user-supplied CSV text is interpolated into two generated documents, and the
 *    escaping was missing in three places
 *  - netlify.toml redirects /api/compile to a function that must exist
 */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");

let failures = 0;
const check = (name, fn) => {
  try {
    const note = fn();
    console.log(`  ok    ${name}${note ? ` (${note})` : ""}`);
  } catch (e) {
    failures++;
    console.log(`  FAIL  ${name}\n        ${e.message}`);
  }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const html = read("index.html");

// A preview picture must be a JPEG or PNG (LinkedIn does not read WebP) of at most
// 250 KB (WhatsApp drops larger ones), at the size the tags declare.
function imageSize(buf) {
  if (buf.length > 24 && buf.toString("latin1", 1, 4) === "PNG") return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xc2) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}


// ---------------------------------------------------------------------------

check("index.html declares a language", () =>
  assert(/<html[^>]+lang=/.test(html), "no lang attribute on <html>"));

check("index.html has a viewport meta", () =>
  assert(/<meta[^>]+name=["']?viewport/i.test(html),
    "without one, a phone lays the page out at desktop width"));

check("index.html has a title", () =>
  assert(/<title>[^<]+<\/title>/.test(html), "missing <title>"));

check("index.html has a description, a canonical address and matching share tags", () => {
  const url = "https://varnasr.github.io/CandidateDossier/";
  const one = (re) => (html.match(re) || [])[1];
  const desc = one(/<meta name="description" content="([^"]+)"/);
  assert(desc, "missing meta description");
  assert(one(/<link rel="canonical" href="([^"]+)"/) === url, `canonical is not ${url}`);
  assert(one(/<meta property="og:url" content="([^"]+)"/) === url, "og:url does not match the canonical");
  assert(one(/<meta property="og:description" content="([^"]+)"/) === desc, "og:description differs from the description");
  assert(one(/<meta property="og:title" content="([^"]+)"/) === one(/<title>([^<]+)<\/title>/), "og:title differs from the title");
  assert(/<meta name="twitter:card" content="summary_large_image"/.test(html), "twitter:card is not summary_large_image");
});

check("index.html previews with a JPEG or PNG card that exists, within 250 KB", () => {
  const base = "https://varnasr.github.io/CandidateDossier/";
  const one = (re) => (html.match(re) || [])[1];
  const img = one(/<meta property="og:image" content="([^"]+)"/);
  assert(img && img.startsWith(base), `og:image must be an address under ${base}`);
  assert(one(/<meta name="twitter:image" content="([^"]+)"/) === img, "twitter:image differs from og:image");
  assert(one(/<meta property="og:image:width" content="([^"]+)"/) === "1200", "og:image:width is not 1200");
  assert(one(/<meta property="og:image:height" content="([^"]+)"/) === "630", "og:image:height is not 630");
  assert(one(/<meta property="og:image:alt" content="([^"]+)"/), "missing og:image:alt");
  const file = img.slice(base.length);
  assert(existsSync(join(ROOT, file)), `${img} has no file at ${file}`);
  const buf = readFileSync(join(ROOT, file));
  assert(buf.length <= 250000, `${file} is ${buf.length} bytes; WhatsApp drops previews over about 250 KB`);
  const size = imageSize(buf);
  assert(size, `${file} is not a JPEG or PNG`);
  assert(size[0] === 1200 && size[1] === 630, `${file} is ${size[0]}x${size[1]}, the tags say 1200x630`);
  return `${file}, ${buf.length} bytes`;
});

check("index.html uses no inline event handlers", () => {
  const found = html.match(/\son(click|change|load|submit|error)\s*=/gi) || [];
  assert(found.length === 0, `found ${found.length}: ${[...new Set(found)].join(", ")}`);
});

// ---------------------------------------------------------------------------
// The column contract, in all three places it is written down.

const headerLine = html.match(/const HEADERS\s*=\s*"([^"]+)"/);
check("index.html declares HEADERS", () =>
  assert(headerLine, "could not find `const HEADERS = \"...\"`"));

const HEADERS = headerLine ? headerLine[1].split(",").map((s) => s.trim()) : [];

for (const csv of ["candidate_template.csv", "sample_candidate_data.csv"]) {
  check(`${csv} matches the app's required columns`, () => {
    const cols = read(csv).split(/\r?\n/)[0].split(",").map((s) => s.trim());
    const norm = (s) => s.toLowerCase().replace(/\s+/g, "").replace(/_/g, "");
    const missing = HEADERS.filter((h) => !cols.some((c) => norm(c) === norm(h)));
    assert(missing.length === 0,
      `the app would reject this file: missing ${missing.join(", ")}`);
    return `${cols.length} columns`;
  });
}

check("sample_candidate_data.csv has data rows", () => {
  const rows = read("sample_candidate_data.csv").split(/\r?\n/).filter((r) => r.trim());
  assert(rows.length >= 2, "header only, no data");
  return `${rows.length - 1} rows`;
});

// ---------------------------------------------------------------------------
// Escaping. Both generated documents interpolate values straight from the CSV.

check("no unescaped record fields in generated markup", () => {
  // `${r.field}` or `${r.field || fallback}` inside a template literal, not wrapped
  // in esc(). Conditional guards (`${r.field ? ... }`) are not sinks themselves.
  const sinks = [];
  const re = /\$\{\s*(r\.[a-zA-Z_]+)(\s*\|\|[^}?]*)?\s*\}/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const before = html.slice(Math.max(0, m.index - 60), m.index);
    if (!/esc\(\s*$/.test(before)) sinks.push(m[0]);
  }
  assert(sinks.length === 0,
    `unescaped: ${[...new Set(sinks)].join(", ")}. Wrap in esc().`);
});

// ---------------------------------------------------------------------------
// Reading and masking. The part of the script between core:start and core:end
// touches no page, so it runs here.

const core = (html.match(/\/\* core:start[\s\S]*?\*\/([\s\S]*?)\/\* core:end \*\//) || [])[1];
check("the CSV reader is between its markers", () => assert(core, "core:start or core:end is missing"));
const { readRecords, templateCSV } = core ? new Function(core + "; return { readRecords, templateCSV };")() : {};
const csvOf = (...rows) => [HEADERS.join(","), ...rows].join("\n");
const good = (over = {}) => HEADERS.map((h) => `"${over[h] ?? ({ preference: "1", name: "A", age: "40", phone: "0000000001", email: "a@example.com", criminal_record: "None" })[h] ?? "x"}"`).join(",");

check("the shipped samples read with every row kept", () => {
  for (const f of ["candidate_template.csv", "sample_candidate_data.csv"]) {
    const r = readRecords(read(f));
    assert(!r.error && r.records.length > 0 && r.held.length === 0, `${f}: ${r.error || r.held.join(" ")}`);
  }
  assert(read("candidate_template.csv") === templateCSV, "candidate_template.csv differs from the template the page offers");
});

check("the shipped samples hold no number that could be dialled", () => {
  for (const f of ["candidate_template.csv", "sample_candidate_data.csv", "index.html"]) {
    const src = f === "index.html" ? core : read(f);
    const hit = src.match(/(?<!\d)[1-9]\d{9}(?!\d)/);
    assert(!hit, `${f} holds a ten-digit number that does not start with 0. Samples must be invented.`);
  }
});

check("a row with a value too many or too few is left out and named", () => {
  const r = readRecords(csvOf(good(), good().replace('"40"', '"40",9876543210'), "", '2,"B"'));
  assert(r.records.length === 1 && r.held.length === 2, `kept ${r.records.length}, left out ${r.held.length}`);
  assert(/^Row 3 has 19 values/.test(r.held[0]) && /^Row 5 has 2 values/.test(r.held[1]), r.held.join(" | "));
});

check("phone numbers and email addresses are masked in every column", () => {
  for (const h of HEADERS.filter((x) => x !== "phone" && x !== "email")) {
    for (const [secret, shown] of [["9876543210", "******3210"], ["+91 98765 43210", "******3210"], ["98765-43210", "******3210"],
      ["\u096F\u096E\u096D\u096C\u096B\u096A\u0969\u0968\u0967\u0966", "******3210"], ["asha.k@example.com", "a***@example.com"]]) {
      const v = readRecords(csvOf(good({ [h]: `see ${secret} now` }))).records[0][h];
      assert(v === `see ${shown} now`, `${h}: ${secret} came out as "${v}"`);
    }
  }
  const r = readRecords(csvOf(good({ phone: "+91 98765 43210", email: "asha@example.com" }))).records[0];
  assert(r.phone === "******3210" && r.email === "a***@example.com", `${r.phone} ${r.email}`);
  assert(readRecords(csvOf(good({ phone: "1234" }))).records[0].phone === "******", "a four-digit number is shown whole");
  assert(readRecords(csvOf(good({ positions_held: "President (1998-2007); 2010 to 2015" }))).records[0].positions_held
    === "President (1998-2007); 2010 to 2015", "years are masked as if they were a phone number");
});

check("a bad value is named with its row", () => {
  const notes = readRecords(csvOf(good(), good({ name: "", age: "4O", phone: "98765", email: "a.example.com", criminal_record: "", preference: "1" }))).notes.join(" ");
  for (const part of ["name is blank", "age is not", "10 digits", "email address is not complete", '"Not stated"', "same as in row 2"])
    assert(notes.includes(part), `no message about: ${part}`);
  assert(!/Row 2:/.test(notes), "the good row was reported");
});

check("a file that cannot be read says why", () => {
  const e = (s) => readRecords(s).error;
  assert(/row 2 is never closed/.test(e(csvOf('1,"A'))), "unclosed quotation mark");
  assert(/UTF-8/.test(e(csvOf(good({ name: "\uFFFD" })))), "wrong encoding");
  assert(/missing these columns: name\./.test(e(csvOf(good()).replace("name,", "nam,"))), "missing column");
  assert(/no candidate rows/.test(e(HEADERS.join(","))), "no rows");
});

// Safari before 16.4 cannot parse a lookbehind, and then no line of the script runs.
check("no regular expression uses a lookbehind", () => {
  assert(!/\(\?<[!=]/.test(html), "found (?<! or (?<=");
});

check("a blank criminal record never prints as a clean one", () => {
  const blanks = [...html.matchAll(/r\.criminal_record\s*\|\|\s*'([^']*)'/g)].map((m) => m[1]);
  assert(blanks.length === 2 && blanks.every((b) => b === "Not stated"), `prints: ${blanks.join(", ")}`);
});

// ---------------------------------------------------------------------------
// Deployment config must point at things that exist.

check("netlify.toml redirects resolve to real functions", () => {
  const toml = read("netlify.toml");
  const targets = [...toml.matchAll(/to\s*=\s*"\/\.netlify\/functions\/([\w-]+)"/g)]
    .map((m) => m[1]);
  assert(targets.length > 0, "no function redirects found");
  for (const t of targets) {
    const hit = ["cjs", "js", "mjs"].some((ext) =>
      existsSync(join(ROOT, `netlify/functions/${t}.${ext}`)));
    assert(hit, `redirect targets /.netlify/functions/${t}, which does not exist`);
  }
  return targets.join(", ");
});

check("the compile function is syntactically valid", () => {
  // `new Function` parses without executing, which is all we want here.
  const src = read("netlify/functions/compile.cjs");
  new Function("exports", "require", "module", "__dirname", "__filename", src);
  return `${src.split("\n").length} lines`;
});

// ---------------------------------------------------------------------------

console.log(failures === 0
  ? `\nPASS - all checks passed`
  : `\nFAIL - ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
