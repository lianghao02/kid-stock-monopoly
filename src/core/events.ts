import { GAME_CONFIG, STOCK_ORDER } from './config.ts';
import { EXTRA_MARKET_EVENTS, MIDDAY_BREAKING_EVENTS } from './eventsExtra.ts';
import { nextFloat, pickOne, pickWeighted } from './rng.ts';
import { MARKET_STORIES } from './storyEvents.ts';
import type {
  MarketEvent,
  MarketTone,
  MiddayFollowup,
  RngState,
  SessionPeriod,
  StockId,
  StoryChainId,
  StoryProgress,
  WeatherDeltaTable,
  WeatherType,
} from './types.ts';

const STORY_CHAIN_IDS = Object.keys(MARKET_STORIES) as StoryChainId[];

/**
 * 基礎 24 則 Q 版白話原創新聞事件劇本（E01～E24），與 EXTRA_MARKET_EVENTS（E25～E48）合併為 48 則完整主新聞庫
 * - 六大分類每類精準 8 則；三種盤勢傾向 BULL / NEUTRAL / BEAR 各精準 16 則；四位主播各精準 12 則
 * - 所有文案 100% 國小中高年級白話，絕不出現大人股市術語（做多/做空/偏多/偏空/利多/利空/除息/停損等）
 * - 每則事件皆含 3 個盤中分支（ESCALATE 擴大 / REVERSAL 轉折 / SPILLOVER 連鎖），依故事線索採差異化權重
 */
const BASE_MARKET_EVENTS: readonly MarketEvent[] = [
  // ===================== 1. INTERNATIONAL（國際：4 則｜1 BULL, 2 NEUTRAL, 1 BEAR） =====================
  {
    id: 'E01',
    category: 'INTERNATIONAL',
    marketTone: 'BEAR',
    headline: '跨海運河大塞船',
    summary: '熱門海上航道突然塞住，貨輪排隊動彈不得，進口機器零件與火箭材料晚到，大家先搶買在地鮮奶。',
    anchorId: 'owl',
    anchorAnimal: '貓頭鷹主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'CLOUDY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E01_ESC',
        kind: 'ESCALATE',
        headline: '塞船隊伍拉長到三天',
        summary: '港口貨櫃越堆越高，貨輪運費卡住、機器人工坊與火箭社的零件繼續缺貨。',
        weight: 50,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E01_REV',
        kind: 'REVERSAL',
        headline: '拖船進場疏通但還沒通暢',
        summary: '搶修隊開始移開擱淺大船，不過排隊船隻太多，貨輪與工廠零件仍要多等一陣子。',
        weight: 22,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E01_SPI',
        kind: 'SPILLOVER',
        headline: '太陽能板零件也卡在海上',
        summary: '航道堵塞波及更多產業，連太陽能電廠的維修零件都延後送達。',
        weight: 28,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E02',
    category: 'INTERNATIONAL',
    marketTone: 'BULL',
    headline: '全球科技博覽會開幕',
    summary: '各國代表齊聚參觀新發明，機器人工坊與星空火箭社攤位大排長龍，詢問合作的人潮不斷。',
    anchorId: 'fox',
    anchorAnimal: '狐狸主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'CLOUDY',
      ROBO: 'SUNNY',
      ROCKET: 'SUNNY',
    },
    middayBranches: [
      {
        id: 'E02_ESC',
        kind: 'ESCALATE',
        headline: '展場再簽好幾筆海外訂單',
        summary: '體驗過展示機的海外買家非常滿意，現場決定把訂單數量加倍。',
        weight: 45,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'SUNNY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E02_REV',
        kind: 'REVERSAL',
        headline: '買家嫌太貴決定先比價',
        summary: '熱鬧看展後，部分買家覺得定價偏高，決定回去再想想，搶買氣氛降溫。',
        weight: 30,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E02_SPI',
        kind: 'SPILLOVER',
        headline: '綠能展區意外爆紅',
        summary: '各國來賓對太陽能電廠也很感興趣，順道參觀並預約合作會談。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E03',
    category: 'INTERNATIONAL',
    marketTone: 'NEUTRAL',
    headline: '海外新關稅上路',
    summary: '部分外國商品開始加收進口費，需要出國運貨的貨輪與火箭零件變貴，但本地鮮奶和綠能反而更吃香。',
    anchorId: 'penguin',
    anchorAnimal: '企鵝主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'SUNNY',
      SHIP: 'STORMY',
      ROBO: 'CLOUDY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E03_ESC',
        kind: 'ESCALATE',
        headline: '本地採購潮持續加溫',
        summary: '商店改買本地牛奶和本地電力，不過遠洋貨運依然冷清。',
        weight: 40,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E03_REV',
        kind: 'REVERSAL',
        headline: '部分零件獲准免收費用',
        summary: '協商小組宣布高科技零件暫緩收費，火箭與貨輪鬆口氣，但本地漲勢跟著收斂。',
        weight: 35,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E03_SPI',
        kind: 'SPILLOVER',
        headline: '工廠加速改用本地機器人',
        summary: '為節省海外運費，廠商改向機器人工坊訂購自動化設備，航運壓力加大。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'SUNNY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E04',
    category: 'INTERNATIONAL',
    marketTone: 'NEUTRAL',
    headline: '國際油價大幅上漲',
    summary: '世界各國搶買燃料，讓貨輪和火箭花更多油錢，但不用燒油的太陽能電廠變得超受歡迎！',
    anchorId: 'owl',
    anchorAnimal: '貓頭鷹主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'SUNNY',
      SHIP: 'STORMY',
      ROBO: 'CLOUDY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E04_ESC',
        kind: 'ESCALATE',
        headline: '各國搶建太陽能省油錢',
        summary: '油價居高不下，太陽能新訂單湧進，但貨輪和火箭的燃料開銷越來越重。',
        weight: 42,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'SUNNY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E04_REV',
        kind: 'REVERSAL',
        headline: '產油國宣布增加供應',
        summary: '下午傳來燃料供應增加的消息，貨輪成本壓力減輕，太陽能漲勢暫時歇口氣。',
        weight: 33,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E04_SPI',
        kind: 'SPILLOVER',
        headline: '送奶車運費變貴但省電機器人熱賣',
        summary: '油價上漲讓冷鏈送貨成本變高，但太陽能跟省電機器人更受歡迎。',
        weight: 25,
        weatherByStock: {
          MILK: 'STORMY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'SUNNY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },

  // ===================== 2. DISASTER（天災：4 則｜1 BULL, 1 NEUTRAL, 2 BEAR） =====================
  {
    id: 'E05',
    category: 'DISASTER',
    marketTone: 'BEAR',
    headline: '強烈颱風直撲港口',
    summary: '大風大雨逼近海岸，港口宣布暫停開船、太陽能發電減少、火箭發射喊卡，大家先去買鮮奶防颱。',
    anchorId: 'penguin',
    anchorAnimal: '企鵝主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'STORMY',
      SHIP: 'STORMY',
      ROBO: 'CLOUDY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E05_ESC',
        kind: 'ESCALATE',
        headline: '暴風圈龜速滯留海上',
        summary: '風雨比預報停留更久，港口繼續關閉，貨輪與發射基地都要等天晴才能檢查。',
        weight: 50,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E05_REV',
        kind: 'REVERSAL',
        headline: '風雨稍弱但港口仍待檢修',
        summary: '颱風中心稍微偏北，雨勢變小了，但碼頭吊車還要檢查安全，復航還要再等等。',
        weight: 22,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E05_SPI',
        kind: 'SPILLOVER',
        headline: '停電影響工廠趕工進度',
        summary: '外圍強風吹斷部分電線，不只電廠受影響，連機器人工坊也暫時改用備用電。',
        weight: 28,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E06',
    category: 'DISASTER',
    marketTone: 'NEUTRAL',
    headline: '罕見酷暑大熱浪',
    summary: '連續高溫創紀錄！冷飲鮮奶賣到缺貨、烈日讓太陽能發電量創新高，但高溫對流讓火箭延後測試。',
    anchorId: 'shiba',
    anchorAnimal: '柴犬主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'SUNNY',
      SHIP: 'SUNNY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E06_ESC',
        kind: 'ESCALATE',
        headline: '下午氣溫衝上歷史新高',
        summary: '冰涼鮮奶持續搶購、太陽能發電滿載，但高溫讓工廠散熱困難、火箭測試再延。',
        weight: 42,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E06_REV',
        kind: 'REVERSAL',
        headline: '午後雷陣雨瞬間降溫',
        summary: '突然下起清涼陣雨，太陽被雲遮住，冷飲熱度退燒，工廠與火箭散熱壓力解除。',
        weight: 33,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'STORMY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E06_SPI',
        kind: 'SPILLOVER',
        headline: '海上風浪平穩貨輪準點',
        summary: '大晴天讓遠洋航線暢通無阻，貨輪運送順利，但火箭基地仍因酷熱暫停作業。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E07',
    category: 'DISASTER',
    marketTone: 'BEAR',
    headline: '近海地震震動工業區',
    summary: '清晨發生有感地震，工廠和發射場立刻停下來檢查機器安全，碼頭也暫停裝貨確認結構。',
    anchorId: 'owl',
    anchorAnimal: '貓頭鷹主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E07_ESC',
        kind: 'ESCALATE',
        headline: '餘震不斷檢查時間拉長',
        summary: '為了確保每台機器都安全無虞，工廠與港口宣布今天先不復工，繼續全面安檢。',
        weight: 48,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E07_REV',
        kind: 'REVERSAL',
        headline: '多數建築平安但精密儀器重調',
        summary: '好消息是廠房結構沒受損，但機器人和火箭的精密設備還要重新校準一兩天。',
        weight: 24,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E07_SPI',
        kind: 'SPILLOVER',
        headline: '民眾囤買保久奶以防萬一',
        summary: '大家擔心停水停電，超商鮮奶與飲品熱賣，但其他工業與航運仍一片低迷。',
        weight: 28,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E08',
    category: 'DISASTER',
    marketTone: 'BULL',
    headline: '雨季過後大放晴好天氣',
    summary: '連日陰雨終於放晴！陽光充沛讓太陽能發電衝高、海上風平浪靜貨輪全速啟航，火箭也迎來最佳發射窗。',
    anchorId: 'penguin',
    anchorAnimal: '企鵝主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'SUNNY',
      SHIP: 'SUNNY',
      ROBO: 'CLOUDY',
      ROCKET: 'SUNNY',
    },
    middayBranches: [
      {
        id: 'E08_ESC',
        kind: 'ESCALATE',
        headline: '晴朗無雲天氣持續整週',
        summary: '氣象站預報接下來幾天都是好天氣，電廠、貨輪與火箭基地士氣大振！',
        weight: 46,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E08_REV',
        kind: 'REVERSAL',
        headline: '傍晚起霧能見度稍微下降',
        summary: '海邊飄來薄霧，火箭發射延後幾小時觀察，太陽能發電也稍微減少。',
        weight: 29,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E08_SPI',
        kind: 'SPILLOVER',
        headline: '郊遊人潮帶動鮮奶大賣',
        summary: '好天氣讓大家出門野餐，冰鮮奶銷量跟著變好，綠能和貨輪表現穩健。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },

  // ===================== 3. MANMADE（人禍：4 則｜1 BULL, 1 NEUTRAL, 2 BEAR） =====================
  {
    id: 'E09',
    category: 'MANMADE',
    marketTone: 'BEAR',
    headline: '工廠倉庫誤觸警報停工',
    summary: '機器人工坊倉儲人員操作失誤，導致零件盤點全亂掉，連帶讓等著拿零件的火箭社也跟著停擺。',
    anchorId: 'fox',
    anchorAnimal: '狐狸主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E09_ESC',
        kind: 'ESCALATE',
        headline: '清點發現一批重要零件損壞',
        summary: '工程師檢查後確認有零件受損要重做，交貨期往後延，合作夥伴都很擔心。',
        weight: 50,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E09_REV',
        kind: 'REVERSAL',
        headline: '找出備用庫存但產量減半',
        summary: '倉庫角落找到部分備用零件，沒有完全停擺，但今天能交出的貨只有原本一半。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E09_SPI',
        kind: 'SPILLOVER',
        headline: '大家先轉向民生與綠能避風頭',
        summary: '擔心科技供應鏈出狀況，大家把錢轉去民生鮮奶，科技和航運依然冷清。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E10',
    category: 'MANMADE',
    marketTone: 'BEAR',
    headline: '科技園區網路大當機',
    summary: '工程人員更新設定出錯，造成多個系統斷線，電廠監控、機器人連線、港口報關和火箭測試全部卡住！',
    anchorId: 'owl',
    anchorAnimal: '貓頭鷹主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'STORMY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E10_ESC',
        kind: 'ESCALATE',
        headline: '系統修復比預期還要慢',
        summary: '備份檔案還原花了好幾個小時，下午電廠監控、港口和工廠依舊大排長龍。',
        weight: 48,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E10_REV',
        kind: 'REVERSAL',
        headline: '部分線路恢復但還在測試',
        summary: '工程師先救回基礎電力監控，但港口和火箭系統還要等完整檢查才敢重開。',
        weight: 24,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E10_SPI',
        kind: 'SPILLOVER',
        headline: '實體超商照常開門鮮奶熱賣',
        summary: '網路卡住讓大家改到附近商店現金買東西，民生鮮奶小漲，其他科技業仍承壓。',
        weight: 28,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E11',
    category: 'MANMADE',
    marketTone: 'NEUTRAL',
    headline: '鮮奶包裝印錯日期緊急回收',
    summary: '哞哞鮮奶屋一批紙盒印錯有效日期，雖然牛奶沒壞，仍主動全面回收重印；同時大家改去關注科技新品。',
    anchorId: 'shiba',
    anchorAnimal: '柴犬主播',
    openWeatherByStock: {
      MILK: 'STORMY',
      SOLAR: 'CLOUDY',
      SHIP: 'CLOUDY',
      ROBO: 'SUNNY',
      ROCKET: 'CLOUDY',
    },
    middayBranches: [
      {
        id: 'E11_ESC',
        kind: 'ESCALATE',
        headline: '回收範圍擴大影響本週出貨',
        summary: '工廠花時間重新換裝，鮮奶貨架空了好幾排，部分預算轉往機器人與貨輪。',
        weight: 38,
        weatherByStock: {
          MILK: 'STORMY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E11_REV',
        kind: 'REVERSAL',
        headline: '誠實道歉並快速換新獲好評',
        summary: '鮮奶屋火速補上新包裝並附贈貼紙，家長誇獎很負責任，買氣慢慢回來。',
        weight: 34,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E11_SPI',
        kind: 'SPILLOVER',
        headline: '智慧檢驗機器人接到急單',
        summary: '食品廠紛紛訂購自動檢查日期的機器人，但鮮奶屋本週成本仍變高。',
        weight: 28,
        weatherByStock: {
          MILK: 'STORMY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E12',
    category: 'MANMADE',
    marketTone: 'BULL',
    headline: '老舊碼頭整修完工重新啟用',
    summary: '先前誤工的碼頭終於全部修好並換上自動裝卸設備，企鵝大貨輪載貨速度變快，機器人工坊也收到維修獎金！',
    anchorId: 'penguin',
    anchorAnimal: '企鵝主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'SUNNY',
      ROBO: 'SUNNY',
      ROCKET: 'CLOUDY',
    },
    middayBranches: [
      {
        id: 'E12_ESC',
        kind: 'ESCALATE',
        headline: '新碼頭首日吞吐量破紀錄',
        summary: '自動化吊車超順暢，貨輪排隊時間砍半，連帶讓火箭零件更快運到基地！',
        weight: 48,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'SUNNY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E12_REV',
        kind: 'REVERSAL',
        headline: '新設備小當機暫停半小時',
        summary: '剛啟用的自動吊車偶爾感應不靈，工程師現場微調，漲勢先停下來觀察。',
        weight: 27,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E12_SPI',
        kind: 'SPILLOVER',
        headline: '碼頭加裝太陽能屋頂供電',
        summary: '新碼頭順便向太陽能電廠採購發電屋頂，綠能股跟著收到好消息。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },

  // ===================== 4. POLITICS（政治：4 則｜2 BULL, 1 NEUTRAL, 1 BEAR） =====================
  {
    id: 'E13',
    category: 'POLITICS',
    marketTone: 'BULL',
    headline: '政府推出綠能與校園營養補助',
    summary: '新政策鼓勵學校天天喝鮮奶、屋頂裝太陽能板，兩大民生與綠能產業立刻收到滿滿訂單！',
    anchorId: 'shiba',
    anchorAnimal: '柴犬主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'SUNNY',
      SHIP: 'CLOUDY',
      ROBO: 'CLOUDY',
      ROCKET: 'CLOUDY',
    },
    middayBranches: [
      {
        id: 'E13_ESC',
        kind: 'ESCALATE',
        headline: '補助名單再增加一百所學校',
        summary: '預算順利通過並擴大實施，鮮奶屋和太陽能電廠預計接下來幾個月都會很忙。',
        weight: 48,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E13_REV',
        kind: 'REVERSAL',
        headline: '補助辦法下季才會正式撥款',
        summary: '細節公文還沒發下來，廠商說收入要等下個月才看得到，大家先冷靜觀望。',
        weight: 27,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E13_SPI',
        kind: 'SPILLOVER',
        headline: '學校同步添購教學機器人',
        summary: '教育補助順帶納入了程式課教具，機器人工坊意外多出一筆校園大單。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E14',
    category: 'POLITICS',
    marketTone: 'BULL',
    headline: '國家太空與科技五年大計畫',
    summary: '科學部宣布擴大支持太空探險與智慧機器人研發，星空火箭社和機器人工坊成為最大亮點！',
    anchorId: 'fox',
    anchorAnimal: '狐狸主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'CLOUDY',
      ROBO: 'SUNNY',
      ROCKET: 'SUNNY',
    },
    middayBranches: [
      {
        id: 'E14_ESC',
        kind: 'ESCALATE',
        headline: '首波研究經費確定提前撥發',
        summary: '研發團隊今天就能領到第一批補助，火箭與機器人股價買氣強勁！',
        weight: 44,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E14_REV',
        kind: 'REVERSAL',
        headline: '議員要求先看安全測試報告',
        summary: '審查會提醒要先通過安全檢測才能領全額，火箭社股價先拉回整理。',
        weight: 31,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E14_SPI',
        kind: 'SPILLOVER',
        headline: '火箭發射場改用太陽能供電',
        summary: '新計畫強調環保太空，太陽能電廠也拿下一份長期的基地供電合約。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E15',
    category: 'POLITICS',
    marketTone: 'NEUTRAL',
    headline: '環保新規定上路幾家歡樂幾家愁',
    summary: '環保署宣布獎勵綠色發電與環保牧場，但貨輪和火箭社要花錢加裝減碳過濾設備！',
    anchorId: 'owl',
    anchorAnimal: '貓頭鷹主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'SUNNY',
      SHIP: 'STORMY',
      ROBO: 'CLOUDY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E15_ESC',
        kind: 'ESCALATE',
        headline: '環保補助加碼同時提前抽查排氣',
        summary: '綠能和鮮奶屋拿到環保標章獎勵，但貨輪與火箭的設備改裝壓力更大。',
        weight: 42,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E15_REV',
        kind: 'REVERSAL',
        headline: '給予工廠與貨輪多三個月緩衝期',
        summary: '主管機關同意延後檢查，貨輪與火箭鬆一口氣，綠能漲幅跟著收斂。',
        weight: 33,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E15_SPI',
        kind: 'SPILLOVER',
        headline: '減碳感測機器人接到工廠急單',
        summary: '許多工廠向機器人工坊訂購自動偵測排氣的機器人，但貨輪支出仍增加。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'SUNNY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E16',
    category: 'POLITICS',
    marketTone: 'NEUTRAL',
    headline: '港口稅率與電價調整聽證會',
    summary: '各方正在討論調降航運費用、同時稍微調降綠能收購價，企鵝大貨輪開心，但太陽能電廠得精打細算。',
    anchorId: 'penguin',
    anchorAnimal: '企鵝主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'STORMY',
      SHIP: 'SUNNY',
      ROBO: 'CLOUDY',
      ROCKET: 'CLOUDY',
    },
    middayBranches: [
      {
        id: 'E16_ESC',
        kind: 'ESCALATE',
        headline: '新版費率草案獲得多數支持',
        summary: '貨輪省下不少港口費，但太陽能售電價格確實微幅調降。',
        weight: 40,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'STORMY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E16_REV',
        kind: 'REVERSAL',
        headline: '太陽能業者爭取維持原價',
        summary: '聽證會後決定保留部分綠能補助，電廠鬆口氣，貨輪的好消息也先暫緩。',
        weight: 35,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E16_SPI',
        kind: 'SPILLOVER',
        headline: '省下的預算轉投本地食品業',
        summary: '會場同步討論支援本地牧場，鮮奶屋受惠，但科技股欠缺新題材。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'STORMY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },

  // ===================== 5. ECONOMY（經濟：4 則｜1 BULL, 1 NEUTRAL, 2 BEAR） =====================
  {
    id: 'E17',
    category: 'ECONOMY',
    marketTone: 'BULL',
    headline: '央行降息鼓勵大家買東西',
    summary: '銀行借錢利息變便宜了！企業更願意擴張、家庭也多出零用錢消費，科技與太空人氣最旺！',
    anchorId: 'fox',
    anchorAnimal: '狐狸主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'SUNNY',
      ROBO: 'SUNNY',
      ROCKET: 'SUNNY',
    },
    middayBranches: [
      {
        id: 'E17_ESC',
        kind: 'ESCALATE',
        headline: '各大賣場與網購訂單齊增',
        summary: '買氣比預期更熱絡，貨輪忙著送貨、火箭與機器人也吸引滿滿資金。',
        weight: 46,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'SUNNY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E17_REV',
        kind: 'REVERSAL',
        headline: '專家提醒別太快過度樂觀',
        summary: '經濟學家說降息效果需要幾個月才會完全顯現，下午追價力道減弱。',
        weight: 29,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E17_SPI',
        kind: 'SPILLOVER',
        headline: '低利息帶動家庭裝設太陽能',
        summary: '許多家庭趁利息便宜分期安裝太陽能屋頂，綠能與民生同步穩健。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E18',
    category: 'ECONOMY',
    marketTone: 'BEAR',
    headline: '銀行升息大家花錢變謹慎',
    summary: '把錢存銀行利息變高了，很多人決定先存現金不急著買股票，高波動科技與借錢建廠的產業首當其衝。',
    anchorId: 'owl',
    anchorAnimal: '貓頭鷹主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'STORMY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E18_ESC',
        kind: 'ESCALATE',
        headline: '企業宣布暫緩新投資計畫',
        summary: '借錢成本變貴，許多公司決定先省錢過冬，科技與航運下午繼續承壓。',
        weight: 48,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E18_REV',
        kind: 'REVERSAL',
        headline: '銀行表示今年只升這一次',
        summary: '消息稍微安撫大家緊張情緒，民生與電廠止穩，但科技與太空仍缺乏買氣。',
        weight: 27,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E18_SPI',
        kind: 'SPILLOVER',
        headline: '大家改買便宜必需品省預算',
        summary: '非必要科技商品賣不動，但每天都要喝的鮮奶撐住人氣。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E19',
    category: 'ECONOMY',
    marketTone: 'BEAR',
    headline: '景氣燈號轉藍訂單變少',
    summary: '最新調查顯示商店進貨變慢、大家買東西縮手，貨輪載貨量下滑、工廠產能也跟著變鬆。',
    anchorId: 'shiba',
    anchorAnimal: '柴犬主播',
    openWeatherByStock: {
      MILK: 'STORMY',
      SOLAR: 'STORMY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E19_ESC',
        kind: 'ESCALATE',
        headline: '多家公司下修本季營收目標',
        summary: '訂單真的比想像中冷清，大家開始擔心庫存賣不完，賣出的人變多了。',
        weight: 48,
        weatherByStock: {
          MILK: 'STORMY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E19_REV',
        kind: 'REVERSAL',
        headline: '商會討論促銷方案但尚未拍板',
        summary: '雖然傳出可能會辦促銷，但還沒看到實際買氣，多數股票仍在低檔整理。',
        weight: 27,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E19_SPI',
        kind: 'SPILLOVER',
        headline: '公共綠能長約成為少數避風港',
        summary: '太陽能電廠因有長期固定合約相對抗跌，但其他科技與航運都不太好過。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E20',
    category: 'ECONOMY',
    marketTone: 'NEUTRAL',
    headline: '原物料漲價但賣場特賣熱鬧',
    summary: '金屬和飼料變貴讓鮮奶屋與機器人工坊成本上升，不過週末促銷讓貨輪出貨量變多！',
    anchorId: 'fox',
    anchorAnimal: '狐狸主播',
    openWeatherByStock: {
      MILK: 'STORMY',
      SOLAR: 'CLOUDY',
      SHIP: 'SUNNY',
      ROBO: 'STORMY',
      ROCKET: 'SUNNY',
    },
    middayBranches: [
      {
        id: 'E20_ESC',
        kind: 'ESCALATE',
        headline: '成本壓力讓工廠考慮調漲價格',
        summary: '原物料價格居高不下，鮮奶和機器人成本變重，但貨輪運量亮眼。',
        weight: 38,
        weatherByStock: {
          MILK: 'STORMY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E20_REV',
        kind: 'REVERSAL',
        headline: '大盤商降價清倉原料回跌',
        summary: '原料價格突然回穩，鮮奶和機器人喘口氣，先前追高的火箭則小幅拉回。',
        weight: 37,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E20_SPI',
        kind: 'SPILLOVER',
        headline: '綠電價格持穩吸引穩健買盤',
        summary: '在漲價潮裡太陽能電廠成本最穩定，大家改買穩健股觀望。',
        weight: 25,
        weatherByStock: {
          MILK: 'STORMY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },

  // ===================== 6. CORPORATE（公司營運：4 則｜2 BULL, 1 NEUTRAL, 1 BEAR） =====================
  {
    id: 'E21',
    category: 'CORPORATE',
    marketTone: 'BULL',
    headline: '星空火箭社試射圓滿成功',
    summary: '新型環保火箭一飛沖天並精準回收！現場掌聲雷動，合作製造零件的機器人工坊也一起慶祝！',
    anchorId: 'shiba',
    anchorAnimal: '柴犬主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'CLOUDY',
      ROBO: 'SUNNY',
      ROCKET: 'SUNNY',
    },
    middayBranches: [
      {
        id: 'E21_ESC',
        kind: 'ESCALATE',
        headline: '衛星公司搶簽明年發射合約',
        summary: '看到回收這麼穩定，多家太空客戶立刻排隊預約明年的發射檔期！',
        weight: 45,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E21_REV',
        kind: 'REVERSAL',
        headline: '慶祝過後大家先賣出一點鎖定賺到的錢',
        summary: '早盤漲得很快，部分投資人覺得好消息已經反映差不多了，下午開始小幅賣出。',
        weight: 30,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E21_SPI',
        kind: 'SPILLOVER',
        headline: '太空站加訂高效率太陽能板',
        summary: '火箭帶上去的新衛星需要太陽能板，太陽能電廠也接到合作邀請。',
        weight: 25,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'SUNNY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E22',
    category: 'CORPORATE',
    marketTone: 'BULL',
    headline: '哞哞鮮奶屋與貨輪聯手外銷',
    summary: '哞哞鮮奶屋推出超受歡迎的風味牛奶，交給企鵝大貨輪賣到海外超市，兩家公司同時報喜！',
    anchorId: 'penguin',
    anchorAnimal: '企鵝主播',
    openWeatherByStock: {
      MILK: 'SUNNY',
      SOLAR: 'CLOUDY',
      SHIP: 'SUNNY',
      ROBO: 'CLOUDY',
      ROCKET: 'CLOUDY',
    },
    middayBranches: [
      {
        id: 'E22_ESC',
        kind: 'ESCALATE',
        headline: '海外試喝大受歡迎緊急加訂三船',
        summary: '當地小朋友超愛新口味，超市緊急追單，貨輪與鮮奶屋雙雙加開產線！',
        weight: 48,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E22_REV',
        kind: 'REVERSAL',
        headline: '冷鏈運費比預期高一點',
        summary: '銷量雖不錯，但冷藏貨櫃租金不便宜，大家先停下來算算真正能賺多少。',
        weight: 27,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
      {
        id: 'E22_SPI',
        kind: 'SPILLOVER',
        headline: '工廠採購太陽能冷鏈節電設備',
        summary: '鮮奶屋為了省冷氣電費，向太陽能電廠訂購綠電方案。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'SUNNY',
          SHIP: 'CLOUDY',
          ROBO: 'CLOUDY',
          ROCKET: 'CLOUDY',
        },
      },
    ],
  },
  {
    id: 'E23',
    category: 'CORPORATE',
    marketTone: 'BEAR',
    headline: '明星新產品延期且虧損擴大',
    summary: '機器人工坊與星空火箭社雙雙宣布新產品測試不過關、要延後半年推出，大家對高價科技股信心大減。',
    anchorId: 'fox',
    anchorAnimal: '狐狸主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'CLOUDY',
      SHIP: 'STORMY',
      ROBO: 'STORMY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E23_ESC',
        kind: 'ESCALATE',
        headline: '原定買家改找別家供應商',
        summary: '因為交不出貨，大客戶決定先取消部分預購，科技與太空股賣壓沉重。',
        weight: 50,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'STORMY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E23_REV',
        kind: 'REVERSAL',
        headline: '團隊找到原因但重測還需數週',
        summary: '工程師說問題修得起來，只是上市時間確定變晚，市場態度依然偏冷。',
        weight: 24,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'CLOUDY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E23_SPI',
        kind: 'SPILLOVER',
        headline: '零件沒出貨讓貨輪也空艙',
        summary: '原本要幫工廠運新品的企鵝大貨輪也少了一批貨，只剩鮮奶穩住平盤。',
        weight: 26,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'STORMY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
  {
    id: 'E24',
    category: 'CORPORATE',
    marketTone: 'NEUTRAL',
    headline: '各公司公布季報表現兩極',
    summary: '太陽能電廠與機器人工坊賺得比預期多，但企鵝大貨輪與星空火箭社花費太高、獲利不如預期！',
    anchorId: 'shiba',
    anchorAnimal: '柴犬主播',
    openWeatherByStock: {
      MILK: 'CLOUDY',
      SOLAR: 'SUNNY',
      SHIP: 'STORMY',
      ROBO: 'SUNNY',
      ROCKET: 'STORMY',
    },
    middayBranches: [
      {
        id: 'E24_ESC',
        kind: 'ESCALATE',
        headline: '買盤集中湧向績優兩家公司',
        summary: '大家把表現不佳的股票換成賺錢的太陽能和機器人，強弱差距越拉越大。',
        weight: 42,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'SUNNY',
          SHIP: 'STORMY',
          ROBO: 'SUNNY',
          ROCKET: 'STORMY',
        },
      },
      {
        id: 'E24_REV',
        kind: 'REVERSAL',
        headline: '落後公司宣布砍開銷拼反彈',
        summary: '貨輪與火箭社提出省錢改革計畫，買氣稍微回流，績優股則高檔休息。',
        weight: 33,
        weatherByStock: {
          MILK: 'CLOUDY',
          SOLAR: 'CLOUDY',
          SHIP: 'SUNNY',
          ROBO: 'CLOUDY',
          ROCKET: 'SUNNY',
        },
      },
      {
        id: 'E24_SPI',
        kind: 'SPILLOVER',
        headline: '穩健鮮奶財報平穩受稱讚',
        summary: '鮮奶屋雖然沒大爆發，但穩定賺錢讓人安心，小幅吸引避險資金。',
        weight: 25,
        weatherByStock: {
          MILK: 'SUNNY',
          SOLAR: 'CLOUDY',
          SHIP: 'STORMY',
          ROBO: 'CLOUDY',
          ROCKET: 'STORMY',
        },
      },
    ],
  },
];

/** 48 則完整主新聞庫（E01～E48，六大分類各 8 則，BULL/NEUTRAL/BEAR 各 16 則） */
export const MARKET_EVENTS: readonly MarketEvent[] = [
  ...BASE_MARKET_EVENTS,
  ...EXTRA_MARKET_EVENTS,
];

export { MIDDAY_BREAKING_EVENTS };

/**
 * 單層新聞氣象權重池（總權重嚴格 = 100，無額外市場雜訊）
 * - SUNNY（好消息）下 P(delta <= 0) 全數精準設計為 13.0%（10%～15% 正中央）
 * - 三拍分層振幅（OPEN > MIDDAY > CLOSE），避免 30 拍撞牆，且高星標準差 >= 1.8x 低星
 */
export const SESSION_DELTA_POOLS: Readonly<Record<SessionPeriod, WeatherDeltaTable>> = {
  OPEN: {
    1: {
      SUNNY: [
        { value: 10, weight: 87 },
        { value: 0, weight: 11 },
        { value: -10, weight: 2 },
      ],
      CLOUDY: [
        { value: 10, weight: 8 },
        { value: 0, weight: 84 },
        { value: -10, weight: 8 },
      ],
      STORMY: [
        { value: 10, weight: 4 },
        { value: 0, weight: 30 },
        { value: -10, weight: 66 },
      ],
    },
    2: {
      SUNNY: [
        { value: 20, weight: 40 },
        { value: 10, weight: 47 },
        { value: 0, weight: 9 },
        { value: -10, weight: 4 },
      ],
      CLOUDY: [
        { value: 10, weight: 25 },
        { value: 0, weight: 50 },
        { value: -10, weight: 25 },
      ],
      STORMY: [
        { value: 10, weight: 3 },
        { value: 0, weight: 12 },
        { value: -10, weight: 45 },
        { value: -20, weight: 40 },
      ],
    },
    3: {
      SUNNY: [
        { value: 30, weight: 30 },
        { value: 20, weight: 36 },
        { value: 10, weight: 21 },
        { value: 0, weight: 6 },
        { value: -10, weight: 5 },
        { value: -20, weight: 2 },
      ],
      CLOUDY: [
        { value: 20, weight: 16 },
        { value: 10, weight: 20 },
        { value: 0, weight: 28 },
        { value: -10, weight: 20 },
        { value: -20, weight: 16 },
      ],
      STORMY: [
        { value: 10, weight: 3 },
        { value: 0, weight: 8 },
        { value: -10, weight: 22 },
        { value: -20, weight: 36 },
        { value: -30, weight: 31 },
      ],
    },
  },
  MIDDAY: {
    1: {
      SUNNY: [
        { value: 10, weight: 87 },
        { value: 0, weight: 11 },
        { value: -10, weight: 2 },
      ],
      CLOUDY: [
        { value: 10, weight: 6 },
        { value: 0, weight: 88 },
        { value: -10, weight: 6 },
      ],
      STORMY: [
        { value: 10, weight: 4 },
        { value: 0, weight: 32 },
        { value: -10, weight: 64 },
      ],
    },
    2: {
      SUNNY: [
        { value: 20, weight: 34 },
        { value: 10, weight: 53 },
        { value: 0, weight: 9 },
        { value: -10, weight: 4 },
      ],
      CLOUDY: [
        { value: 10, weight: 21 },
        { value: 0, weight: 58 },
        { value: -10, weight: 21 },
      ],
      STORMY: [
        { value: 10, weight: 3 },
        { value: 0, weight: 14 },
        { value: -10, weight: 48 },
        { value: -20, weight: 35 },
      ],
    },
    3: {
      SUNNY: [
        { value: 30, weight: 28 },
        { value: 20, weight: 35 },
        { value: 10, weight: 24 },
        { value: 0, weight: 6 },
        { value: -10, weight: 5 },
        { value: -20, weight: 2 },
      ],
      CLOUDY: [
        { value: 20, weight: 16 },
        { value: 10, weight: 19 },
        { value: 0, weight: 30 },
        { value: -10, weight: 19 },
        { value: -20, weight: 16 },
      ],
      STORMY: [
        { value: 10, weight: 4 },
        { value: 0, weight: 10 },
        { value: -10, weight: 32 },
        { value: -20, weight: 36 },
        { value: -30, weight: 18 },
      ],
    },
  },
  CLOSE: {
    1: {
      SUNNY: [
        { value: 10, weight: 87 },
        { value: 0, weight: 11 },
        { value: -10, weight: 2 },
      ],
      CLOUDY: [
        { value: 10, weight: 5 },
        { value: 0, weight: 90 },
        { value: -10, weight: 5 },
      ],
      STORMY: [
        { value: 10, weight: 4 },
        { value: 0, weight: 34 },
        { value: -10, weight: 62 },
      ],
    },
    2: {
      SUNNY: [
        { value: 20, weight: 20 },
        { value: 10, weight: 67 },
        { value: 0, weight: 10 },
        { value: -10, weight: 3 },
      ],
      CLOUDY: [
        { value: 10, weight: 17 },
        { value: 0, weight: 66 },
        { value: -10, weight: 17 },
      ],
      STORMY: [
        { value: 10, weight: 3 },
        { value: 0, weight: 16 },
        { value: -10, weight: 57 },
        { value: -20, weight: 24 },
      ],
    },
    3: {
      SUNNY: [
        { value: 30, weight: 15 },
        { value: 20, weight: 38 },
        { value: 10, weight: 34 },
        { value: 0, weight: 7 },
        { value: -10, weight: 4 },
        { value: -20, weight: 2 },
      ],
      CLOUDY: [
        { value: 20, weight: 12 },
        { value: 10, weight: 18 },
        { value: 0, weight: 40 },
        { value: -10, weight: 18 },
        { value: -20, weight: 12 },
      ],
      STORMY: [
        { value: 10, weight: 4 },
        { value: 0, weight: 12 },
        { value: -10, weight: 42 },
        { value: -20, weight: 42 },
      ],
    },
  },
} as const;

/**
 * 不放回抽出當日主事件（用盡 24 則時自動重置全池續抽）：
 * - 若指定 targetTone（由 5 天盤勢段驅動），同向事件賦予 matchWeight，異向仍保留權重 1（確保偶有反向驚喜）
 */
export function drawDailyEvent(
  rng: RngState,
  usedEventIds: readonly string[],
  targetTone?: MarketTone,
  matchWeight: number = GAME_CONFIG.regimeMatchWeight,
): { readonly event: MarketEvent; readonly rng: RngState } {
  const usedSet = new Set(usedEventIds);
  const remaining = MARKET_EVENTS.filter((item) => !usedSet.has(item.id));
  const candidates = remaining.length > 0 ? remaining : MARKET_EVENTS;

  if (!targetTone || matchWeight <= 1) {
    const [event, nextRng] = pickOne(rng, candidates);
    return { event, rng: nextRng };
  }

  const weighted = candidates.map((item) => ({
    value: item,
    weight: item.marketTone === targetTone ? matchWeight : 1,
  }));
  const [event, nextRng] = pickWeighted(rng, weighted);
  return { event, rng: nextRng };
}

/** 依盤中分支權重抽出當日盤中快訊（ESCALATE / REVERSAL / SPILLOVER） */
export function drawMiddayFollowup(
  rng: RngState,
  event: MarketEvent,
): { readonly followup: MiddayFollowup; readonly rng: RngState } {
  const weighted = event.middayBranches.map((branch) => ({
    value: branch,
    weight: branch.weight,
  }));
  const [followup, nextRng] = pickWeighted(rng, weighted);
  return { followup, rng: nextRng };
}

/** 不放回抽出一則獨立盤中突發插播（B01～B12，用盡自動重置全池） */
export function drawMiddayBreaking(
  rng: RngState,
  usedEventIds: readonly string[] = [],
): { readonly followup: MiddayFollowup; readonly rng: RngState } {
  const usedSet = new Set(usedEventIds);
  const remaining = MIDDAY_BREAKING_EVENTS.filter((item) => !usedSet.has(item.id));
  const candidates = remaining.length > 0 ? remaining : MIDDAY_BREAKING_EVENTS;
  const [followup, nextRng] = pickOne(rng, candidates);
  return { followup, rng: nextRng };
}

/** 續篇佔隔日頭條一次抽選，沒有待續故事就照常從主池抽。 */
export function drawOpeningEvent(
  rng: RngState,
  usedEventIds: readonly string[],
  tone: MarketTone,
  day: number,
  story: StoryProgress | null,
): { readonly event: MarketEvent; readonly rng: RngState; readonly story: StoryProgress | null } {
  if (story?.status === 'PENDING' && story.startedDay + 1 === day) {
    const [event, nextRng] = pickWeighted(rng, MARKET_STORIES[story.chainId].outcomes);
    return {
      event: { ...event, storyChainId: story.chainId },
      rng: nextRng,
      story: { status: 'COMPLETE' },
    };
  }
  return { ...drawDailyEvent(rng, usedEventIds, tone), story };
}

/**
 * 先抽出已發生的盤中快訊，再記錄明早要追蹤的題目（此時不抽結局）。
 * - 若未觸發兩日事件鏈且非續篇結局日（且為新版 v4 局 story !== null），
 *   以 GAME_CONFIG.middayBreakingChance 機率改抽獨立「盤中突發插播」，打破背題感。
 */
export function drawMiddayNews(
  rng: RngState,
  event: MarketEvent,
  day: number,
  maxDays: number,
  story: StoryProgress | null,
  usedEventIds: readonly string[] = [],
): { readonly followup: MiddayFollowup; readonly rng: RngState; readonly story: StoryProgress | null } {
  const drawn = drawMiddayFollowup(rng, event);

  // 1. 優先保留兩日事件鏈觸發分支（不讓獨立突發插播打斷故事線）
  if (story?.status === 'AVAILABLE' && day < maxDays) {
    const chainId = STORY_CHAIN_IDS.find((id) => {
      const definition = MARKET_STORIES[id];
      return definition.triggerEventId === event.id && definition.triggerBranchId === drawn.followup.id;
    });
    if (chainId) {
      return {
        ...drawn,
        followup: { ...drawn.followup, ...MARKET_STORIES[chainId].lead },
        story: { status: 'PENDING', chainId, startedDay: day },
      };
    }
  }

  // 2. 舊 v3 遷移局（story === null）或兩日故事結局日不插播，維持原有規則零漂移
  if (story === null || event.storyChainId || MIDDAY_BREAKING_EVENTS.length === 0) {
    return { ...drawn, story };
  }

  // 3. 依固定機率抽選獨立盤中突發插播
  const [roll, rollRng] = nextFloat(drawn.rng);
  if (roll < GAME_CONFIG.middayBreakingChance) {
    const breaking = drawMiddayBreaking(rollRng, usedEventIds);
    return { followup: breaking.followup, rng: breaking.rng, story };
  }

  return { followup: drawn.followup, rng: rollRng, story };
}

/**
 * 決定尾盤收盤消化氣象（純確定性）：
 * 1. 若事件明確指定 closeBiasByStock 優先採用
 * 2. 否則依盤中分支類型收斂：
 *    - ESCALATE（擴大）：延續盤中氣象
 *    - BREAKING（獨立突發插播）：突發插播直接帶動盤中 SUNNY / STORMY 標的延續至尾盤，其餘轉 CLOUDY 消化
 *    - SPILLOVER（連鎖）：盤中受波及（氣象改變）之標的延續盤中，其餘轉 CLOUDY 整理
 *    - REVERSAL（轉折）或無盤中：盤中仍維持 STORMY 者持續承壓，其餘轉 CLOUDY 消化
 */
export function resolveCloseWeather(
  event: MarketEvent,
  midday: MiddayFollowup | null,
): Readonly<Record<StockId, WeatherType>> {
  const entries = STOCK_ORDER.map((stockId): readonly [StockId, WeatherType] => {
    const explicit = event.closeBiasByStock?.[stockId];
    if (explicit) {
      return [stockId, explicit];
    }
    if (!midday) {
      return [stockId, 'CLOUDY'];
    }
    const middayWeather = midday.weatherByStock[stockId];
    if (midday.kind === 'ESCALATE' || midday.kind === 'BREAKING') {
      return [stockId, middayWeather];
    }
    if (midday.kind === 'SPILLOVER') {
      const openWeather = event.openWeatherByStock[stockId];
      return [stockId, middayWeather !== openWeather ? middayWeather : 'CLOUDY'];
    }
    return [stockId, middayWeather === 'STORMY' ? 'STORMY' : 'CLOUDY'];
  });

  return Object.fromEntries(entries) as Readonly<Record<StockId, WeatherType>>;
}
