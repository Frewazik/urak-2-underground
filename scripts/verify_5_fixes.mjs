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
  await page.waitForTimeout(400);

  // 1. Normal hand cards (verify sleeves & relaxed 2-joint human fingers!)
  await page.screenshot({ path: path.join(OUT, 'fix_0_normal.png') });

  // 1b. Click LEFT 3D vodka glass to verify anatomical left-hand sideways grip (fingers wrapped AROUND glass!)
  const canvas = page.locator('[data-testid="three-canvas-host"]');
  const box = await canvas.boundingBox();
  let vodkaClicked = false;
  for (let px = 0.05; px <= 0.24 && !vodkaClicked; px += 0.025) {
    for (let py = 0.58; py <= 0.80 && !vodkaClicked; py += 0.03) {
      await page.mouse.move(box.x + box.width * px, box.y + box.height * py);
      await page.waitForTimeout(30);
      const tip = await page.locator('[data-testid="prop-hover-tooltip"]').textContent({ timeout: 50 }).catch(() => '');
      if (tip && tip.includes('стопку')) {
        await page.mouse.click(box.x + box.width * px, box.y + box.height * py);
        vodkaClicked = true;
      }
    }
  }
  await page.waitForTimeout(950); // Mid-lift: seamless left hand + sleeve wrapped cleanly around vodka glass!
  await page.screenshot({ path: path.join(OUT, 'fix_drink_grip.png') });
  console.log('vodkaClicked:', vodkaClicked);
  await page.waitForTimeout(1400);

  // 1c. Play 1 card to capture seamless right hand + sleeve placing a card on the green felt!
  const playable = page.locator('.hand-card-slot.playable .playing-card').first();
  if ((await playable.count()) > 0) {
    await playable.click();
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(OUT, 'fix_card_place.png') });
    await page.waitForTimeout(900);
  }

  // 2. Click 3D cigarette ashtray on right side of table to test unified cigarette + soft smoke!
  let cigClicked = false;
  for (let px = 0.78; px <= 0.92 && !cigClicked; px += 0.025) {
    for (let py = 0.62; py <= 0.78 && !cigClicked; py += 0.03) {
      await page.mouse.move(box.x + box.width * px, box.y + box.height * py);
      await page.waitForTimeout(40);
      const tip = await page.locator('[data-testid="prop-hover-tooltip"]').textContent({ timeout: 60 }).catch(() => '');
      if (tip && tip.includes('Затянуться')) {
        await page.mouse.click(box.x + box.width * px, box.y + box.height * py);
        cigClicked = true;
      }
    }
  }
  await page.waitForTimeout(1450); // Mid-drag at mouth level with unified cig!
  await page.screenshot({ path: path.join(OUT, 'fix_1_smoke_cig.png') });
  console.log('cigClicked:', cigClicked);

  await page.waitForTimeout(1200);

  // 3. Toss 20₽ -> verify bent_down stays BEHIND table rail (NOT into table!)
  await page.click('[data-testid="btn-toss-20"]');
  await page.waitForTimeout(950);
  await page.screenshot({ path: path.join(OUT, 'fix_2_bent20.png') });

  // 4. Peek while bent_down (92%+ chance!) -> verify hands DO NOT poke through revealed cards!
  await page.click('[data-testid="trick-btn-peek"]');
  await page.waitForTimeout(1300);
  await page.screenshot({ path: path.join(OUT, 'fix_3_peek_hands.png') });

  // 5. Slap Kolya + wait 1.5s -> verify double-sided solid tweed cap resting cleanly ON TOP of felt!
  await page.click('[data-testid="trick-btn-chapalah"]');
  await page.waitForTimeout(1550);
  await page.screenshot({ path: path.join(OUT, 'fix_4_cap_landed.png') });

  console.log('Console/Page errors:', errors.length, errors);
  await browser.close();
  if (errors.length > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
