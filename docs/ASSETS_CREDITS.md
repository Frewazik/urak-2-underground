# Лицензии и источники ассетов (`docs/ASSETS_CREDITS.md`)

Все **44 ассета**, используемые в игре **«Дурак 2: Грязные приёмы»**, свободны для коммерческого использования (CC0 / SIL OFL / собственная генерация) и проверены скриптом `node scripts/verify-assets.mjs`.

---

## 1. Шрифты (`public/assets/fonts/` — 6 файлов)
- **Rubik** (`400 Regular`, `700 Bold`, `800 ExtraBold`, кириллица + латиница, `.woff2`)
  - Источник: `@fontsource/rubik` (Google Fonts — Philipp Hubert & Sebastian Fischer)
  - Лицензия: **SIL Open Font License 1.1 (OFL-1.1)** — свободное коммерческое использование.

## 2. Звуки и музыка (`public/assets/audio/` — 12 файлов)
### Внешние CC0-звуки (Kenney Casino Audio)
- Источник: **Kenney — 54 Casino Sound Effects** ([OpenGameArt.org](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips))
- Лицензия: **CC0 1.0 Universal (Public Domain)**
- Файлы:
  - `card_deal.ogg` (`card-slide-1.ogg`) — раздача карты
  - `card_play.ogg` (`card-place-1.ogg`) — ход картой на стол
  - `card_beat.ogg` (`card-place-3.ogg`) — отбой карты
  - `card_take.ogg` (`card-fan-1.ogg`) — взятие карт в руку
  - `coin_gain.ogg` (`chip-lay-1.ogg`) — звон фишек / покупка

### Программно синтезированные звуки и музыка (`scripts/generate_audio.py`)
- Лицензия: **CC0 / Собственность проекта** (многослойный синтез Python + NumPy с ADSR, фильтрами и реверберацией).
- Файлы: `trick_slap.wav`, `trick_magic.wav`, `ui_click.wav`, `win_fanfare.wav`, `lose_wah.wav`, `reward_chime.wav`, `bgm_lounge.wav` (бесшовный 8-секундный джаз-лаунж луп).

## 3. Премиальная 2D-графика (`public/assets/sprites/` — 26 файлов)
Все изображения сгенерированы в едином чистом 2D-комикс стиле (без пиксель-арта) и обработаны скриптами `scripts/process_portraits.py` и `scripts/process_premium_art.py` (Python Pillow: сглаженные альфа-маски, удаление фонов без ореолов, скруглённые углы).
- **Атмосферный фон карточного стола:** `table_bg.jpg` (1600×900, зелёное сукно, тёплый свет, деревянный борт с золотой инкрустацией).
- **5 портретов шулеров (256×256 RGBA PNG):** `boss_kolya.png`, `boss_zina.png`, `boss_zhora.png`, `boss_madam.png`, `boss_ded.png`.
- **4 скина рубашек карт (200×280 RGBA PNG):** `skin_classic.png` (Классика), `skin_dragon.png` (Золотой Дракон), `skin_frost.png` (Морозный Узор), `skin_neon.png` (Неон-Шулер).
- **4 медальона старших карт (192×192 RGBA PNG):** `court_jack.png` (Валет), `court_queen.png` (Дама), `court_king.png` (Король), `court_ace.png` (Туз).
- **6 иконок грязных приёмов (128×128 RGBA PNG):** `trick_peek.png`, `trick_chapalah.png`, `trick_marked_trump.png`, `trick_swap.png`, `trick_snowdrift.png`, `trick_ballast.png`.
- **6 иконок талисманов и кубка (128×128 RGBA PNG):** `relic_transfer_master.png`, `relic_lucky_six.png`, `relic_gold_ring.png`, `relic_trump_magnet.png`, `relic_spare_sleeve.png`, `icon_trophy.png`.
