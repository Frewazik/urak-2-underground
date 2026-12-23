import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const OUT = path.resolve(process.cwd(), 'docs/screenshots/fixes');
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.click('[data-testid="start-new-btn"]');
  await page.waitForSelector('[data-testid="game-board"]');
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="trick-btn-chapalah"]');
    return Boolean(b && !b.disabled);
  }, { timeout: 8000 });
  await page.waitForTimeout(500);

  const canvas = page.locator('[data-testid="three-canvas-host"]');
  const box = await canvas.boundingBox();
  let clicked = false;
  for (let px = 0.78; px <= 0.92 && !clicked; px += 0.025) {
    for (let py = 0.62; py <= 0.78 && !clicked; py += 0.03) {
      await page.mouse.move(box.x + box.width * px, box.y + box.height * py);
      await page.waitForTimeout(25);
      const tip = await page.locator('[data-testid="prop-hover-tooltip"]').textContent({ timeout: 45 }).catch(() => '');
      if (tip && tip.includes('Затянуться')) {
        await page.mouse.click(box.x + box.width * px, box.y + box.height * py);
        clicked = true;
      }
    }
  }
  console.log('cigClicked:', clicked);

  // Keyframe 1: 1500ms -> fingers pinching cigarette right at ashtray!
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'cig_1_pick.png') });

  // Keyframe 2: +1500ms (total 3000ms) -> deep drag at mouth level with bright ember!
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'cig_2_mouth.png') });

  // Keyframe 3: +1200ms (total 4200ms) -> exhaling smoke cloud & lowering hand!
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'cig_3_exhale.png') });

  // Keyframe 4: +1100ms (total 5300ms) -> stubbing / tapping cigarette against ashtray!
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(OUT, 'cig_4_stub.png') });

  console.log('Errors:', errors.length, errors);
  await browser.close();
  if (errors.length > 0 || !clicked) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
