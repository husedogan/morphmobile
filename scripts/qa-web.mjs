import fs from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);

async function run() {
  let puppeteer;
  try {
    puppeteer = require('puppeteer');
  } catch {
    console.log(
      '[qa-web] SKIPPED (browser deps missing): Puppeteer/Chromium not installed in this environment. Install puppeteer locally to run live headless DOM viewport checks.'
    );
    process.exit(2);
  }

  const baseUrl = process.env.MORPH_QA_URL || 'http://127.0.0.1:3000';
  const viewports = [
    {name: 'mobile-360', width: 360, height: 780},
    {name: 'mobile-412', width: 412, height: 915},
    {name: 'tablet-768', width: 768, height: 1024},
    {name: 'desktop-1280', width: 1280, height: 800},
  ];

  const executablePath = fs.existsSync('/usr/bin/chromium')
    ? '/usr/bin/chromium'
    : fs.existsSync('/usr/bin/google-chrome')
      ? '/usr/bin/google-chrome'
      : undefined;

  const browser = await puppeteer.launch({
    headless: 'new',
    ...(executablePath ? {executablePath} : {}),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const errors = [];
  try {
    for (const vp of viewports) {
      const page = await browser.newPage();
      await page.setViewport({width: vp.width, height: vp.height});
      page.on('pageerror', (err) => errors.push(`[${vp.name}] pageerror: ${err.message}`));
      await page.goto(baseUrl, {waitUntil: 'networkidle2', timeout: 20000});
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth + 2;
      });
      if (overflow) {
        errors.push(`[${vp.name}] horizontal overflow detected`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }

  if (errors.length > 0) {
    console.error('[qa-web] Failures:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('[qa-web] Passed multi-viewport DOM checks.');
}

run().catch((err) => {
  console.error('[qa-web] Error:', err);
  process.exit(1);
});
