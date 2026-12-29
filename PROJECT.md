# Seen website — project journal

One-page marketing site for **Seen** at **seenrecs.com**. Its job: turn a visitor
into an iOS download, or capture an email if they're on Android. Most traffic
arrives from tapped links (Instagram @seen.recs, TikTok, YouTube Shorts, the App
Store listing), so the page is short and points hard at the download. The two
PRDs in the repo root (`seen-website-prd.md`, `seen-hero-animation-prd.md`) are
the original spec.

## Stack and structure

Plain static site — HTML, CSS, vanilla JS, no framework, no build step. The home
page and the shared header and footer use Manrope, served from the site
(`assets/manrope.woff2`, variable 200 to 800). The guide pages, `/r/`, `/i/` and
`/verified/` still load Bricolage Grotesque and Manrope from Google Fonts.

```
index.html    the home page (v2, 2026-12-05): hero, strip, the five-step story
              with its stage, extras, call to action. All SEO/OG/JSON-LD tags
              in <head>.
site.css      the header and footer, on every page that has them (home, guide
              and legal pages), plus the Manrope @font-face. Self-contained.
home.css      everything else on the home page.
main.js       the wordmark's eyes (every page with the header) and the home
              page's story: which step is on, and the swipe-and-match sequence.
styles.css    the V2 navy tokens, buttons and base styles for the guide pages,
              /r/, /i/ and /verified/. The home page does not load it.
guides.css    the guide pages' layout, on top of styles.css.
assets/       home page images (app-*.webp, rec-card-*, avatar-*, still-*,
              poster-*, each WebP with a JPEG or PNG fallback), the official
              store badges (badge-app-store.svg, badge-google-play.png),
              manrope.woff2, icon.png + favicon-32 / apple-touch-icon,
              og-image.png (1200x630), google-g.png (the /r/ and /i/ buttons),
              tmdb-logo.svg, wordwitheyes.svg (the wordmark's source of record;
              pages inline it so the irises can move).
verified/     where the app's "confirm your email" link lands (2026-12-04; the
              app's emailRedirectTo, and listed in Supabase Auth's Redirect
              URLs). On a phone it passes Supabase's parameters straight on to
              seen://auth/callback, with an "Open Seen" button as the fallback;
              on a computer it says "Email confirmed. Open Seen on your phone
              and sign in."; with ?error= it says the link has expired. Not
              indexed, no analytics (the address carries a sign-in code), and
              not in the app-link files, so it always opens in the browser.
CNAME         seenrecs.com (GitHub Pages custom domain)
robots.txt    allow all, points at sitemap.xml
sitemap.xml   the home page plus /privacy, /terms, /support and /delete-account
privacy.html, terms.html, support.html, delete-account.html
              the policy and help pages (self-contained, inline styles; served
              at their clean addresses, see Hosting below).
```

## Hosting and domain

- GitHub Pages, served from this repo. Custom domain **seenrecs.com** via the
  `CNAME` file; HTTPS enforced in the Pages settings.
- DNS: apex A records to GitHub Pages' four IPs (185.199.108.153 / .109. / .110. /
  .111.), plus a `www` CNAME to the GitHub Pages host.
- **Privacy, Terms, Support and Delete account live here**, as `privacy.html`,
  `terms.html`, `support.html` and `delete-account.html` at the repo root.
  GitHub Pages serves each at its clean address: seenrecs.com/privacy, /terms,
  /support and /delete-account. Keep those addresses stable: the app's sign-in
  screen links to /privacy and /terms, and App Store Connect and Google Play
  (privacy policy, support and account deletion URLs) point here too. They
  moved from the app repo's GitHub Pages in October 2026, when that repo went
  private.

## External setup

**Supabase waitlist** (project ref `xhzrsdgrgimlrdnyzidr`, same project as the app):

- Table `public.waitlist` (id uuid, email text unique, source text, created_at).
- RLS: anonymous **INSERT only** — no SELECT for anon, so the list can't be read
  from the client. Reads/exports happen in the dashboard.
- The client POSTs to `/rest/v1/waitlist` with the **public anon key** (shipped in
  `main.js`, safe by design) in both `apikey` and `Authorization` headers, and
  `Prefer: return=minimal` — required, because reading the inserted row back
  would hit the missing SELECT policy and error.
- Client behavior: email trimmed + lowercased, format-validated, 409 (already
  signed up) treated as success, hidden honeypot field drops bots silently.

**Email**: `hello@seenrecs.com` is domain-email forwarding (footer contact link).

## The home page

Built from the approved prototype (`docs/homepage-redesign-v2.html`, kept out of
git: it embeds every image and would be published).

- **The story.** Five steps of text scroll past one stage. `main.js` picks the
  step nearest the reading line (the middle of the screen; three quarters down
  at 820px and under, where the stage is pinned across the top half), marks it
  `.on` and writes its number to the stage's `data-s`. Every state of the stage
  is CSS keyed on `data-s`; only step five (the swipe deck, the match and its
  popcorn) is scripted, with the Web Animations API.
- **Without JavaScript** the `no-js` class stays on `<html>`: every step reads
  at full strength and the stage rests on step one. All text and both store
  badges are plain HTML.
- **Reduced motion**: no transitions, the eyes don't wander, and step five
  shows the match straight away.
- **The eyes** follow the pointer and, left alone for 2.5s, wander. Each page
  inlines the wordmark once per place it appears, with its own gradient ids.
- **Images** come from the App Store captures
  (`seen-reels/out/appstore-1.4.0/raw/pm-v2/`: screens, the rec card and the
  posters are crops of them), the app's demo avatars (`seen/src/demo/avatars`)
  and the app icon. Sized for 2x, lazy-loaded below the hero. A current browser
  downloads about 400 KB for the whole page.
- **Store badges** are Apple's and Google's own files, unmodified (Google's PNG
  has its transparent margin cropped). 56px tall, 48px on phones, with the
  quarter-height clear space both ask for.
- **On phones the story has bottom padding the height of the stage.** The stage
  hangs below a zero-height sticky wrapper; without the padding it leaves on
  top of the next section and hides its heading.

## The lists pages

`/lists` and one page per list (`/lists/from`), for links from TikTok. Built
from the approved prototype (`docs/lists-page-prototype.html`, kept out of git).

- **`lists.json` is the only file to edit.** Each list has a title (the show
  people loved), the date it was posted, `"featured": true` for a big card, and
  its shows: title, year and the slide's line. Newest first on the page.
- **`node scripts/build-lists.mjs` writes everything**: `lists.html`,
  `lists/<list>.html`, posters and preview images in `assets/lists/`, and the
  lists entries in `sitemap.xml`. Those files are written by the script; don't
  edit them by hand. It prints each show's TMDB match (same name and year, or
  nothing is written) and where it streams.
- **The TMDB key** lives in `.env` (`TMDB_ACCESS_TOKEN=`), which is in
  `.gitignore`. It is only sent to TMDB.
- **Where to watch** is subscription services only, for the US and the UK, both
  written into the page. The UK shows when the device's clock is on UK time
  (GitHub Pages can't tell us the visitor's country). Run the build again to
  refresh it: about once a month, and whenever a list is added.
  Live TV bundles (fuboTV, Philo) are left out unless a show is on nothing
  else, and PBS is named once.
- **The words that ask people to get the app** are at the top of the script
  (`WORDS`). The app can't receive a list yet, so they don't say "save". When
  it can, change `USE` to `"save"` and build again.
- **`/lists/`** (with the slash) shows the same page as `/lists`: the script
  writes it a second time as `lists/index.html`.
- **Header and footer** are copied from `faq.html` at build time, so a change
  to the site's header or footer reaches the lists on the next build.
- **Store links** carry the campaign `tiktok-lists` (`ct=` for the App Store,
  `utm_campaign=` for Google Play).
- `node scripts/serve.mjs` shows the site on this Mac and on a phone on the
  same Wi-Fi, with the clean addresses.

## Key decisions and why

- **V2 navy brand system** (2026-08-09), replacing the plum-on-cream V1; since
  the v2 home page it is the look of the guide pages, `/r/`, `/i/` and
  `/verified/` only. Tokens in
  `styles.css` (`--ground #0B0D26`, `--surface #151838`, `--accent #9D8DF0`,
  `--text #E6E6E6`) are lifted **verbatim** from the app's `paletteV2` in
  `seen/src/theme/theme.ts`. Don't tune them here in isolation — the whole point
  is that the site and the app are one surface. The old cream/terracotta look was
  already rejected as the generic AI-default aesthetic; don't drift back to it.
- **White on the lavender accent is only 2.80:1** — filled accent elements take
  dark `--on-accent` ink, never white. `--pupil` exists for the same reason: the
  wordmark's letterforms carry the accent but its pupils must stay ground-dark,
  or the eyes go purple (the app hit this too — see `animated-logo.tsx`).
- **White download buttons** on the guide pages, `/r/` and `/i/` (the home page
  uses the official badges). Both are live store links (Play listing:
  com.paultaylor.seen).
- **Hairlines, not shadows, do the separating.** On navy a dark drop-shadow is
  invisible, and the `--ground`→`--surface` step is deliberately subtle (1.11:1,
  matching the app). So the "Why" band takes `border-block`, posters and
  screenshots take a 1px `--line` frame (mirroring the app's `posterFrame`), and
  the screenshot glow is lavender-tinted rather than black.
- **Real content over placeholders**: real friend avatars and show posters in
  the hero rec cards, real app screenshots. Poster art is TMDB-sourced, hence
  the required TMDB attribution + logo in the footer (the line "This product
  uses the TMDB API but is not endorsed or certified by TMDB").
- **Buttons never gated behind animation**: strapline and both CTAs are static
  HTML, visible from the first frame; the animation is decorative on top.
- Eyes rest **looking left** (the app icon's pose) — the exported SVG's natural
  state, so no-JS/reduced-motion render it for free.

## Gotchas

- GitHub Pages + browser caching: after a push, always **hard-refresh
  (Cmd+Shift+R)** before concluding something didn't deploy.
- The form only collects. Nobody gets an email until you send one.
- The wordmark SVG is inlined wherever it appears (the irises must be DOM nodes
  to move); `assets/wordwitheyes.svg` is the source of record for the *shapes*.
  If it's ever re-exported, re-inline it and keep `class="iris"` on the two
  iris groups, `fill="currentColor"` on the letterforms and the two `e`-slot
  rects (the link sets the colour: ink in the header, lavender in the footer),
  `#0B0D26` pupils, and a different gradient id for each copy on a page. The
  `#D9D9D9` sclerae and the gold iris gradient are unchanged. `/verified/`
  inlines its own copy with the navy tokens.

## Open loose ends

- TMDB logo colour: currently the official green-blue gradient; decide whether
  the monochrome black version reads better in the footer.
- JSON-LD: no `offers` block — add `price: 0` if we want "Free" in rich results.
- Confirm `hello@seenrecs.com` forwarding actually works end-to-end.
- At real launch: add the App Store link + site URL to social bios, and start
  pointing the reels at seenrecs.com.
- Analytics still unpicked (needs outbound-click tracking on the App Store
  button — page-view-to-download is the metric that matters).
