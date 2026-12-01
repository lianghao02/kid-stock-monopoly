import { GAME_CONFIG, STOCK_ORDER } from './config.ts';
import type { StockDefinition, StockId, StockMap, StockRuntime } from './types.ts';

/**
 * 5 檔原創兒童主題股票靜態定義（schemaVersion: 2｜全數 <= 5 中文字）
 * 價格採全整數、10 的倍數、上下限 [30, 250]，第 5 / 10 天收盤發放股息
 */
export const STOCK_DEFINITIONS: Readonly<Record<StockId, StockDefinition>> = {
  MILK: {
    id: 'MILK',
    name: '哞哞鮮奶屋',
    sector: '民生食品',
    iconId: 'milk',
    emoji: '🥛',
    stars: 1,
    initialPrice: 90,
    minPrice: GAME_CONFIG.minStockPrice,
    maxPrice: GAME_CONFIG.maxStockPrice,
    dividendPerShare: 10,
    educationTag: '低價親民高息股',
  },
  SOLAR: {
    id: 'SOLAR',
    name: '太陽能電廠',
    sector: '綠能公用',
    iconId: 'solar',
    emoji: '☀️',
    stars: 1,
    initialPrice: 120,
    minPrice: GAME_CONFIG.minStockPrice,
    maxPrice: GAME_CONFIG.maxStockPrice,
    dividendPerShare: 20,
    educationTag: '穩健配息防禦王',
  },
  SHIP: {
    id: 'SHIP',
    name: '企鵝大貨輪',
    sector: '國際航運',
    iconId: 'ship',
    emoji: '🚢',
    stars: 2,
    initialPrice: 110,
    minPrice: GAME_CONFIG.minStockPrice,
    maxPrice: GAME_CONFIG.maxStockPrice,
    dividendPerShare: 10,
    educationTag: '國際景氣連動股',
  },
  ROBO: {
    id: 'ROBO',
    name: '機器人工坊',
    sector: '未來科技',
    iconId: 'robo',
    emoji: '🤖',
    stars: 3,
    initialPrice: 120,
    minPrice: GAME_CONFIG.minStockPrice,
    maxPrice: GAME_CONFIG.maxStockPrice,
    dividendPerShare: 10,
    educationTag: '高波動科技成長股',
  },
  ROCKET: {
    id: 'ROCKET',
    name: '星空火箭社',
    sector: '太空探險',
    iconId: 'rocket',
    emoji: '🚀',
    stars: 3,
    initialPrice: 130,
    minPrice: GAME_CONFIG.minStockPrice,
    maxPrice: GAME_CONFIG.maxStockPrice,
    dividendPerShare: 0,
    educationTag: '純價差夢想爆發股',
  },
} as const;

/** 取得單檔股票靜態定義 */
export function getStockDefinition(id: StockId): StockDefinition {
  return STOCK_DEFINITIONS[id];
}

/** 建立開局初始 5 檔股票執行期狀態 */
export function createInitialStocks(): StockMap {
  const entries = STOCK_ORDER.map((id): readonly [StockId, StockRuntime] => {
    const def = STOCK_DEFINITIONS[id];
    const runtime: StockRuntime = {
      id,
      price: def.initialPrice,
      dayStartPrice: def.initialPrice,
      lastDelta: 0,
      dayDelta: 0,
      currentWeather: 'CLOUDY',
      intraday: {
        open: def.initialPrice,
        midday: null,
        close: null,
      },
      priceHistory: [def.initialPrice],
      dailyCloseHistory: [def.initialPrice],
    };
    return [id, runtime];
  });
  return Object.fromEntries(entries) as StockMap;
}

/** 將股價對齊至 10 的倍數並夾擠至 [30, 250] */
export function clampStockPrice(price: number): number {
  const stepped = Math.round(price / GAME_CONFIG.priceStep) * GAME_CONFIG.priceStep;
  return Math.min(GAME_CONFIG.maxStockPrice, Math.max(GAME_CONFIG.minStockPrice, stepped));
}
