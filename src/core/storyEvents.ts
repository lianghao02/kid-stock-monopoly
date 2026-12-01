import type {
  MarketEvent,
  MiddayBranchKind,
  MiddayFollowup,
  StockId,
  StoryChainId,
  WeatherType,
  WeightedItem,
} from './types.ts';

type WeatherChanges = Readonly<Partial<Record<StockId, WeatherType>>>;

interface BranchCopy {
  readonly headline: string;
  readonly summary: string;
  readonly weather: WeatherChanges;
}

interface StoryOutcome extends Pick<MarketEvent, 'id' | 'marketTone' | 'headline' | 'summary'> {
  readonly weather: WeatherChanges;
  readonly branches: readonly [BranchCopy, BranchCopy, BranchCopy];
}

interface StoryDefinition {
  readonly triggerEventId: string;
  readonly triggerBranchId: string;
  readonly lead: Pick<MiddayFollowup, 'headline' | 'summary'>;
  readonly outcomes: readonly WeightedItem<MarketEvent>[];
}

function createWeather(changes: WeatherChanges): Readonly<Record<StockId, WeatherType>> {
  return {
    MILK: 'CLOUDY',
    SOLAR: 'CLOUDY',
    SHIP: 'CLOUDY',
    ROBO: 'CLOUDY',
    ROCKET: 'CLOUDY',
    ...changes,
  };
}

function createOutcome(
  anchor: Pick<MarketEvent, 'category' | 'anchorId' | 'anchorAnimal'>,
  { weather, branches, ...story }: StoryOutcome,
): MarketEvent {
  const branch = (copy: BranchCopy, kind: MiddayBranchKind, weight: number): MiddayFollowup => ({
    id: story.id + '_' + kind,
    kind,
    headline: copy.headline,
    summary: copy.summary,
    weight,
    weatherByStock: createWeather(copy.weather),
  });
  return {
    ...anchor,
    ...story,
    openWeatherByStock: createWeather(weather),
    middayBranches: [
      branch(branches[0], 'ESCALATE', 40),
      branch(branches[1], 'REVERSAL', 35),
      branch(branches[2], 'SPILLOVER', 25),
    ],
  };
}

const portAnchor = { category: 'DISASTER', anchorId: 'penguin', anchorAnimal: '企鵝主播' } as const;
const rocketAnchor = { category: 'CORPORATE', anchorId: 'shiba', anchorAnimal: '柴犬主播' } as const;
const milkAnchor = { category: 'CORPORATE', anchorId: 'penguin', anchorAnimal: '企鵝主播' } as const;

/** 續篇有自己的題目與盤中分支，優先播在隔天的開盤，不進一般 24 則新聞池。 */
export const MARKET_STORIES: Readonly<Record<StoryChainId, StoryDefinition>> = {
  PORT_REOPENING: {
    triggerEventId: 'E05',
    triggerBranchId: 'E05_REV',
    lead: {
      headline: '雨小了，碼頭還得檢查',
      summary: '貨輪繼續停在港外。搶修隊明早會公布碼頭能不能重新開放。',
    },
    outcomes: [
      {
        weight: 50,
        value: createOutcome(portAnchor, {
          id: 'STORY_PORT_OPEN',
          marketTone: 'BULL',
          headline: '碼頭通過檢查，貨輪開船',
          summary: '昨天颱風讓港口停航。今早吊車檢查過關，企鵝大貨輪終於可以開船。',
          weather: { SHIP: 'SUNNY' },
          branches: [
            { headline: '再開一條卸貨道', summary: '碼頭多開一條通道，排隊的貨輪可以更快卸貨。', weather: { SHIP: 'SUNNY' } },
            { headline: '暫時只開半個碼頭', summary: '有一座吊車需要再檢查，貨輪得多等一會兒。', weather: { SHIP: 'STORMY' } },
            { headline: '碼頭加訂搬貨機器人', summary: '堆了兩天的貨要趕快搬完，機器人工坊接到一張急單。', weather: { ROBO: 'SUNNY' } },
          ],
        }),
      },
      {
        weight: 50,
        value: createOutcome(portAnchor, {
          id: 'STORY_PORT_DELAY',
          marketTone: 'BEAR',
          headline: '碼頭沒過檢查，再等一天',
          summary: '昨天颱風讓港口停航。今早發現吊車還沒修好，企鵝大貨輪得再等一天。',
          weather: { SHIP: 'STORMY' },
          branches: [
            { headline: '貨輪改去別的碼頭', summary: '改走別的港口要多花油錢，原本的貨也得晚點送到。', weather: { SHIP: 'STORMY' } },
            { headline: '先開一座小碼頭', summary: '搶修隊清出一個位置，排在最前面的貨輪可以先卸貨。', weather: { SHIP: 'SUNNY' } },
            { headline: '鮮奶改用冷藏車送', summary: '港口還在等修，鮮奶屋把附近的訂單改用冷藏車送到。', weather: { MILK: 'SUNNY', SHIP: 'STORMY' } },
          ],
        }),
      },
    ],
  },
  ROCKET_ORDER: {
    triggerEventId: 'E21',
    triggerBranchId: 'E21_REV',
    lead: {
      headline: '火箭有新訂單嗎？',
      summary: '有人說火箭社快接到新訂單。公司說還沒確定，明早才會說明。',
    },
    outcomes: [
      {
        weight: 50,
        value: createOutcome(rocketAnchor, {
          id: 'STORY_ROCKET_SIGNED',
          marketTone: 'BULL',
          headline: '火箭社真的接到新訂單',
          summary: '昨天有人說火箭社快接到新訂單。今早客人簽了字，請火箭社送一顆衛星上太空。',
          weather: { ROCKET: 'SUNNY' },
          branches: [
            { headline: '客人又加訂一次發射', summary: '同一位客人決定再送一顆衛星，火箭社又多了工作。', weather: { ROCKET: 'SUNNY' } },
            { headline: '發射日期往後移', summary: '衛星還沒裝好，客人請火箭社把發射日期往後排。', weather: { ROCKET: 'STORMY' } },
            { headline: '衛星還需要太陽能板', summary: '衛星到了太空也要用電，客人請太陽能電廠幫忙做電板。', weather: { SOLAR: 'SUNNY' } },
          ],
        }),
      },
      {
        weight: 50,
        value: createOutcome(rocketAnchor, {
          id: 'STORY_ROCKET_NO_ORDER',
          marketTone: 'BEAR',
          headline: '火箭訂單還沒談成',
          summary: '昨天有人說火箭社快接到新訂單。今早公司說客人還在比較價錢，這次沒簽字。',
          weather: { ROCKET: 'STORMY' },
          branches: [
            { headline: '客人改找別家發射', summary: '客人借到另一家的火箭，星空火箭社少了一次發射機會。', weather: { ROCKET: 'STORMY' } },
            { headline: '有學校來問小衛星', summary: '一群老師來詢問送小衛星的價錢，還要回去商量。', weather: { ROCKET: 'CLOUDY' } },
            { headline: '機器人工坊接到維修案', summary: '客人先修地面的搬運設備，機器人工坊接到維修訂單。', weather: { ROBO: 'SUNNY', ROCKET: 'STORMY' } },
          ],
        }),
      },
    ],
  },
  MILK_TASTING: {
    triggerEventId: 'E22',
    triggerBranchId: 'E22_REV',
    lead: {
      headline: '試喝很熱鬧，店家還在算',
      summary: '海外超市辦了鮮奶試喝。店家還在算運費，明早才知道會不會多訂。',
    },
    outcomes: [
      {
        weight: 50,
        value: createOutcome(milkAnchor, {
          id: 'STORY_MILK_REORDER',
          marketTone: 'BULL',
          headline: '試喝受歡迎，超市再訂鮮奶',
          summary: '昨天超市請大家試喝鮮奶。今早店家又訂了一批，請鮮奶屋下週送到。',
          weather: { MILK: 'SUNNY' },
          branches: [
            { headline: '隔壁分店也來訂', summary: '店家把試喝結果告訴另一家分店，鮮奶屋又收到一張訂單。', weather: { MILK: 'SUNNY' } },
            { headline: '冷藏櫃放不下那麼多', summary: '超市能放的鮮奶比想像中少，請鮮奶屋先送一半。', weather: { MILK: 'STORMY' } },
            { headline: '貨輪多留一格冷藏貨位', summary: '鮮奶要搭冷藏船出海，企鵝大貨輪多接到一趟運送。', weather: { SHIP: 'SUNNY' } },
          ],
        }),
      },
      {
        weight: 50,
        value: createOutcome(milkAnchor, {
          id: 'STORY_MILK_WAIT',
          marketTone: 'BEAR',
          headline: '試喝有好評，超市先等等',
          summary: '昨天超市請大家試喝鮮奶。今早店家說運費比想像中高，暫時維持原本的訂單。',
          weather: { MILK: 'STORMY' },
          branches: [
            { headline: '店家縮小下次訂單', summary: '店家想先賣完架上的鮮奶，下次請鮮奶屋少送一些。', weather: { MILK: 'STORMY' } },
            { headline: '附近早餐店來問鮮奶', summary: '有早餐店願意先試賣一小箱，鮮奶屋多了一個機會。', weather: { MILK: 'CLOUDY' } },
            { headline: '超市先換省電冰箱', summary: '超市想少花一點電費，請太陽能電廠來看屋頂能不能發電。', weather: { SOLAR: 'SUNNY', MILK: 'STORMY' } },
          ],
        }),
      },
    ],
  },
};

export function isStoryChainId(value: unknown): value is StoryChainId {
  return typeof value === 'string' && Object.hasOwn(MARKET_STORIES, value);
}

