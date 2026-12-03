// STORE (3 Dec 2026): the research collector — counts a product's active ads in the Meta Ad Library
// across EVERY seller, by its generic phrase, with no Claude run and no tokens.
// The agent then reads one short brain note instead of whole pages. Read-only: it opens public
// Ad Library search pages, scrolls and reads text; it never clicks an ad, logs in or types anywhere.
// Trendyol is NOT collected here: it blocks automated browsers (Cloudflare) and we do not get round that;
// the agent reads it in the owner's own Chrome as before.
//
//   node research.mjs ads "mouth tape" "tongue retainer" …     one search per phrase, exact phrase, country ALL
//   node research.mjs ads --file phrases.txt                    one phrase per line ("phrase | sheet product" to label it)
//   options: --country US|GB|TR|ALL (default ALL) · --broad (all words, not the exact phrase) · --cards 60 · --show (visible window)
//
// Writes <brain>/40-Marketing/product-research/ad-library-counts-<date>[-n].md (what the agents read, ≤ 5 phrases a note)
// and data/research/ads-<date>.json (every card read, for checking a number by hand).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const MAX_PHRASES = 30, NOTE_ROWS = 5; // STORE (3 Dec 2026): 5, not 8, now that each top seller carries its store

export function adsUrl(phrase, { country = 'ALL', broad = false } = {}) {
  const q = broad ? phrase : `"${phrase}"`;
  return 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=' + encodeURIComponent(country) +
    '&media_type=all&search_type=' + (broad ? 'keyword_unordered' : 'keyword_exact_phrase') + '&q=' + encodeURIComponent(q);
}

const clean = s => String(s).replace(/[​‌‍﻿]/g, '').trim();
function toNumber(n, unit) {
  const v = parseFloat(String(n).replace(/,/g, ''));
  return Math.round(v * ({ K: 1e3, M: 1e6 }[String(unit || '').toUpperCase()] || 1));
}
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Parse the text of one Ad Library results page. Pure: the check runs it on a fixture. */
export function parseAdLibrary(text, now = new Date()) {
  const t = String(text || '');
  const out = { total: null, status: 'ok', cards: 0, ads: 0, advertisers: [], oldest: null, months: null, over60days: 0 };
  const m = t.match(/~?\s*([\d.,]+)\s*([KM])?\s+results?\b/i);
  if (m) out.total = toNumber(m[1], m[2]);
  else if (/No ads match your search|no results/i.test(t)) out.total = 0;
  const blocks = t.split(/Library ID:\s*/).slice(1);
  if (out.total === null && !blocks.length) out.status = /log in|log into facebook|you must log in/i.test(t) && !/Ad Library report/.test(t) ? 'login' : 'unread';
  const by = new Map(); let oldest = null;
  for (const b of blocks) {
    const lines = b.split('\n').map(clean).filter(Boolean);
    const sm = b.match(/Started running on\s+([^\n]+)/); let start = null;
    if (sm) { const d = new Date(Date.parse(sm[1].split(/\s+[-–]\s+/)[0].trim())); if (!isNaN(d)) start = d; }
    const cm = b.match(/(\d+)\s+ads use this creative and text/); const copies = cm ? +cm[1] : 1;
    const si = lines.indexOf('Sponsored'); const name = si > 0 ? lines[si - 1] : '(unknown)';
    const dom = lines.slice(Math.max(si, 0)).find(l => /^[A-Z0-9][A-Z0-9-]*(\.[A-Z0-9-]+)*\.[A-Z]{2,}(\/\S*)?$/.test(l));
    out.cards++; out.ads += copies;
    if (start && (now - start) / 864e5 >= 60) out.over60days++;
    const a = by.get(name) || { name, ads: 0, domain: dom ? dom.toLowerCase() : '', oldest: null };
    a.ads += copies; if (!a.domain && dom) a.domain = dom.toLowerCase();
    if (start && (!a.oldest || start < a.oldest)) a.oldest = start;
    if (start && (!oldest || start < oldest)) oldest = start;
    by.set(name, a);
  }
  out.advertisers = [...by.values()].sort((a, b) => b.ads - a.ads).map(a => ({ ...a, oldest: a.oldest ? iso(a.oldest) : null }));
  if (oldest) { out.oldest = iso(oldest); out.months = Math.floor((now - oldest) / (864e5 * 30.44)); }
  return out;
}

/** The brain note: one short line per phrase, so an agent reads it whole (notes are cut at 1,800 characters). */
export function noteText(rows, { date, country = 'ALL', broad = false, part = 0, parts = 1 } = {}) {
  const head = `# Ad Library counts, ${date}${parts > 1 ? ` (part ${part} of ${parts})` : ''}\n` +
    `By research.mjs (no AI): active ads, country ${country}, ${broad ? 'all words' : 'exact phrase'}, all sellers. ` +
    'Total = the page\'s "~N results" (any ad using the phrase: rough). Read = cards scrolled; sellers, top sellers (ads, store) and oldest start are from those cards. ' +
    `Link (column K) = ${adsUrl('PHRASE', { country, broad }).replace(/PHRASE/, '<phrase, spaces as %20>')}\n\n` +
    '| Phrase (product) | Total | Read | Sellers | Top sellers (ads, store) | Oldest |\n|---|---|---|---|---|---|\n';
  const host = d => String(d || '').replace(/^www\./, '').split('/')[0].slice(0, 22);
  const line = r => {
    const name = `${r.phrase}${r.label ? ` (${r.label.slice(0, 20)})` : ''}`;
    if (r.error || r.status !== 'ok') return `| ${name} | not read: ${String(r.error || r.status).slice(0, 40)} | | | | |`;
    // STORE (3 Dec 2026): the store each top seller sends buyers to, so the "Which base store" rule needs no guessing or web search
    const top = r.advertisers.slice(0, 3).map(a => `${a.name.slice(0, 16)} ${a.ads}${a.domain ? ` (${host(a.domain)})` : ''}`).join('; ');
    return `| ${name} | ${r.total ?? '?'} | ${r.cards} | ${r.advertisers.length} | ${top} | ${r.oldest || ''} |`;
  };
  return head + rows.map(line).join('\n') + '\n';
}

function parseArgs(argv) {
  const o = { cmd: argv[0], phrases: [], country: 'ALL', broad: false, cards: 60, show: false, problems: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--country') o.country = String(argv[++i] || 'ALL').toUpperCase();
    else if (a === '--broad') o.broad = true;
    else if (a === '--show') o.show = true;
    else if (a === '--cards') o.cards = Math.max(10, Math.min(200, +argv[++i] || 60));
    else if (a === '--file') {
      const f = argv[++i];
      try { for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) if (l.trim() && !l.trim().startsWith('#')) o.phrases.push(l.trim()); }
      catch { o.problems.push(`The phrase file ${f} could not be read.`); }
    } else o.phrases.push(a);
  }
  o.phrases = o.phrases.map(p => { const [phrase, label] = p.split('|').map(s => s.trim()); return { phrase: phrase.replace(/^"|"$/g, ''), label: label || '' }; }).filter(p => p.phrase);
  if (o.phrases.length > MAX_PHRASES) { o.problems.push(`${o.phrases.length} phrases given; only the first ${MAX_PHRASES} are read (one run stays small and polite).`); o.phrases = o.phrases.slice(0, MAX_PHRASES); }
  return o;
}

async function readPhrase(page, p, o) {
  const url = adsUrl(p.phrase, o);
  const row = { ...p, url };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(5000);
    let last = -1;
    for (let i = 0; i < 12; i++) { // scroll until enough cards are loaded or nothing new comes
      const n = await page.evaluate(() => (document.body.innerText.match(/Library ID:/g) || []).length);
      if (n >= o.cards || n === last) break;
      last = n; await page.mouse.wheel(0, 5000); await page.waitForTimeout(2200);
    }
    Object.assign(row, parseAdLibrary(await page.evaluate(() => document.body.innerText)));
  } catch (e) { row.error = String(e.message || e).split('\n')[0].slice(0, 120); row.status = 'error'; }
  return row;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.cmd !== 'ads' || !o.phrases.length) {
    console.log('Usage: node research.mjs ads "mouth tape" "tongue retainer" …  (or --file phrases.txt)\n       options: --country ALL|US|GB|TR · --broad · --cards 60 · --show');
    process.exit(o.cmd === 'ads' ? 1 : 0);
  }
  let chromium; try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core is not installed: run npm install.'); process.exit(1); }
  const { loadConfig } = await import('./config.mjs');
  const brain = loadConfig().brainPath;
  const date = iso(new Date());
  for (const p of o.problems) console.warn('⚠ ' + p);
  let browser;
  try { browser = await chromium.launch({ channel: 'chrome', headless: !o.show }); }
  catch { try { browser = await chromium.launch({ headless: !o.show }); } catch (e) { console.error('No Chrome found for the collector: ' + e.message.split('\n')[0]); process.exit(1); } }
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } }); // a fresh, logged-out window: never the owner's profile
  const page = await ctx.newPage();
  const rows = [];
  for (const [i, p] of o.phrases.entries()) {
    const r = await readPhrase(page, p, o); rows.push(r);
    console.log(r.status === 'ok' ? `✓ ${p.phrase}: ~${r.total ?? '?'} results · ${r.cards} cards read · ${r.advertisers.length} sellers · oldest ${r.oldest || '—'}`
      : `✗ ${p.phrase}: not read (${r.error || r.status})`);
    if (i < o.phrases.length - 1) await page.waitForTimeout(3000 + Math.random() * 2000); // polite pace
  }
  await browser.close();
  // run detail for checking by hand
  const dataDir = path.join(ROOT, 'data', 'research'); fs.mkdirSync(dataDir, { recursive: true });
  const jsonFile = path.join(dataDir, `ads-${date}.json`);
  const prev = fs.existsSync(jsonFile) ? JSON.parse(fs.readFileSync(jsonFile, 'utf8')) : [];
  fs.writeFileSync(jsonFile, JSON.stringify([...prev, { at: new Date().toISOString(), country: o.country, broad: o.broad, rows }], null, 1));
  // the notes the agents read
  const dir = path.join(brain, '40-Marketing', 'product-research'); fs.mkdirSync(dir, { recursive: true });
  const parts = Math.ceil(rows.length / NOTE_ROWS); const written = [];
  for (let k = 0; k < parts; k++) {
    const base = `ad-library-counts-${date}${parts > 1 ? `-${k + 1}` : ''}`;
    let file = path.join(dir, base + '.md'); for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${base}-run${n}.md`); // never overwrite an earlier run
    fs.writeFileSync(file, noteText(rows.slice(k * NOTE_ROWS, (k + 1) * NOTE_ROWS), { date, country: o.country, broad: o.broad, part: k + 1, parts }));
    written.push(file);
  }
  const bad = rows.filter(r => r.status !== 'ok').length;
  console.log(`\nNote${written.length > 1 ? 's' : ''} for the agents: ${written.map(f => path.relative(ROOT, f)).join(', ')}\nEvery card read: ${path.relative(ROOT, jsonFile)}` +
    (bad ? `\n⚠ ${bad} phrase${bad > 1 ? 's' : ''} not read; the agent falls back to Chrome for ${bad > 1 ? 'those' : 'that one'}.` : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
