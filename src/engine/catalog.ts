import {
  BossConfig,
  BossId,
  CardSkinConfig,
  CardSkinId,
  Rank,
  RelicConfig,
  RelicId,
  Suit,
  TrickConfig,
  TrickId,
} from './types';

export const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
export const RANKS: Rank[] = [6, 7, 8, 9, 10, 11, 12, 13, 14];

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export const SUIT_NAME_RU: Record<Suit, string> = {
  spades: 'Пики',
  hearts: 'Червы',
  diamonds: 'Бубны',
  clubs: 'Трефы',
};

export const RANK_LABEL: Record<Rank, string> = {
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'В',
  12: 'Д',
  13: 'К',
  14: 'Т',
};

export const COURT_ART: Partial<Record<Rank, string>> = {
  11: './assets/sprites/court_jack.png',
  12: './assets/sprites/court_queen.png',
  13: './assets/sprites/court_king.png',
  14: './assets/sprites/court_ace.png',
};

export const TRICK_SPRITE: Record<TrickId, string> = {
  distract: './assets/sprites/trick_ballast.png',
  smoke_puff: './assets/sprites/prop_ashtray.png',
  phone_call: './assets/sprites/trick_peek.png',
  peek: './assets/sprites/trick_peek.png',
  chapalah: './assets/sprites/trick_chapalah.png',
  marked_trump: './assets/sprites/trick_marked_trump.png',
  swap: './assets/sprites/trick_swap.png',
  snowdrift: './assets/sprites/trick_snowdrift.png',
  ballast: './assets/sprites/trick_ballast.png',
};

export const RELIC_SPRITE: Record<RelicId, string> = {
  transfer_master: './assets/sprites/relic_transfer_master.png',
  lucky_six: './assets/sprites/relic_lucky_six.png',
  gold_ring: './assets/sprites/relic_gold_ring.png',
  trump_magnet: './assets/sprites/relic_trump_magnet.png',
  spare_sleeve: './assets/sprites/relic_spare_sleeve.png',
};

export const CARD_SKINS: CardSkinConfig[] = [
  {
    id: 'classic',
    name: 'Классика',
    desc: 'Бархатный бордовый узор с золотым ромбом',
    price: 0,
    image: './assets/sprites/skin_classic.png',
  },
  {
    id: 'dragon',
    name: 'Золотой Дракон',
    desc: 'Обсидиановая рубашка с двумя золотыми драконами',
    price: 120,
    image: './assets/sprites/skin_dragon.png',
  },
  {
    id: 'frost',
    name: 'Морозный Узор',
    desc: 'Новогодний сапфировый узор со снежинкой Деда Шулера',
    price: 150,
    image: './assets/sprites/skin_frost.png',
  },
  {
    id: 'neon',
    name: 'Неон-Шулер',
    desc: 'Фиолетовый арт-деко стиль подпольного клуба',
    price: 200,
    image: './assets/sprites/skin_neon.png',
  },
];

export const CARD_SKIN_MAP: Record<CardSkinId, CardSkinConfig> = CARD_SKINS.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<CardSkinId, CardSkinConfig>
);

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export function pickQuip(list: string[], seedIndex: number): string {
  if (list.length === 0) return '';
  return list[Math.abs(seedIndex) % list.length];
}

export const BOSSES: BossConfig[] = [
  {
    id: 'kolya',
    roundNumber: 1,
    name: 'Коля «Семёрка»',
    title: 'Двор · Раунд 1',
    avatar: './assets/sprites/boss_kolya.png',
    passiveName: 'Честная игра',
    passiveDesc: 'Играет без фокусов — отличный разогрев!',
    reward: 150,
    canTransfer: false,
    aggression: 0.3,
    quips: {
      start: 'Ну давай, раскинем по-быстрому!',
      attack: ['Лови подачу, не зевай!', 'Попробуй-ка отбей вот эту!', 'Щас закидаю мелочью!'],
      defend: ['Эх, еле отбился!', 'Опа, нашлось чем крыть!', 'Не на того напал!'],
      take: ['Ладно, забираю... не везёт.', 'Эх, карманы полные карт!', 'Беру! Зато потом отыграюсь!'],
      tricked: ['Эй! Это что ещё за фокусы?!', 'Во дворе за такое не хвалят!', 'Ого, ты подглядываешь?!'],
      chapalah: ['АЙ!! Кепка слетела! За что чапалах?!', 'Ой-ёй, рука тяжёлая!!'],
      transfer: ['Э-э, куда обратно?! Сам отбивайся!', 'Хитрый перевод, уважаю!'],
      passive: 'Всё по-честному!',
      win: 'Ха! Семёрка всегда тащит!',
      lose: 'Ну ты и мастер! Держи фишки.',
    },
  },
  {
    id: 'zina',
    roundNumber: 2,
    name: 'Баба Зина',
    title: 'Кухня · Раунд 2',
    avatar: './assets/sprites/boss_zina.png',
    passiveName: 'Зоркий глаз',
    passiveDesc: 'Начинает раунд с гарантированным старшим козырем (В–Т).',
    reward: 200,
    canTransfer: false,
    aggression: 0.45,
    quips: {
      start: 'Садись, внучок, сейчас научу играть!',
      attack: ['Отбивайся, не стесняйся!', 'Вот тебе к чаю гостинец!', 'А ну-ка, покрой старушку!'],
      defend: ['Меня на мякине не проведёшь!', 'Очки протёрла — всё вижу!', 'Слабовато ходишь, милок!'],
      take: ['Ой, батюшки, приберу себе...', 'В хозяйстве всё пригодится!', 'Ладно, заберу — не жалко!'],
      tricked: ['Ах ты шельмец! Всё вижу!', 'Бесстыдник, подсматривать вздумал!', 'Вот я твоему деду расскажу!'],
      chapalah: ['Батюшки! Очки чуть не слетели!!', 'Ах ты озорник, по карте хлопнул!'],
      transfer: ['Ишь ты, переводит он старушке!', 'Ой, да я сейчас сама всё отобью!'],
      passive: 'Старший козырь при мне с самого начала!',
      win: 'Вот так-то, молодёжь! Иди пить чай.',
      lose: 'Ох, обыграл старушку! Умница, держи.',
    },
  },
  {
    id: 'zhora',
    roundNumber: 3,
    name: 'Жора «Пиковый»',
    title: 'Клуб · Раунд 3',
    avatar: './assets/sprites/boss_zhora.png',
    passiveName: 'Переводчик',
    passiveDesc: 'Умеет переводить атаки и стартует минимум с 1 козырем.',
    reward: 270,
    canTransfer: true,
    aggression: 0.65,
    quips: {
      start: 'Здесь играют по-крупному. Готов?',
      attack: ['Попробуй побить вот это.', 'Красивый заход, оцени.', 'Держи давление, новичок!'],
      defend: ['Красиво, но слабовато.', 'Прочитал твой ход наперёд.', 'Легкотня для клуба.'],
      take: ['Хм... тактический забор.', 'Заберу. У меня есть план.', 'Не спеши радоваться.'],
      tricked: ['Грязно играешь, уважаю!', 'Неплохой фокус, надо запомнить.', 'А ты с характером!'],
      chapalah: ['Кхм! По столу-то зачем так лупить?!', 'Воу! Дерзкий чапалах, оценил!'],
      transfer: ['Перевод на перевод? Красиво!', 'Хм, достойный ответ!'],
      passive: 'Перевод обратно! Лови сам!',
      win: 'Пики не прощают ошибок.',
      lose: 'Признаю, ты сегодня в ударе. Забирай банк.',
    },
  },
  {
    id: 'madam',
    roundNumber: 4,
    name: 'Мадам Блеф',
    title: 'Салон · Раунд 4',
    avatar: './assets/sprites/boss_madam.png',
    passiveName: 'Туз в рукаве',
    passiveDesc: 'Когда в колоде ≤ 12 карт, 1 раз превращает слабую карту в козырного Валета.',
    reward: 360,
    canTransfer: true,
    aggression: 0.78,
    quips: {
      start: 'Очаровательно... посмотрим на ваш блеф.',
      attack: ['Маленький сюрприз для вас.', 'Как вам такой расклад?', 'Улыбайтесь, сейчас будет больно.'],
      defend: ['Предсказуемо, дорогой мой.', 'Скучно! Давайте острее!', 'Элегантно отбито.'],
      take: ['Что ж, заберу на память.', 'Люблю держать интригу.', 'Это всё часть моего плана...'],
      tricked: ['Фи! Какое хамство за приличным столом!', 'Мон дьё! Вы шулер?!', 'Как неджентльменски!'],
      chapalah: ['Ах!! Вы чуть не сдули перо со шляпы!!', 'Какая дерзость! Веер в щепки!'],
      transfer: ['Переводите даме? Смело!', 'О, какой неожиданный поворот!'],
      passive: 'Ловкость рук — и козырный Валет в игре!',
      win: 'Блеф всегда побеждает грубую силу.',
      lose: 'Браво! Вы разбили мою комбинацию.',
    },
  },
  {
    id: 'ded',
    roundNumber: 5,
    name: 'Дед Шулер',
    title: 'Финал · Раунд 5',
    avatar: './assets/sprites/boss_ded.png',
    passiveName: 'Морозный козырь',
    passiveDesc: 'Стартует с 2 козырями и 1 раз за раунд замораживает 1 вашу карту на ход.',
    reward: 500,
    canTransfer: true,
    aggression: 0.9,
    quips: {
      start: 'Хо-хо-хо! Вместо подарков сегодня — дураки!',
      attack: ['Получай морозную подачу!', 'А ты хорошо себя вёл в этом году?', 'Хо-хо! Держи подарок!'],
      defend: ['Старого шулера так просто не взять!', 'Борода козырная — не пробьёшь!', 'Слабоват морозец!'],
      take: ['Мешок большой, всё влезет...', 'Заберу к оленям в сани!', 'Хо-хо, пригодится к Новому году!'],
      tricked: ['Ого! Вот это новогодний фокус!', 'Ты где таким приёмам научился?!', 'Ух ты, шулер растёт!'],
      chapalah: ['ОЙ-ЁЙ! Шапка набок! Ну ты даёшь!!', 'Хо-хо-ой! Вот это поздравление!!'],
      transfer: ['Подарочек обратно? Неплохо!', 'Ох, хитёр! Уважаю!'],
      passive: 'Морозный козырь! Одна твоя карта замёрзла!',
      win: 'Хо-хо-хо! Потренируйся до следующего года!',
      lose: 'Невероятно! Ты стал Чемпионом стола!',
    },
  },
];

export const BOSS_MAP: Record<BossId, BossConfig> = BOSSES.reduce(
  (acc, b) => {
    acc[b.id] = b;
    return acc;
  },
  {} as Record<BossId, BossConfig>
);

export function getBossForRound(roundNumber: number): BossConfig {
  const idx = Math.max(0, Math.min(BOSSES.length - 1, roundNumber - 1));
  return BOSSES[idx];
}

export const TRICKS: TrickConfig[] = [
  {
    id: 'distract',
    name: 'Кинуть мелочь',
    shortDesc: 'Кинь 20/50 ₽ на пол (или зажигалку) — сосед нагнётся на 7 сек!',
    price: 80,
    baseCharges: 2,
  },
  {
    id: 'smoke_puff',
    name: 'Затянуться',
    shortDesc: 'Затяжка сигаретой: +40 Куража, +20% к шансу подсмотра на 10 сек и успокаивает нервы!',
    price: 90,
    baseCharges: 2,
  },
  {
    id: 'phone_call',
    name: 'Позвонить',
    shortDesc: 'Набери соседа под столом: «Алло, алло?!» — отвлечётся на 7 сек!',
    price: 90,
    baseCharges: 2,
  },
  {
    id: 'peek',
    name: 'Подсмотреть',
    shortDesc: 'Вытяни шею и подсмотри 2 карты! Шанс 55% (92% если отвлёкся/в звёздах). Спалят — +1 карта!',
    price: 100,
    baseCharges: 2,
  },
  {
    id: 'chapalah',
    name: 'ВМАЗАТЬ!',
    shortDesc: 'БЭЙМ по башке! Кепка слетает, 7 сек звёздочек, сбивает атаку и глушит!',
    price: 130,
    baseCharges: 2,
  },
  {
    id: 'ballast',
    name: 'Сброс под стол',
    shortDesc: 'Тайком скидывает слабую карту под стол и добирает новую из колоды',
    price: 100,
    baseCharges: 2,
  },
  {
    id: 'snowdrift',
    name: 'Снежный занос',
    shortDesc: 'Щит при защите: соперник не сможет подкинуть в этом коне',
    price: 120,
    baseCharges: 1,
  },
  {
    id: 'marked_trump',
    name: 'Краплёный козырь',
    shortDesc: 'Превращает вашу слабейшую карту в козырного Короля',
    price: 160,
    baseCharges: 1,
  },
  {
    id: 'swap',
    name: 'Подмена',
    shortDesc: 'Шанс 55% (90% если отвлёкся!) поменять вашу слабую карту на лучшую карту врага',
    price: 190,
    baseCharges: 1,
  },
];

export const TRICK_MAP: Record<TrickId, TrickConfig> = TRICKS.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<TrickId, TrickConfig>
);

export const RELICS: RelicConfig[] = [
  {
    id: 'transfer_master',
    name: 'Мастер перевода',
    shortDesc: '+50 фишек к награде за каждый перевод, и бот не переведёт обратно',
    price: 110,
  },
  {
    id: 'lucky_six',
    name: 'Шестёрка на удачу',
    shortDesc: 'Любая ваша 6 бьёт некозырного Туза, а козырная 6 — даже козырного Туза!',
    price: 120,
  },
  {
    id: 'gold_ring',
    name: 'Золотой перстень',
    shortDesc: '+40% фишек за каждую победу в раунде',
    price: 150,
  },
  {
    id: 'trump_magnet',
    name: 'Козырной магнит',
    shortDesc: 'Вы гарантированно начинаете каждый раунд минимум с 2 козырями',
    price: 170,
  },
  {
    id: 'spare_sleeve',
    name: 'Запасной рукав',
    shortDesc: '+1 максимальный заряд ко всем вашим грязным приёмам',
    price: 190,
  },
];

export const RELIC_MAP: Record<RelicId, RelicConfig> = RELICS.reduce(
  (acc, r) => {
    acc[r.id] = r;
    return acc;
  },
  {} as Record<RelicId, RelicConfig>
);
