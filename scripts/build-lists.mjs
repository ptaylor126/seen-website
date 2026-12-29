#!/usr/bin/env node
/* ============================================================
   Builds the lists pages from lists.json.

     node scripts/build-lists.mjs

   For every show it finds the TMDB entry with the same name and
   year, downloads its poster, and reads where it streams on
   subscription in the US and the UK. Then it writes:

     lists.html                  seenrecs.com/lists
     lists/index.html            the same page, for seenrecs.com/lists/
     lists/<list>.html           seenrecs.com/lists/<list>
     assets/lists/<id>.jpg       posters
     assets/lists/og-<list>.jpg  the preview image for shared links
     sitemap.xml                 the lists entries

   Needs a TMDB key, read from the environment or from a file called
   .env beside lists.json (kept out of git):

     TMDB_ACCESS_TOKEN=...   the long "API Read Access Token", or
     TMDB_API_KEY=...        the short "API Key"

   The key is only ever sent to TMDB. It is never printed and never
   written into a page. No dependencies; the preview images are
   drawn by Google Chrome, which must be installed.
   ============================================================ */
import { readFile, writeFile, mkdir, readdir, rm, mkdtemp } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(ROOT, ...p);

const SITE = "https://seenrecs.com";
const CAMPAIGN = "tiktok-lists";
const IOS_URL = `https://apps.apple.com/app/apple-store/id6775920785?pt=128399967&ct=${CAMPAIGN}&mt=8`;
const PLAY_URL =
  "https://play.google.com/store/apps/details?id=com.paultaylor.seen&referrer=" +
  encodeURIComponent(`utm_source=seenrecs&utm_campaign=${CAMPAIGN}`);
const COUNTRIES = [
  { code: "US", name: "the US" },
  { code: "GB", name: "the UK" },
];
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// The words that ask people to get the app. The app can't receive a list
// yet, so the pages don't say it can. When it can, change USE to "save".
const WORDS = {
  plain: { bar: "Get Seen, it\u2019s free", heading: "Keep track of what you watch" },
  save: { bar: "Get Seen to save these", heading: "Don\u2019t lose this list" },
};
const USE = "plain";

function fail(message) {
  console.error("\n" + message + "\n");
  process.exit(1);
}

/* ---------- The key ---------- */
async function readKey() {
  const env = { ...process.env };
  if (existsSync(at(".env"))) {
    for (const line of (await readFile(at(".env"), "utf8")).split("\n")) {
      const m = line.match(/^\s*(TMDB_ACCESS_TOKEN|TMDB_API_KEY)\s*=\s*["']?([^"'\s]+)["']?\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2];
    }
  }
  const key = env.TMDB_ACCESS_TOKEN || env.TMDB_API_KEY;
  if (!key) {
    fail(
      "No TMDB key found. Put one in a file called .env in this folder:\n\n" +
        "  TMDB_ACCESS_TOKEN=paste-the-key-here\n\n" +
        "Get it at themoviedb.org > Settings > API. The file stays out of git."
    );
  }
  return key;
}

let KEY = "";
// Every call to TMDB. Errors name the path only: never the key.
async function tmdb(pathname, params = {}) {
  const url = new URL("https://api.themoviedb.org/3" + pathname);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers = { accept: "application/json" };
  // The long token is sent as a header; the short key as a parameter.
  if (KEY.startsWith("eyJ")) headers.authorization = "Bearer " + KEY;
  else url.searchParams.set("api_key", KEY);
  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(url, { headers });
    } catch {
      if (attempt < 2) continue;
      fail(`Could not reach TMDB (${pathname}). Check the internet connection and run it again.`);
    }
    if (res.status === 429 && attempt < 4) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    break;
  }
  if (res.status === 401) fail("TMDB did not accept the key in .env. Check it was pasted whole.");
  if (!res.ok) fail(`TMDB answered ${res.status} for ${pathname}.`);
  return res.json();
}

/* ---------- The lists file ---------- */
const slugify = (s) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
// Names are compared without case, accents or punctuation.
const plain = (s) => slugify(s || "").replace(/-/g, " ");
// Typed apostrophes become proper ones.
const curly = (s) => s.replace(/'/g, "\u2019");
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function readLists() {
  let lists;
  try {
    lists = JSON.parse(await readFile(at("lists.json"), "utf8"));
  } catch (e) {
    fail("lists.json could not be read: " + e.message);
  }
  const problems = [];
  const slugs = new Set();
  if (!Array.isArray(lists) || !lists.length) fail("lists.json has no lists in it.");
  for (const list of lists) {
    const where = `"${list.title || "?"}"`;
    if (!list.title) problems.push("A list has no title.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(list.posted || "") || isNaN(Date.parse(list.posted)))
      problems.push(`${where}: "posted" must be a date like 2026-12-18.`);
    list.slug = list.slug || slugify(list.title || "");
    if (list.slug === "index") problems.push(`${where}: a list can't have the address /lists/index.`);
    if (!list.slug) problems.push(`${where}: no address could be made from the title.`);
    if (slugs.has(list.slug)) problems.push(`${where}: two lists share the address /lists/${list.slug}.`);
    slugs.add(list.slug);
    if (!Array.isArray(list.shows) || !list.shows.length) {
      problems.push(`${where}: no shows.`);
      continue;
    }
    for (const show of list.shows) {
      if (!show.title || !Number.isInteger(show.year) || !show.line)
        problems.push(`${where}: every show needs a title, a year (a number) and a line.`);
    }
    list.title = curly(list.title);
    list.featured = list.featured === true;
    for (const show of list.shows) {
      show.title = curly(String(show.title));
      show.line = curly(String(show.line));
    }
  }
  if (problems.length) fail("lists.json needs fixing:\n  " + problems.join("\n  "));
  // Newest first; lists posted the same day keep the file's order.
  return lists
    .map((list, i) => ({ list, i }))
    .sort((a, b) => b.list.posted.localeCompare(a.list.posted) || a.i - b.i)
    .map((x) => x.list);
}

/* ---------- Matching a show to TMDB ---------- */
const yearOf = (t) => Number((t.first_air_date || "").slice(0, 4)) || null;

async function match(show) {
  if (show.tmdb) {
    const t = await tmdb(`/tv/${show.tmdb}`);
    const same = plain(t.name) === plain(show.title) && yearOf(t) === show.year;
    return { t, note: same ? "set by id" : "SET BY ID, name or year differs: check" };
  }
  const found = await tmdb("/search/tv", { query: show.title, first_air_date_year: show.year });
  const exact = (found.results || []).filter(
    (t) => (plain(t.name) === plain(show.title) || plain(t.original_name) === plain(show.title)) && yearOf(t) === show.year
  );
  if (exact.length) {
    exact.sort((a, b) => b.popularity - a.popularity);
    return {
      t: exact[0],
      note: exact.length > 1 ? `${exact.length} shows share this name and year: took the best known, check` : "",
    };
  }
  // No exact match: list what TMDB does have under that name.
  const loose = await tmdb("/search/tv", { query: show.title });
  return {
    t: null,
    near: (loose.results || []).slice(0, 5).map((t) => `"${t.name}" (${yearOf(t) || "no year"}), id ${t.id}`),
  };
}

/* ---------- Where to watch ---------- */
// TMDB lists every plan and reseller as its own service ("Netflix
// Standard with Ads", "HBO Max Amazon Channel"). Fold them into the
// service a person would name, drop repeats, keep the first three.
function serviceName(raw) {
  let n = raw.trim().replace(/\s+(Amazon|Apple TV|Roku Premium) Channel$/i, "").trim();
  n = n.replace(/\s+(Standard |Basic |Essential |Premium )?with Ads?$/i, "").trim();
  if (/^Netflix\b/i.test(n)) return "Netflix";
  if (/^Paramount(\+| Plus)/i.test(n)) return "Paramount+";
  if (/^Peacock\b/i.test(n)) return "Peacock";
  if (/^Disney(\+| Plus)/i.test(n)) return "Disney+";
  if (/^Amazon Prime Video\b/i.test(n)) return "Prime Video";
  if (/^Apple TV( ?Plus|\+)$/i.test(n)) return "Apple TV+";
  if (/^Now TV\b/i.test(n)) return "NOW";
  if (/^Hulu\b/i.test(n)) return "Hulu";
  if (/^BritBox\b/i.test(n)) return "BritBox";
  // PBS Masterpiece is PBS to most people: say it once.
  if (/^PBS\b/i.test(n)) return "PBS";
  return n.replace(/ Plus$/, "+");
}
function services(providers, country) {
  const flat = (providers.results?.[country]?.flatrate || [])
    .slice()
    .sort((a, b) => a.display_priority - b.display_priority);
  // Left out: a cable company's on-demand, and local PBS stations'
  // own apps (PBS itself is listed).
  const skip = /^(Spectrum On Demand|Thirteen|WETA\+?)$/i;
  const names = [...new Set(flat.map((p) => serviceName(p.provider_name)).filter((n) => !skip.test(n)))];
  // Live TV bundles (fuboTV, Philo) are left out, unless a show is on
  // nothing else.
  const bundle = /^(fubo ?TV|Philo)$/i;
  const rest = names.filter((n) => !bundle.test(n));
  return (rest.length ? rest : names).slice(0, 3);
}
function watchLine(names) {
  if (!names.length) return "Not on a subscription service right now";
  const bold = names.map((n) => `<b>${esc(n)}</b>`);
  return "Watch on " + (bold.length > 1 ? bold.slice(0, -1).join(", ") + " or " + bold.at(-1) : bold[0]);
}

/* ---------- Page parts ---------- */
const CHEVRON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const SHARE_ICON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6"/></svg>';

const poster = (show, lazy) =>
  `<img class="po" src="/assets/lists/${show.id}.jpg" alt="" width="342" height="513"${lazy ? ' loading="lazy" decoding="async"' : ""} />`;

const countOf = (list) => `${list.shows.length} shows to watch next`;

const card = (list, lazy) =>
  `<a class="card" href="/lists/${list.slug}"><h2>If you loved ${esc(list.title)}</h2><p>${countOf(list)}</p><div class="fan">${list.shows
    .slice(0, 3)
    .map((s) => poster(s, lazy))
    .join("")}</div></a>`;

const jsonLd = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

function page({ title, description, address, image, ld, header, footer, main, bar = "" }) {
  const url = SITE + address;
  return `<!DOCTYPE html>
<!-- Written by scripts/build-lists.mjs from lists.json. Change those, not this file. -->
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#A99DF5" />
  <title>${esc(title)} · Seen</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${url}" />
  <meta property="og:site_name" content="Seen" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${SITE}${image}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${SITE}${image}" />
  <link rel="icon" type="image/png" href="/assets/icon.png" />
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png" />
  ${jsonLd(ld)}
  <!-- Where to watch: the US, or the UK for a device on UK time. -->
  <script>try{if(/^Europe\\/(London|Belfast|Jersey|Guernsey|Isle_of_Man)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone))document.documentElement.className="uk"}catch(e){}</script>
  <link rel="preload" href="/assets/manrope.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/site.css" />
  <link rel="stylesheet" href="/lists.css" />
</head>
<body class="lists" data-ios="${esc(IOS_URL)}" data-play="${esc(PLAY_URL)}">

  ${header}

  <main>
${main}
  </main>
${bar}
  ${footer}

  <div class="toast" id="toast" role="status"></div>
  <script src="/main.js" defer></script>
  <script src="/lists.js" defer></script>
  <!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "34b782bc89304c73b442aa24eff1fb86"}'></script><!-- End Cloudflare Web Analytics -->
</body>
</html>
`;
}

function indexPage(lists, parts) {
  const featured = lists.filter((l) => l.featured);
  const rest = lists.filter((l) => !l.featured);
  const main = `    <section class="hero"><div class="in"><h1>What to watch next</h1><p>Lists from our TikTok, with where to watch each show.</p></div></section>
    <div class="in">
      <div class="big">
        ${featured.map((l) => card(l, false)).join("\n        ")}
      </div>${
        rest.length
          ? `
      <section class="sec">
        <h2>More lists</h2>
        <div class="rows">
          ${rest.map((l) => `<a class="row" href="/lists/${l.slug}">If you loved ${esc(l.title)}${CHEVRON}</a>`).join("\n          ")}
        </div>
      </section>`
          : ""
      }
    </div>`;
  return page({
    title: "What to watch next",
    description: "Lists from our TikTok, with where to watch each show.",
    address: "/lists",
    image: "/assets/lists/og-lists.jpg",
    ld: {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "What to watch next",
      url: SITE + "/lists",
      itemListElement: lists.map((l, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: `If you loved ${l.title}, watch these next`,
        url: `${SITE}/lists/${l.slug}`,
      })),
    },
    // On a phone lists.js points "Get the app" at that phone's store.
    header: parts.header.replace('<a class="hbtn" ', '<a class="hbtn" data-store '),
    footer: parts.footer,
    main,
  });
}

function listPage(list, lists, parts) {
  const names = list.shows.map((s) => s.title);
  const other = lists.find((l) => l.featured && l !== list) || lists.find((l) => l !== list);
  const main = `    <section class="hero"><div class="in"><a class="back" href="/lists">${CHEVRON}All lists</a><h1>If you loved ${esc(list.title)}</h1><p>Watch these next.</p></div></section>
    <div class="in">
      <ol>
${list.shows
  .map(
    (s, i) => `        <li class="t">${poster(s, i > 1)}<div><h2>${esc(s.title)} <span class="yr">${s.year}</span></h2><p class="l">${esc(s.line)}</p>${COUNTRIES.map(
      (c) => `<p class="w" data-c="${c.code}">${watchLine(s.watch[c.code])}</p>`
    ).join("")}</div></li>`
  )
  .join("\n")}
      </ol>
      <p class="cr">${COUNTRIES.map((c) => `<span data-c="${c.code}">Where to watch is for ${c.name}, from JustWatch.</span>`).join("")}</p>
      <section class="end" id="get">
        <h2>${WORDS[USE].heading}</h2>
        <p>Seen keeps your watchlist and your place in every show. It\u2019s free.</p>
        <div class="st">
          <a href="${esc(IOS_URL)}"><img src="/assets/badge-app-store.svg" alt="Download on the App Store" width="156" height="52" loading="lazy" decoding="async" /></a>
          <a href="${esc(PLAY_URL)}"><img src="/assets/badge-google-play.png" alt="Get it on Google Play" width="175" height="52" loading="lazy" decoding="async" /></a>
        </div>
        <button class="pill out" type="button" data-share hidden>Send this list to a friend</button>
      </section>${
        other
          ? `
      <section class="sec">
        <h2>Another list you might like</h2>
        <div class="big">
          ${card(other, true)}
        </div>
      </section>`
          : ""
      }
    </div>`;
  const bar = `
  <div class="bar" id="bar"><div class="in"><a class="pill dark" href="#get" data-store>${WORDS[USE].bar}</a><button class="pill out" type="button" data-share hidden>${SHARE_ICON}Send</button></div></div>
`;
  return page({
    title: `If you loved ${list.title}, watch these next`,
    description: `${list.shows.length} shows to watch if you loved ${list.title}: ${names.slice(0, -1).join(", ")} and ${names.at(-1)}. With where to watch each one.`,
    address: `/lists/${list.slug}`,
    image: `/assets/lists/og-${list.slug}.jpg`,
    ld: {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `If you loved ${list.title}, watch these next`,
      url: `${SITE}/lists/${list.slug}`,
      datePublished: list.posted,
      numberOfItems: list.shows.length,
      itemListElement: list.shows.map((s, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "TVSeries",
          name: s.title,
          description: s.line,
          image: `${SITE}/assets/lists/${s.id}.jpg`,
          sameAs: `https://www.themoviedb.org/tv/${s.id}`,
        },
      })),
    },
    // No "Get the app" in the header here: the bar carries it.
    header: parts.header.replace(/\s*<a class="hbtn"[^>]*>[^<]*<\/a>/, ""),
    footer: parts.footer,
    main,
    bar,
  });
}

/* ---------- Preview images ---------- */
// One 1200x630 picture per page: the heading over a row of posters.
// Chrome draws it from a small page; sips turns the PNG into a JPEG.
async function previewImage({ heading, sub, posterIds, out, wordmark, tmp }) {
  const file = (p) => pathToFileURL(at(p)).href;
  const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Manrope;font-weight:200 800;src:url(${file("assets/manrope.woff2")}) format("woff2")}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;overflow:hidden;background:#A99DF5;color:#0B0D26;font-family:Manrope,sans-serif;padding:52px 60px 0;position:relative}
.wm{position:absolute;right:60px;top:56px;width:150px;color:#0B0D26}.wm svg{display:block;width:100%;height:auto}
h1{font-size:${heading.length > 24 ? 66 : 78}px;line-height:1.03;letter-spacing:-.035em;font-weight:800;max-width:860px}
p{font-size:32px;font-weight:500;color:#2E2958;margin-top:14px}
.row{position:absolute;left:60px;right:60px;top:318px;display:flex;justify-content:space-between}
.row img{width:${posterIds.length > 4 ? 204 : 228}px;aspect-ratio:2/3;object-fit:cover;border-radius:16px;box-shadow:0 14px 34px rgba(11,13,38,.28)}
</style><div class="wm">${wordmark}</div><h1>${esc(heading)}</h1><p>${esc(sub)}</p><div class="row">${posterIds
    .map((id) => `<img src="${file(`assets/lists/${id}.jpg`)}">`)
    .join("")}</div>`;
  const page = path.join(tmp, "og.html");
  const png = path.join(tmp, "og.png");
  await writeFile(page, html);
  await run(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--window-size=1200,630",
    "--virtual-time-budget=4000",
    "--allow-file-access-from-files",
    `--user-data-dir=${path.join(tmp, "chrome")}`,
    `--screenshot=${png}`,
    pathToFileURL(page).href,
  ]);
  await run("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "82", png, "--out", out]);
}

/* ---------- Build ---------- */
KEY = await readKey();
const lists = await readLists();

// 1. Match every show, then show the matches.
console.log("\nMatching shows to TMDB by name and year\n");
const misses = [];
for (const list of lists) {
  const results = await Promise.all(list.shows.map(match));
  console.log(`If you loved ${list.title}  (/lists/${list.slug}, posted ${list.posted}${list.featured ? ", featured" : ""})`);
  list.shows.forEach((show, i) => {
    const r = results[i];
    const asked = `${show.title} (${show.year})`.padEnd(32);
    if (!r.t) {
      misses.push(`${list.title}: ${show.title} (${show.year})`);
      console.log(`  ${i + 1}. ${asked} NO MATCH. TMDB has: ${r.near.join("; ") || "nothing by that name"}`);
      return;
    }
    if (!r.t.poster_path) misses.push(`${list.title}: ${show.title} has no poster on TMDB`);
    show.id = r.t.id;
    show.posterPath = r.t.poster_path;
    console.log(`  ${i + 1}. ${asked} = "${r.t.name}", first aired ${r.t.first_air_date}, TMDB id ${r.t.id}${r.note ? "  [" + r.note + "]" : ""}`);
  });
  console.log("");
}
if (misses.length) {
  fail(
    "Nothing was written. These need fixing in lists.json:\n  " +
      misses.join("\n  ") +
      '\n\nFix the title or year, or pin the show by adding its TMDB id, like "tmdb": 1234.'
  );
}

// 2. Where to watch, and posters.
console.log("Where to watch on subscription (TMDB's names in brackets when they differ)\n");
await mkdir(at("assets/lists"), { recursive: true });
const shows = lists.flatMap((l) => l.shows);
const fetched = new Map();
for (const list of lists) {
  await Promise.all(
    list.shows.map(async (show) => {
      const providers = await tmdb(`/tv/${show.id}/watch/providers`);
      show.watch = Object.fromEntries(COUNTRIES.map((c) => [c.code, services(providers, c.code)]));
      show.raw = Object.fromEntries(
        COUNTRIES.map((c) => [c.code, (providers.results?.[c.code]?.flatrate || []).map((p) => p.provider_name.trim())])
      );
      if (!fetched.has(show.id)) {
        fetched.set(show.id, true);
        const res = await fetch(`https://image.tmdb.org/t/p/w342${show.posterPath}`);
        if (!res.ok) fail(`Could not download the poster for ${show.title} (${res.status}).`);
        await writeFile(at(`assets/lists/${show.id}.jpg`), Buffer.from(await res.arrayBuffer()));
      }
    })
  );
  console.log(`If you loved ${list.title}`);
  for (const show of list.shows) {
    const part = (c) => {
      const shown = show.watch[c].join(", ") || "none";
      const raw = show.raw[c].join(", ");
      return `${c === "GB" ? "UK" : c}: ${shown}${raw && raw !== shown ? ` (${raw})` : ""}`;
    };
    console.log(`  ${show.title.padEnd(26)} ${part("US")}  |  ${part("GB")}`);
  }
  console.log("");
}

// 3. Pages.
const template = await readFile(at("faq.html"), "utf8");
const parts = {
  header: template.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0],
  footer: template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0],
};
if (!parts.header || !parts.footer) fail("Could not find the site header and footer in faq.html.");

// The front page is written twice, so seenrecs.com/lists and
// seenrecs.com/lists/ both show it. Its own address stays /lists.
const front = indexPage(lists, parts);
const pages = [["lists.html", front], ["lists/index.html", front], ...lists.map((l) => [`lists/${l.slug}.html`, listPage(l, lists, parts)])];
for (const [, html] of pages) {
  // One word the pages must never use.
  if (new RegExp("algo" + "rithm", "i").test(html)) fail("A page contains the word the site never uses. Nothing was written.");
}
await mkdir(at("lists"), { recursive: true });
for (const [file, html] of pages) await writeFile(at(file), html);

// 4. Preview images.
if (!existsSync(CHROME)) fail("Google Chrome is needed to draw the preview images, and was not found in Applications.");
const tmp = await mkdtemp(path.join(tmpdir(), "seen-lists-"));
const wordmark = parts.header.match(/<svg[\s\S]*?<\/svg>/)[0];
const featured = lists.filter((l) => l.featured);
const frontPosters = [...new Set((featured.length ? featured : lists).flatMap((l) => l.shows.slice(0, 3).map((s) => s.id)))].slice(0, 5);
await previewImage({
  heading: "What to watch next",
  sub: "Lists from our TikTok",
  posterIds: frontPosters,
  out: at("assets/lists/og-lists.jpg"),
  wordmark,
  tmp,
});
for (const list of lists) {
  await previewImage({
    heading: `If you loved ${list.title}`,
    sub: countOf(list),
    posterIds: list.shows.slice(0, 5).map((s) => s.id),
    out: at(`assets/lists/og-${list.slug}.jpg`),
    wordmark,
    tmp,
  });
}
await rm(tmp, { recursive: true, force: true });

// 5. Clear out pages and pictures of lists that are no longer in the file.
const keepPages = new Set(["index.html", ...lists.map((l) => `${l.slug}.html`)]);
for (const f of await readdir(at("lists"))) {
  if (f.endsWith(".html") && !keepPages.has(f)) {
    await rm(at("lists", f));
    console.log(`Removed lists/${f} (not in lists.json any more)`);
  }
}
const keepPictures = new Set([...shows.map((s) => `${s.id}.jpg`), "og-lists.jpg", ...lists.map((l) => `og-${l.slug}.jpg`)]);
for (const f of await readdir(at("assets/lists"))) {
  if (f.endsWith(".jpg") && !keepPictures.has(f)) await rm(at("assets/lists", f));
}

// 6. Sitemap: replace the lists entries, leave the rest alone.
const entry = (address) => `  <url>\n    <loc>${SITE}${address}</loc>\n  </url>\n`;
let sitemap = await readFile(at("sitemap.xml"), "utf8");
sitemap = sitemap.replace(/  <url>\s*<loc>https:\/\/seenrecs\.com\/lists[^<]*<\/loc>\s*<\/url>\n/g, "");
sitemap = sitemap.replace("</urlset>", entry("/lists") + lists.map((l) => entry(`/lists/${l.slug}`)).join("") + "</urlset>");
await writeFile(at("sitemap.xml"), sitemap);

console.log(`Wrote lists.html and ${lists.length} list pages, ${fetched.size} posters, ${lists.length + 1} preview images, and the sitemap.`);
console.log("Look at them with: node scripts/serve.mjs\n");
