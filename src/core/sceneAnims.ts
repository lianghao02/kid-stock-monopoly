import type { EventCategory, NewsSceneAnim } from './types.ts';

/** 全部 12 組新聞動畫摘要場景代碼（與 Codex 繪製之 src/ui/newsSceneArt.ts 一一對應） */
export const ALL_NEWS_SCENE_ANIMS: readonly NewsSceneAnim[] = [
  'ship-trouble',
  'rocket-launch',
  'rocket-glitch',
  'weather-storm',
  'solar-shine',
  'milk-boom',
  'robo-expo',
  'economy-boom',
  'economy-tight',
  'power-alert',
  'policy-split',
  'port-expand',
] as const;

/**
 * 全部 66 則事件（48 則開盤主新聞 E01～E48 + 12 則獨立盤中突發插播 B01～B12 + 6 則事件鏈結局）
 * 各自對應的專屬動畫小劇場場景
 */
export const EVENT_SCENE_ANIM_MAP: Readonly<Record<string, NewsSceneAnim>> = {
  // ===== 基礎 24 則主新聞（E01～E24） =====
  E01: 'ship-trouble', // 跨海運河大塞船
  E02: 'robo-expo', // 全球科技博覽會開幕
  E03: 'policy-split', // 海外新關稅上路
  E04: 'economy-tight', // 國際油價大幅上漲
  E05: 'weather-storm', // 強烈颱風直撲港口
  E06: 'solar-shine', // 罕見酷暑大熱浪
  E07: 'weather-storm', // 近海地震震動工業區
  E08: 'solar-shine', // 雨季過後大放晴好天氣
  E09: 'rocket-glitch', // 工廠倉庫誤觸警報停工
  E10: 'rocket-glitch', // 科技園區網路大當機
  E11: 'economy-tight', // 鮮奶包裝印錯日期緊急回收
  E12: 'port-expand', // 老舊碼頭整修完工重新啟用
  E13: 'solar-shine', // 政府推出綠能與校園營養補助
  E14: 'rocket-launch', // 國家太空與科技五年大計畫
  E15: 'policy-split', // 環保新規定上路幾家歡樂幾家愁
  E16: 'policy-split', // 港口稅率與電價調整聽證會
  E17: 'economy-boom', // 央行降息鼓勵大家買東西
  E18: 'economy-tight', // 銀行升息大家花錢變謹慎
  E19: 'economy-tight', // 景氣燈號轉藍訂單變少
  E20: 'policy-split', // 原物料漲價但賣場特賣熱鬧
  E21: 'rocket-launch', // 星空火箭社試射圓滿成功
  E22: 'milk-boom', // 哞哞鮮奶屋與貨輪聯手外銷
  E23: 'rocket-glitch', // 明星新產品延期且虧損擴大
  E24: 'policy-split', // 各公司公布季報表現兩極

  // ===== 擴充 24 則主新聞（E25～E48） =====
  E25: 'rocket-launch', // 跨國綠能與太空合作簽約
  E26: 'port-expand', // 海外新航線開通但運費降價
  E27: 'robo-expo', // 國外展覽改採線上視訊舉辦
  E28: 'ship-trouble', // 海外海關突然加強貨物抽查
  E29: 'weather-storm', // 山區連續大雨引發道路塌方
  E30: 'weather-storm', // 罕見寒流來襲全鎮凍吱吱
  E31: 'solar-shine', // 超強陽光高溫籠罩動物小鎮
  E32: 'weather-storm', // 沙塵吹過小鎮戶外忙清洗
  E33: 'ship-trouble', // 碼頭吊車誤觸開關卡住半天
  E34: 'economy-tight', // 網路謠言亂傳工廠要停產
  E35: 'rocket-glitch', // 工廠軟體更新出包延誤出貨
  E36: 'robo-expo', // 小鎮舉辦親子科學市集大爆滿
  E37: 'milk-boom', // 鎮長宣布中小學免費喝鮮奶計畫
  E38: 'port-expand', // 港口擴建新碼頭正式動工
  E39: 'policy-split', // 新安全標章上路高風險業要重檢
  E40: 'economy-tight', // 城鎮公告提高大型公司環保費
  E41: 'economy-boom', // 動物小鎮發放暑假親子消費券
  E42: 'economy-boom', // 小鎮銀行調降借錢利息鼓勵創業
  E43: 'policy-split', // 開學季文具日用品熱賣但大件冷清
  E44: 'economy-tight', // 物價變貴大家開始緊縮荷包
  E45: 'milk-boom', // 哞哞鮮奶推出新口味布丁大排長龍
  E46: 'rocket-launch', // 星空火箭社研發出超省油引擎
  E47: 'power-alert', // 太陽能電廠停機升級新電池
  E48: 'ship-trouble', // 企鵝大貨輪兩艘主力船進廠大修

  // ===== 12 則獨立盤中突發插播（B01～B12） =====
  B01: 'power-alert', // 臨時停電半小時
  B02: 'economy-boom', // 連假提早湧現出遊人潮
  B03: 'ship-trouble', // 海港突然起大霧暫停進港
  B04: 'robo-expo', // 科技體驗直播突然爆紅
  B05: 'weather-storm', // 午後強陣風吹倒工地圍籬
  B06: 'milk-boom', // 夜市臨時舉辦鮮奶冰比賽
  B07: 'port-expand', // 海外港口宣布調降碼頭費
  B08: 'rocket-glitch', // 電池晶片供應商突然喊漲
  B09: 'rocket-launch', // 今晚預報有百年大流星雨
  B10: 'rocket-glitch', // 全鎮網路連線短暫故障
  B11: 'milk-boom', // 鄰鎮超市臨時追加雙倍補貨
  B12: 'power-alert', // 用電尖峰警報啟動省電模式

  // ===== 6 則兩日事件鏈結局 =====
  STORY_PORT_OPEN: 'port-expand', // 碼頭通過檢查，貨輪開船
  STORY_PORT_DELAY: 'ship-trouble', // 碼頭沒過檢查，再等一天
  STORY_ROCKET_SIGNED: 'rocket-launch', // 火箭社真的接到新訂單
  STORY_ROCKET_NO_ORDER: 'rocket-glitch', // 火箭訂單還沒談成
  STORY_MILK_REORDER: 'milk-boom', // 試喝受歡迎，超市再訂鮮奶
  STORY_MILK_WAIT: 'policy-split', // 試喝有好評，超市先等等
};

const CATEGORY_FALLBACK_SCENE: Readonly<Record<EventCategory, NewsSceneAnim>> = {
  INTERNATIONAL: 'port-expand',
  DISASTER: 'weather-storm',
  MANMADE: 'rocket-glitch',
  POLITICS: 'policy-split',
  ECONOMY: 'economy-boom',
  CORPORATE: 'robo-expo',
};

/** 依事件或盤中 ID 解析對應之新聞動態場景，未命中時依分類安全降級 */
export function resolveNewsSceneAnim(
  eventId: string | null | undefined,
  category: EventCategory = 'ECONOMY',
): NewsSceneAnim {
  if (eventId) {
    const exact = EVENT_SCENE_ANIM_MAP[eventId];
    if (exact) return exact;
    // 盤中一般分支 ID 格式為 E01_ESC / E25_REV 等，可自動繼承母事件場景
    const baseId = eventId.split('_')[0];
    if (baseId) {
      const parent = EVENT_SCENE_ANIM_MAP[baseId];
      if (parent) return parent;
    }
  }
  return CATEGORY_FALLBACK_SCENE[category];
}
