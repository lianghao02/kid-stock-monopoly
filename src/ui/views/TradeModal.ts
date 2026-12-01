/**
 * 單一下單彈窗（TradeModal｜schemaVersion: 2）
 * - 近 15 拍（5 日）SVG 大圓點折線圖（僅標中性最高／最低價，零買賣暗示）
 * - 買後均價試算 ＋ $200 現金彈性安全墊條
 * - 64×64px +1 / -1 草稿步進 → 248×64px 主確認鈕送出單筆原子 TRADE_COMMIT 並立即鎖定
 * - 非交易期（收盤或他方回合）純唯讀查看走勢
 */

import { GAME_CONFIG, getDividendDays } from '../../core/config.ts';
import type { GameState, PlayerState, StockDefinition, StockId } from '../../core/types.ts';
import { renderMiniIntradaySvg, renderPriceChartSvg } from '../chartSvg.ts';
import {
  escapeHtml,
  getWeatherMeta,
  renderStarsHtml,
  renderStockIconSvg,
  renderUiIcon,
  renderWeatherSvg,
} from '../icons.ts';

export interface TradeModalProps {
  readonly state: GameState;
  readonly stockId: StockId | null;
  readonly stockDefs: Readonly<Record<StockId, StockDefinition>>;
  readonly onCommitTrade: (stockId: StockId, deltaShares: number) => void;
  readonly onClose: () => void;
}

export class TradeModal {
  private readonly root: HTMLElement;
  private props: TradeModalProps;
  private draftDelta = 0;
  private lastOpenedKey = '';
  private submitting = false;
  private readonly handleClickBound: (ev: Event) => void;

  constructor(container: HTMLElement, props: TradeModalProps) {
    this.root = container;
    this.props = props;
    this.handleClickBound = (ev) => this.handleClick(ev);
    this.root.addEventListener('click', this.handleClickBound);
    this.syncStateAndRender();
  }

  public update(nextProps: TradeModalProps): void {
    this.props = nextProps;
    this.syncStateAndRender();
  }

  public destroy(): void {
    this.root.removeEventListener('click', this.handleClickBound);
  }

  private getActivePlayer(): PlayerState | null {
    return this.props.state.players[this.props.state.activePlayerIndex] ?? null;
  }

  private isTradeAllowed(): boolean {
    const { state } = this.props;
    const player = this.getActivePlayer();
    return (
      state.phase === 'PLAYER_TRADING' &&
      (state.period === 'OPEN' || state.period === 'MIDDAY') &&
      player !== null &&
      player.role === 'HUMAN'
    );
  }

  private syncStateAndRender(): void {
    const { stockId, state } = this.props;
    const openKey = stockId ? `${stockId}:${state.actionSeq}:${state.phase}:${state.period}` : '';
    if (openKey !== this.lastOpenedKey) {
      this.draftDelta = 0;
      this.submitting = false;
      this.lastOpenedKey = openKey;
    }
    this.render();
  }

  private clampDraft(nextDelta: number): number {
    const { stockId, state } = this.props;
    const player = this.getActivePlayer();
    if (!stockId || !player) return 0;

    const currentShares = player.holdings[stockId];
    const price = state.stocks[stockId].price;
    const minDelta = -currentShares;
    const maxByHolding = GAME_CONFIG.maxSharesPerStock - currentShares;
    const maxByCash = price > 0 ? Math.floor(player.cash / price) : 0;
    const maxDelta = Math.min(maxByHolding, maxByCash);
    return Math.max(minDelta, Math.min(maxDelta, nextDelta));
  }

  private handleClick(ev: Event): void {
    const target = ev.target;
    if (!(target instanceof Element)) return;

    if (target instanceof HTMLElement && target.dataset.backdrop === 'trade-modal') {
      if (!this.submitting) {
        this.props.onClose();
      }
      return;
    }

    const btn = target.closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'close-trade') {
      if (!this.submitting) {
        this.props.onClose();
      }
      return;
    }

    if (!this.isTradeAllowed() || this.submitting || !this.props.stockId) {
      return;
    }

    if (action === 'step-plus') {
      this.draftDelta = this.clampDraft(this.draftDelta + 1);
      this.render();
      return;
    }
    if (action === 'step-minus') {
      this.draftDelta = this.clampDraft(this.draftDelta - 1);
      this.render();
      return;
    }
    if (action === 'step-reset') {
      this.draftDelta = 0;
      this.render();
      return;
    }
    if (action === 'commit-trade') {
      const clamped = this.clampDraft(this.draftDelta);
      if (clamped === 0) return;
      this.submitting = true;
      this.render();
      this.props.onCommitTrade(this.props.stockId, clamped);
    }
  }

  private render(): void {
    const { stockId, state, stockDefs } = this.props;
    const player = this.getActivePlayer();
    if (!stockId || !player) {
      this.root.innerHTML = '';
      return;
    }

    const def = stockDefs[stockId];
    const rt = state.stocks[stockId];
    const weatherMeta = getWeatherMeta(rt.currentWeather);
    const currentShares = player.holdings[stockId];
    const currentAvgCost = player.avgCostByStock[stockId];
    const price = rt.price;
    const canTrade = this.isTradeAllowed();

    const safeDelta = canTrade ? this.clampDraft(this.draftDelta) : 0;
    this.draftDelta = safeDelta;

    const tradeAmount = Math.abs(safeDelta) * price;
    const projectedCash = player.cash - safeDelta * price;
    const projectedShares = currentShares + safeDelta;

    // 預估交易後平均買進成本
    let projectedAvgCost = currentAvgCost;
    if (projectedShares <= 0) {
      projectedAvgCost = 0;
    } else if (safeDelta > 0) {
      const totalCost = currentShares * currentAvgCost + safeDelta * price;
      projectedAvgCost = Math.round((totalCost / projectedShares) * 10) / 10;
    }

    const isLossSellPreview = safeDelta < 0 && currentShares > 0 && price < currentAvgCost;

    const yellowLine = GAME_CONFIG.cashYellowThreshold;
    const scaleMax = Math.max(GAME_CONFIG.initialCash, player.cash, projectedCash, yellowLine + 200);
    const fillPct = Math.min(100, Math.max(0, (projectedCash / scaleMax) * 100));
    const yellowPct = Math.min(96, (yellowLine / scaleMax) * 100);

    const isLowCash = projectedCash < yellowLine;
    const meterCls = isLowCash ? 'cushion-meter__fill--warn' : 'cushion-meter__fill--safe';
    let statusCls = isLowCash ? 'cushion-status--warn' : 'cushion-status--safe';
    let statusText = isLowCash
      ? `⚠️ 提醒：交易後剩餘現金 $${projectedCash}（低於 $200 黃燈線），若盤中突發轉折將缺少加碼彈性喔！`
      : `✅ 現金彈性充足！交易後剩餘 $${projectedCash}，保留空間應對盤中新聞變化。`;

    if (isLossSellPreview) {
      statusCls = 'cushion-status--info';
      statusText = `📝 提醒：目前價格 $${price} 比你的平均買價 $${Math.round(currentAvgCost)} 便宜，確認賣出會記為「賠錢賣出」喔。`;
    }

    const canPlus =
      canTrade &&
      !this.submitting &&
      projectedShares < GAME_CONFIG.maxSharesPerStock &&
      projectedCash >= price;
    const canMinus = canTrade && !this.submitting && projectedShares > 0;

    let limitHint = '';
    if (canTrade) {
      if (projectedShares >= GAME_CONFIG.maxSharesPerStock) {
        limitHint = '已達單檔 10 張上限';
      } else if (projectedCash < price) {
        limitHint = '現金不夠再買下一張';
      }
    }

    const formulaActionText =
      safeDelta > 0
        ? `− 買進 ${safeDelta} 張 ($${tradeAmount})`
        : safeDelta < 0
          ? `＋ 賣出 ${Math.abs(safeDelta)} 張 ($${tradeAmount})`
          : '± 尚未選擇張數 ($0)';

    const confirmText =
      safeDelta > 0
        ? `確認買進 ${safeDelta} 張（-$${tradeAmount}）`
        : safeDelta < 0
          ? `確認賣出 ${Math.abs(safeDelta)} 張（+$${tradeAmount}）`
          : '請先按 +1 或 -1';

    const avgCostSummary =
      projectedShares > 0
        ? `平均買價 $${Math.round(currentAvgCost)} → <strong>$${projectedAvgCost.toFixed(
            projectedAvgCost % 1 === 0 ? 0 : 1,
          )}</strong>`
        : '賣出後無持股（平均買價 $0）';

    const controlsHtml = canTrade
      ? `<div class="trade-controls">
          <div class="trade-stepper-wrap">
            <div class="trade-hold-summary">
              手上有 <strong class="tabular-nums">${currentShares} / ${GAME_CONFIG.maxSharesPerStock}</strong> 張 → <strong class="tabular-nums">${projectedShares}</strong> 張 ｜ <span class="tabular-nums" data-testid="trade-avg-cost">${avgCostSummary}</span>
            </div>
            <div class="trade-stepper">
              <button
                type="button"
                class="ksm-btn trade-step-btn trade-step-btn--minus"
                data-action="step-minus"
                data-testid="btn-trade-minus"
                aria-label="賣出 1 張"
                ${canMinus ? '' : 'disabled'}
              ><span>−1</span><small>賣出</small></button>
              <div class="trade-draft-readout">
                <span class="trade-draft-delta tabular-nums" data-testid="trade-draft-delta">${
                  safeDelta > 0 ? `買 +${safeDelta} 張` : safeDelta < 0 ? `賣 ${safeDelta} 張` : '0 張'
                }</span>
                <span class="trade-draft-reason">${escapeHtml(limitHint)}</span>
              </div>
              <button
                type="button"
                class="ksm-btn trade-step-btn trade-step-btn--plus"
                data-action="step-plus"
                data-testid="btn-trade-plus"
                aria-label="買進 1 張"
                ${canPlus ? '' : 'disabled'}
              ><span>＋1</span><small>買進</small></button>
              <button
                type="button"
                class="ksm-btn"
                data-action="step-reset"
                data-testid="btn-trade-reset"
                style="min-width:56px;min-height:48px;padding:0 10px;font-size:14px;"
                ${safeDelta === 0 || this.submitting ? 'disabled' : ''}
              >重填</button>
            </div>
          </div>

          <button
            type="button"
            class="ksm-btn ${safeDelta > 0 ? 'ksm-btn--primary' : 'ksm-btn--end'} trade-confirm-btn"
            data-action="commit-trade"
            data-testid="btn-trade-confirm"
            ${safeDelta === 0 || this.submitting ? 'disabled' : ''}
          >${this.submitting ? '交易送出中…' : escapeHtml(confirmText)}</button>
        </div>`
      : `<div class="trade-readonly-banner" data-testid="trade-readonly-banner">目前非開盤／盤中個人交易時段，僅供查看歷史走勢</div>`;

    this.root.innerHTML = `<div class="modal-backdrop" data-backdrop="trade-modal" data-testid="trade-modal">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(def.name)}走勢與下單">
        <div class="modal-header">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            <div class="stock-card__icon" style="width:48px;height:48px;">${renderStockIconSvg(stockId, 34)}</div>
            <div>
              <h2 class="modal-header__title">
                <span>${escapeHtml(def.name)}</span>
                <span style="font-size:14px;font-weight:800;color:var(--ink-secondary);">${renderStarsHtml(def.stars)}</span>
              </h2>
              <div style="display:flex;align-items:center;gap:10px;margin-top:2px;font-size:14px;font-weight:800;">
                <span style="display:inline-flex;align-items:center;gap:4px;">${renderWeatherSvg(rt.currentWeather, 20)} ${weatherMeta.label}</span>
                <span>第 ${getDividendDays(state.maxDays).join('、')} 天發股息：$${def.dividendPerShare}/張</span>
                <span class="tabular-nums trade-current-price">現價 ${price}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            class="ksm-btn ksm-btn--icon"
            data-action="close-trade"
            data-testid="btn-trade-close"
            aria-label="關閉視窗"
          >${renderUiIcon('close', 20)}</button>
        </div>

        <div class="modal-body">
          <section class="trade-chart-box">
            <div class="trade-chart-head">
              <span>📊 近 15 拍（最多 5 日）股價走勢紀錄</span>
              <span class="trade-chart-today">今天 ${renderMiniIntradaySvg({ dayStartPrice: rt.dayStartPrice, intraday: rt.intraday })}</span>
            </div>
            ${renderPriceChartSvg({
              priceHistory: rt.priceHistory,
              currentDay: state.day,
              currentPeriod: state.period,
            })}
          </section>

          <section class="trade-cushion-box" data-testid="trade-cushion-box">
            <div class="trade-formula tabular-nums">
              <span>目前現金 $${player.cash}</span>
              <span>${escapeHtml(formulaActionText)}</span>
              <span>＝ 剩餘 <strong>$${projectedCash}</strong></span>
            </div>
            <div class="cushion-meter" aria-hidden="true">
              <div class="cushion-meter__fill ${meterCls}" style="width:${fillPct.toFixed(1)}%;"></div>
              <div class="cushion-meter__marker" style="left:${yellowPct.toFixed(1)}%;" title="現金彈性黃燈線 $200"></div>
            </div>
            <div class="cushion-legend">
              <span>🟡 現金彈性黃燈線：$${yellowLine}</span>
              <span>💡 保留現金，盤中遇轉折才有加碼彈藥</span>
            </div>
            <div class="cushion-status ${statusCls}" data-testid="trade-cushion-status">${escapeHtml(statusText)}</div>
          </section>

          ${controlsHtml}
        </div>
      </div>
    </div>`;
  }
}
