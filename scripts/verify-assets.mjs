import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_ASSETS = [
  // Fonts (Rubik Cyrillic + Latin)
  { file: 'public/assets/fonts/rubik-cyrillic-400-normal.woff2', magic: 'wOF2', minBytes: 5000 },
  { file: 'public/assets/fonts/rubik-cyrillic-700-normal.woff2', magic: 'wOF2', minBytes: 5000 },
  { file: 'public/assets/fonts/rubik-cyrillic-800-normal.woff2', magic: 'wOF2', minBytes: 5000 },
  { file: 'public/assets/fonts/rubik-latin-400-normal.woff2', magic: 'wOF2', minBytes: 5000 },
  { file: 'public/assets/fonts/rubik-latin-700-normal.woff2', magic: 'wOF2', minBytes: 5000 },
  { file: 'public/assets/fonts/rubik-latin-800-normal.woff2', magic: 'wOF2', minBytes: 5000 },

  // Table Backdrop
  { file: 'public/assets/sprites/table_bg.jpg', magic: 'JPG', minBytes: 50000 },

  // Boss Portraits (256x256 RGBA PNG)
  { file: 'public/assets/sprites/boss_kolya.png', magic: 'PNG', minBytes: 10000 },
  { file: 'public/assets/sprites/boss_zina.png', magic: 'PNG', minBytes: 10000 },
  { file: 'public/assets/sprites/boss_zhora.png', magic: 'PNG', minBytes: 10000 },
  { file: 'public/assets/sprites/boss_madam.png', magic: 'PNG', minBytes: 10000 },
  { file: 'public/assets/sprites/boss_ded.png', magic: 'PNG', minBytes: 10000 },

  // Card Back Skins (200x280 RGBA PNG)
  { file: 'public/assets/sprites/skin_classic.png', magic: 'PNG', minBytes: 20000 },
  { file: 'public/assets/sprites/skin_dragon.png', magic: 'PNG', minBytes: 20000 },
  { file: 'public/assets/sprites/skin_frost.png', magic: 'PNG', minBytes: 20000 },
  { file: 'public/assets/sprites/skin_neon.png', magic: 'PNG', minBytes: 20000 },

  // Court Card Medallions (192x192 RGBA PNG)
  { file: 'public/assets/sprites/court_jack.png', magic: 'PNG', minBytes: 15000 },
  { file: 'public/assets/sprites/court_queen.png', magic: 'PNG', minBytes: 15000 },
  { file: 'public/assets/sprites/court_king.png', magic: 'PNG', minBytes: 15000 },
  { file: 'public/assets/sprites/court_ace.png', magic: 'PNG', minBytes: 15000 },

  // Dirty Trick Icons (128x128 RGBA PNG)
  { file: 'public/assets/sprites/trick_peek.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/trick_chapalah.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/trick_marked_trump.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/trick_swap.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/trick_snowdrift.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/trick_ballast.png', magic: 'PNG', minBytes: 5000 },

  // Relic & Trophy Icons (128x128 RGBA PNG)
  { file: 'public/assets/sprites/relic_transfer_master.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/relic_lucky_six.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/relic_gold_ring.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/relic_trump_magnet.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/relic_spare_sleeve.png', magic: 'PNG', minBytes: 5000 },
  { file: 'public/assets/sprites/icon_trophy.png', magic: 'PNG', minBytes: 5000 },

  // First-Person Buckshot Room, 3 Seated Weirdos & Slap VFX
  { file: 'public/assets/sprites/fp_room_bg.jpg', magic: 'JPG', minBytes: 50000 },
  { file: 'public/assets/sprites/char_kolya.png', magic: 'PNG', minBytes: 50000 },
  { file: 'public/assets/sprites/char_zhora.png', magic: 'PNG', minBytes: 50000 },
  { file: 'public/assets/sprites/char_lyusya.png', magic: 'PNG', minBytes: 50000 },
  { file: 'public/assets/sprites/vfx_slap_hand.png', magic: 'PNG', minBytes: 20000 },
  { file: 'public/assets/sprites/vfx_flying_hat.png', magic: 'PNG', minBytes: 15000 },
  { file: 'public/assets/sprites/vfx_dizzy_stars.png', magic: 'PNG', minBytes: 15000 },
  { file: 'public/assets/sprites/vfx_boom_burst.png', magic: 'PNG', minBytes: 15000 },
  { file: 'public/assets/sprites/fp_glove_slap.png', magic: 'PNG', minBytes: 20000 },
  { file: 'public/assets/sprites/prop_glass.png', magic: 'PNG', minBytes: 3000 },
  { file: 'public/assets/sprites/prop_ashtray.png', magic: 'PNG', minBytes: 3000 },
  { file: 'public/assets/sprites/prop_chips_stack.png', magic: 'PNG', minBytes: 3000 },

  // Audio: Kenney CC0 OGG + Synthesized WAV
  { file: 'public/assets/audio/card_deal.ogg', magic: 'OggS', minBytes: 2000 },
  { file: 'public/assets/audio/card_play.ogg', magic: 'OggS', minBytes: 2000 },
  { file: 'public/assets/audio/card_beat.ogg', magic: 'OggS', minBytes: 2000 },
  { file: 'public/assets/audio/card_take.ogg', magic: 'OggS', minBytes: 2000 },
  { file: 'public/assets/audio/card_special.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/coin_gain.ogg', magic: 'OggS', minBytes: 2000 },
  { file: 'public/assets/audio/trick_slap.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/trick_magic.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/caught_alarm.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/distract_clink.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/phone_ring.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/clock_slowmo.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/glass_rattle.wav', magic: 'RIFF', minBytes: 5000 },
  { file: 'public/assets/audio/ui_click.wav', magic: 'RIFF', minBytes: 1000 },
  { file: 'public/assets/audio/win_fanfare.wav', magic: 'RIFF', minBytes: 10000 },
  { file: 'public/assets/audio/lose_wah.wav', magic: 'RIFF', minBytes: 10000 },
  { file: 'public/assets/audio/reward_chime.wav', magic: 'RIFF', minBytes: 10000 },
  { file: 'public/assets/audio/bgm_lounge.wav', magic: 'RIFF', minBytes: 50000 },
];

function checkMagic(buf, magic) {
  if (magic === 'PNG') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (magic === 'JPG') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  return buf.subarray(0, 4).toString('ascii') === magic;
}

let failed = 0;
for (const item of REQUIRED_ASSETS) {
  const fullPath = path.resolve(process.cwd(), item.file);
  if (!fs.existsSync(fullPath)) {
    console.error(`[FAIL] Missing: ${item.file}`);
    failed++;
    continue;
  }
  const stat = fs.statSync(fullPath);
  if (stat.size < item.minBytes) {
    console.error(`[FAIL] Too small (${stat.size} < ${item.minBytes} bytes): ${item.file}`);
    failed++;
    continue;
  }
  const fd = fs.openSync(fullPath, 'r');
  const header = Buffer.alloc(4);
  fs.readSync(fd, header, 0, 4, 0);
  fs.closeSync(fd);
  if (!checkMagic(header, item.magic)) {
    console.error(`[FAIL] Invalid magic header for ${item.file} (expected ${item.magic})`);
    failed++;
    continue;
  }
  console.log(`[OK]   ${item.file} (${(stat.size / 1024).toFixed(1)} KB)`);
}

if (failed > 0) {
  console.error(`\nAsset verification FAILED: ${failed} issue(s) found.`);
  process.exit(1);
}
console.log(`\nAll ${REQUIRED_ASSETS.length} assets verified successfully!`);
