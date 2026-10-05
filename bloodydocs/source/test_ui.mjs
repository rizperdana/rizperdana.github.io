// Browser test for BloodyDocs tool hub + each tool workspace (puppeteer-core + local Chromium).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire('/home/anon/.npm-global/lib/node_modules/');
const puppeteer = require('puppeteer-core');

const CHROME = '/home/anon/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome';
const URL = process.env.BLOODYDOCS_URL || 'http://127.0.0.1:8787/';
const CV = '/home/anon/Documents/Rizki_Perdana_CV (11).pdf';
const PNG = '/tmp/bloodtest/test.png';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

async function gotoHome() {
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(() => document.getElementById('engine-chip')?.dataset.state === 'ready', { timeout: 60000 });
}
async function openTool(id) {
  await page.evaluate((tid) => { location.hash = `#/tool/${tid}`; }, id);
  await page.waitForFunction((tid) => document.getElementById('tool-title').textContent.length > 0 && location.hash.endsWith(tid), { timeout: 5000 }, id);
}
async function upload(files, waitCards) {
  await (await page.$('#file-input')).uploadFile(...files);
  if (waitCards) await page.waitForFunction((n) => document.querySelectorAll('#page-strip .page-card').length >= n, { timeout: 30000 }, waitCards);
}
async function runTool() {
  await page.click('#btn-run');
  await page.waitForFunction(() => !document.getElementById('result').hidden, { timeout: 30000 });
}
async function download(sel, out) {
  const href = await page.$eval(sel, (a) => a.href);
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u); const buf = new Uint8Array(await r.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, href);
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  await page.screenshot({ path: '/tmp/bloodtest/ui-tool-result.png' });
}
const facts = () => page.$eval('#result-facts', (e) => e.textContent.replace(/\s+/g, ' ').trim());

await gotoHome();
const cards = await page.$$eval('.tool-card .tool-name', (els) => els.map((e) => e.textContent));
console.log('tools:', cards.length, cards.join(', '));
await page.screenshot({ path: '/tmp/bloodtest/ui-home.png' });

// merge: PDF + PNG → one PDF
await openTool('merge');
await upload([CV, PNG], 3);
console.log('merge summary:', await page.$eval('#sources-summary', (e) => e.textContent));
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_merge.pdf');
console.log('merge:', await page.$eval('#result-name', (e) => e.textContent), await facts());

// split: every page → zip
await page.click('#btn-clear');
await openTool('split');
await upload([CV], 2);
await page.click('#btn-run');
await page.waitForFunction(() => document.getElementById('result-name').textContent.includes('.zip'), { timeout: 30000 });
await download('#result-download', '/tmp/bloodtest/tool_split.zip');
console.log('split:', await page.$eval('#result-name', (e) => e.textContent), await facts());

// split: ranges 2-3
await page.click('input[name="splitmode"][value="ranges"]');
await page.$eval('#split-ranges', (e) => { e.value = '2-3'; });
await page.click('#btn-run');
await page.waitForFunction(() => !document.getElementById('result').hidden, { timeout: 30000 });
await sleep(100);
await download('#result-download', '/tmp/bloodtest/tool_split_ranges.zip');
console.log('split ranges:', await page.$eval('#result-name', (e) => e.textContent), await facts());

// compress
await openTool('compress');
await upload([CV], 2);
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_compress.pdf');
console.log('compress:', await facts());

// rotate: rotate all right, save
await openTool('rotate');
await upload([CV], 2);
await page.click('#btn-rot-all');
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_rotate.pdf');
console.log('rotate:', await facts());

// crop
await openTool('crop');
await upload([CV], 2);
await page.$eval('#m-top', (e) => { e.value = '40'; });
await page.$eval('#m-bottom', (e) => { e.value = '40'; });
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_crop.pdf');
console.log('crop:', await facts());

// resize custom
await openTool('resize');
await upload([CV], 2);
await page.click('input[name="size"][value="a4"]');
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_resize.pdf');
console.log('resize:', await facts());

// watermark
await openTool('watermark');
await upload([CV], 2);
await page.$eval('#wm-text', (e) => { e.value = 'BLOODY TEST'; });
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_watermark.pdf');
console.log('watermark:', await facts());

// page numbers
await openTool('pagenum');
await upload([CV], 2);
await page.$eval('#num-pos', (e) => { e.value = '1'; });
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_pagenum.pdf');
console.log('pagenum:', await facts());

// image to pdf (PNG only)
await openTool('image2pdf');
await upload([PNG], 1);
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_image2pdf.pdf');
console.log('image2pdf:', await facts());

// extract text
await openTool('pdf2text');
await upload([CV], 1);
await runTool();
const head = await page.$eval('#result-text', (e) => e.textContent.slice(0, 60).replace(/\n/g, ' | '));
await download('#result-download', '/tmp/bloodtest/tool_text.txt');
console.log('pdf2text:', await page.$eval('#result-size', (e) => e.textContent), 'head:', head);

// organize: reorder (move page 1 right), duplicate, remove
await openTool('organize');
await upload([CV], 2);
await page.click('#page-strip .page-card:nth-child(1) [data-act="right"]');
await page.click('#page-strip .page-card:nth-child(1) [data-act="dup"]');
await runTool();
await download('#result-download', '/tmp/bloodtest/tool_organize.pdf');
console.log('organize:', await facts());

// invalid file in pdf-only tool
await openTool('crop');
await upload([PNG], 0);
await sleep(400);
console.log('crop accepts png? alert:', await page.$eval('#load-error', (e) => e.hidden ? '(none)' : e.textContent.slice(0, 40)));

// render crops/watermark png
const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }); } catch (e) { return e.stdout || String(e); } };
for (const f of ['tool_merge.pdf', 'tool_compress.pdf', 'tool_rotate.pdf', 'tool_crop.pdf', 'tool_resize.pdf', 'tool_watermark.pdf', 'tool_pagenum.pdf', 'tool_image2pdf.pdf', 'tool_organize.pdf']) {
  const info = run('pdfinfo', ['/tmp/bloodtest/' + f]);
  console.log('pdf', f, info.split('\n').filter((l) => /^(Pages|Page size)/.test(l)).join(' | '));
}
run('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=png16m', '-r40', '-sOutputFile=/tmp/bloodtest/wm-%d.png', '/tmp/bloodtest/tool_watermark.pdf']);
console.log('text file chars:', fs.readFileSync('/tmp/bloodtest/tool_text.txt', 'utf8').length);
console.log('zip entries:', run('unzip', ['-l', '/tmp/bloodtest/tool_split.zip']).split('\n').filter((l) => l.includes('.pdf')).length);

// mobile
await gotoHome();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await page.screenshot({ path: '/tmp/bloodtest/ui-mobile-home.png', fullPage: false });
await openTool('merge');
await upload([CV], 2);
const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
console.log('mobile overflow:', JSON.stringify(overflow));
await page.screenshot({ path: '/tmp/bloodtest/ui-mobile-tool.png', fullPage: false });

console.log('--- logs ---');
for (const l of logs) console.log(l);
await browser.close();
