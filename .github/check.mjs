// Checks the site before it goes live. Run: node .github/check.mjs (needs playwright-core and axe-core)
import {readFileSync, statSync, existsSync, readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const problems = [], site = 'https://primarynav.github.io/primarynav/';
const url = f => pathToFileURL(f).href;
const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {channel: 'chrome'});
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

for (const width of [1440, 390]) {
  const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce'});
  page.on('pageerror', e => problems.push(`Script error at ${width}px: ${e.message}`));
  await page.goto(url('index.html'));
  const scan = async state => {
    const {violations} = await page.evaluate(() => axe.run());
    for (const v of violations) problems.push(`Accessibility at ${width}px, ${state}: ${v.help} (${v.nodes.map(n => n.target).join(', ')})`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) problems.push(`Page is ${over}px too wide at ${width}px, ${state}`);
  };
  await page.evaluate(axe);
  await scan('archive closed');
  await page.click('#older');
  await scan('archive open');
  await page.click('.shot');
  await scan('sample viewer open');

  if (width === 1440) {
    const found = await page.evaluate(() => ({
      images: [...document.querySelectorAll('img[src]:not(#zoom img)')].map(i => ({src: i.getAttribute('src'), ok: !!((i.alt || i.closest('.logo')) && i.width && i.getAttribute('width') && i.getAttribute('height'))})),
      files: [...document.querySelectorAll('link[href],a[download],meta[property="og:image"]')].map(e => e.getAttribute('href') ?? e.content),
      anchors: [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')).filter(h => !document.getElementById(h.slice(1)))
    }));
    for (const a of found.anchors) problems.push(`Link goes nowhere: ${a}`);
    for (const i of found.images) if (!i.ok) problems.push(`Image needs alt text, width and height: ${i.src}`);
    for (const f of [...found.images.map(i => i.src), ...found.files.filter(f => !f.startsWith('data:')).map(f => f.replace(site, '') || 'index.html')])
      if (!existsSync(f)) problems.push(`File is missing: ${f}`);
  }
  await page.close();
}
await browser.close();
for (const f of readdirSync('img')) if (statSync('img/' + f).size > 200 * 1024) problems.push(`Image is over 200 KB: ${f}`);

console.log(problems.length ? problems.join('\n') : 'All checks passed');
process.exit(problems.length ? 1 : 0);
