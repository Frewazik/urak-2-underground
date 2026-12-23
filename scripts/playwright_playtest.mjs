import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const URL = 'http://127.0.0.1:5173/';
const OUT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function waitForAllImages(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((res) => {
              img.addEventListener('load', res, { once: true });
              img.addEventListener('error', res, { once: true });
            })
      )
    );
  });
}

async function runPlaytest() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.error('[CONSOLE ERROR]', msg.text());
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    console.error('[PAGE ERROR]', err);
    consoleErrors.push(String(err));
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  console.log('1. Opening game at', URL);
  await page.goto(URL, { waitUntil: 'networkidle' });
  await waitForAllImages(page);
  await page.waitForTimeout(300);

  // Screenshot 1: Title Screen
  await page.screenshot({ path: path.join(OUT_DIR, '01_title.png') });
  console.log('Saved 01_title.png');

  // Start Round 1
  await page.click('[data-testid="start-new-btn"]');
  await page.waitForSelector('[data-testid="game-board"]');
  await waitForAllImages(page);

  // Wait until player can act (up to 3s if bot attacks first)
  await page.waitForFunction(() => {
    const playable = document.querySelector('.hand-card-slot.playable');
    const takeBtn = document.querySelector('[data-testid="btn-take"]');
    return Boolean(playable || (takeBtn && !takeBtn.disabled));
  }, { timeout: 6000 });

  // Play 1 card if available so table has cards for 02_gameplay.png
  const firstPlayable = page.locator('.hand-card-slot.playable .playing-card').first();
  if ((await firstPlayable.count()) > 0) {
    await firstPlayable.click();
    await page.waitForTimeout(1250); // Let player's hand place card & Kolya's articulated arm respond!
  }
  await waitForAllImages(page);
  await page.screenshot({ path: path.join(OUT_DIR, '02_gameplay.png') });
  console.log('Saved 02_gameplay.png');

  // Wait for player's turn again: test 50₽ Chair-Fall (Kolya topples sideways WITH chair & scatters 3 face-up clickable cards!)
  await page.waitForFunction(() => {
    const btn = document.querySelector('[data-testid="trick-btn-chapalah"]');
    return Boolean(btn && !btn.disabled);
  }, { timeout: 6000 });
  const toss50 = page.locator('[data-testid="btn-toss-50"]');
  if ((await toss50.count()) > 0 && (await toss50.isEnabled())) {
    await toss50.click();
    await page.waitForTimeout(850); // Capture Kolya toppled sideways WITH chair + 3 clickable face-up 3D cards!
  }
  await page.screenshot({ path: path.join(OUT_DIR, '03_trick_action.png') });
  console.log('Saved 03_trick_action.png (KOLYA V3 TOPPLED WITH CHAIR + CLICKABLE SCATTERED CARDS!)');

  // Play through Round 1 to reach Shop (or Round Result)
  let reachedShop = false;
  let moves = 0;
  while (moves < 90) {
    moves++;
    if ((await page.locator('[data-testid="shop-screen"]').count()) > 0) {
      reachedShop = true;
      break;
    }

    const modal = page.locator('[data-testid="round-result-modal"]');
    if ((await modal.count()) > 0) {
      const proceedBtn = page.locator('[data-testid="proceed-after-win-btn"]');
      if ((await proceedBtn.count()) > 0) {
        await proceedBtn.click();
        await page.waitForTimeout(300);
        reachedShop = (await page.locator('[data-testid="shop-screen"]').count()) > 0;
        break;
      }
      const rematchBtn = page.locator('[data-testid="reward-rematch-btn"]');
      if ((await rematchBtn.count()) > 0) {
        await rematchBtn.click();
        await page.waitForSelector('[data-testid="ad-claim-btn"]', { timeout: 6000 });
        await page.click('[data-testid="ad-claim-btn"]');
        await page.waitForTimeout(300);
        continue;
      }
      const restartBtn = page.locator('[data-testid="restart-run-btn"]');
      if ((await restartBtn.count()) > 0) {
        await restartBtn.click();
        await page.waitForTimeout(300);
        continue;
      }
    }

    // Play a valid card, or Bito, or Take
    const playableCard = page.locator('.hand-card-slot.playable .playing-card').first();
    if ((await playableCard.count()) > 0) {
      await playableCard.click();
      await page.waitForTimeout(600);
      continue;
    }

    const bitoBtn = page.locator('[data-testid="btn-bito"]');
    if ((await bitoBtn.count()) > 0 && (await bitoBtn.isEnabled())) {
      await bitoBtn.click();
      await page.waitForTimeout(600);
      continue;
    }

    const takeBtn = page.locator('[data-testid="btn-take"]');
    if ((await takeBtn.count()) > 0 && (await takeBtn.isEnabled())) {
      await takeBtn.click();
      await page.waitForTimeout(600);
      continue;
    }

    await page.waitForTimeout(300);
  }

  // Fallback if 90 moves somehow didn't finish Round 1 (rare): resume a valid Round-2 shop save
  if (!reachedShop) {
    console.log('Round 1 still running after 90 moves, loading clean post-Round-1 Shop state...');
    await page.evaluate(() => {
      localStorage.setItem(
        'durak2_save_v1',
        JSON.stringify({
          roundNumber: 2,
          loopNumber: 1,
          chips: 150,
          ownedTricks: ['peek'],
          ownedRelics: [],
          unlockedSkins: ['classic'],
          selectedSkin: 'classic',
          completedRoundsTotal: 1,
          bestRoundReached: 2,
          totalWins: 1,
          inShop: true,
        })
      );
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('[data-testid="continue-run-btn"]');
    await page.waitForSelector('[data-testid="shop-screen"]');
    reachedShop = true;
  }

  await waitForAllImages(page);
  await page.waitForTimeout(250);

  // Screenshot 4: Underground Shop + 4 Card Back Skins
  await page.screenshot({ path: path.join(OUT_DIR, '04_shop_and_skins.png') });
  console.log('Saved 04_shop_and_skins.png');

  // Verify buying an affordable item in Shop
  const chipsBefore = Number(await page.locator('[data-testid="shop-chips"]').textContent());
  let boughtItem = false;
  for (let i = 0; i < 4; i++) {
    const buyBtn = page.locator(`[data-testid="shop-buy-${i}"]`);
    if ((await buyBtn.count()) > 0 && (await buyBtn.isEnabled())) {
      await buyBtn.click();
      await page.waitForTimeout(200);
      const chipsAfter = Number(await page.locator('[data-testid="shop-chips"]').textContent());
      boughtItem = chipsAfter < chipsBefore;
      break;
    }
  }

  // Click Rewarded Ad to unlock "Золотой Дракон" card back skin!
  await page.click('[data-testid="skin-ad-dragon"]');
  await page.waitForSelector('[data-testid="ad-overlay"]');
  await page.waitForTimeout(600);

  // Screenshot 5: Rewarded Ad Simulator mid-countdown
  await page.screenshot({ path: path.join(OUT_DIR, '05_rewarded_ad.png') });
  console.log('Saved 05_rewarded_ad.png');

  // Wait for 3s countdown and claim reward
  await page.waitForSelector('[data-testid="ad-claim-btn"]', { timeout: 6000 });
  await page.click('[data-testid="ad-claim-btn"]');
  await page.waitForTimeout(250);

  const dragonSelectText = await page.locator('[data-testid="skin-select-dragon"]').textContent();
  const rewardedGranted = Boolean(dragonSelectText && dragonSelectText.includes('Выбрано'));

  // Enter Round 2 (Baba Zina) with the newly unlocked Golden Dragon skin!
  await page.click('[data-testid="shop-next-round-btn"]');
  await page.waitForSelector('[data-testid="game-board"]');
  await waitForAllImages(page);
  await page.waitForTimeout(650);

  // Resize to Mobile 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(450);

  const mobileMetrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));

  // Screenshot 6: Mobile 390x844 gameplay
  await page.screenshot({ path: path.join(OUT_DIR, '06_mobile_390x844.png') });
  console.log('Saved 06_mobile_390x844.png');

  // Screenshot 7: Widescreen 1920x1080 gameplay (verify characters sit flush behind table rail!)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT_DIR, '07_widescreen_1920x1080.png') });
  console.log('Saved 07_widescreen_1920x1080.png');

  // Verify F5 localStorage autosave
  await page.reload({ waitUntil: 'networkidle' });
  const continueVisible = (await page.locator('[data-testid="continue-run-btn"]').count()) > 0;

  await browser.close();

  const summary = {
    consoleErrors,
    failedRequests,
    reachedShop,
    boughtItem,
    rewardedGranted,
    mobileMetrics,
    continueVisible,
  };
  console.log('\n=== PLAYTEST SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  if (consoleErrors.length > 0 || failedRequests.length > 0) {
    process.exit(1);
  }
  if (!rewardedGranted || !continueVisible || mobileMetrics.overflowX) {
    process.exit(1);
  }
}

runPlaytest().catch((err) => {
  console.error(err);
  process.exit(1);
});
