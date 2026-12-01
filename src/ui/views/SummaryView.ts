/**
 * 5／10 天局結算與親子回顧。
 * - 1024×680 Safari 與 1024×768 PWA 全頁零捲動、所有按鈕 >= 48×48px
 * - 核心展示：報酬率 % 排名、最大回撤、低現金拍數（/20拍）、停損賣出次數、股息總額、虧損／重挫診斷與親子復盤聊聊卡
 */

import { GAME_CONFIG, getDividendDays, getTradingSessionCount, STOCK_ORDER } from '../../core/config.ts';
import type { GameState, PlayerRanking, PlayerState } from '../../core/types.ts';
import {
  SEAT_COLORS,
  escapeHtml,
  renderAvatarSvg,
  renderBadgeArt,
  renderTrophySvg,
  renderUiIcon,
} from '../icons.ts';

export interface SummaryViewProps {
  readonly state: GameState;
  readonly onPlayAgainSameSeats: () => void;
  readonly onBackToSetup: () => void;
}

function getRankBadge(rank: number, isTied: boolean): string {
  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '🏅';
  return `${medal} 第 ${rank} 名${isTied ? ' (並列)' : ''}`;
}

function formatReturnRate(pct: number): string {
  if (pct > 0) return `+${pct.toFixed(1)}%`;
  if (pct < 0) return `${pct.toFixed(1)}%`;
  return '0.0%';
}

function getEducationBadge(player: PlayerState, ranking: PlayerRanking): string {
  if (ranking.isSevereLoss) {
    return '📝 下一局再試新做法';
  }
  if (player.stats.lossSellCount >= 3) {
    return '🐢 買賣前多想一下';
  }
  if (player.stats.maxDrawdownPct <= 10 && ranking.returnRatePct >= 0) {
    return '🛡️ 穩穩守門員';
  }
  if (player.stats.totalDividends >= 100) {
    return '💰 穩健股息小富翁';
  }
  if (ranking.returnRatePct >= 15) {
    return '🗞️ 新聞觀察員';
  }
  return '🌱 理財觀察實習生';
}

function buildFallbackRankings(state: GameState): readonly PlayerRanking[] {
  const entries = state.players.map((p) => {
    let stockValue = 0;
    for (const id of STOCK_ORDER) {
      stockValue += p.holdings[id] * state.stocks[id].price;
    }
    const totalAssets = p.cash + stockValue;
    const profitAmount = totalAssets - GAME_CONFIG.initialCash;
    const returnRatePct = Math.round((profitAmount / GAME_CONFIG.initialCash) * 1000) / 10;
    return {
      player: p,
      stockValue,
      totalAssets,
      profitAmount,
      returnRatePct,
    };
  });

  entries.sort((a, b) => {
    if (b.totalAssets !== a.totalAssets) return b.totalAssets - a.totalAssets;
    if (a.player.stats.maxDrawdownPct !== b.player.stats.maxDrawdownPct) {
      return a.player.stats.maxDrawdownPct - b.player.stats.maxDrawdownPct;
    }
    if (b.player.cash !== a.player.cash) return b.player.cash - a.player.cash;
    return b.player.stats.totalDividends - a.player.stats.totalDividends;
  });

  return entries.map((entry, idx) => {
    const prev = idx > 0 ? entries[idx - 1] : null;
    const isTied =
      prev !== null &&
      prev !== undefined &&
      prev.totalAssets === entry.totalAssets &&
      prev.player.stats.maxDrawdownPct === entry.player.stats.maxDrawdownPct &&
      prev.player.cash === entry.player.cash;

    return {
      playerId: entry.player.id,
      rank: isTied ? idx : idx + 1,
      isTied,
      totalAssets: entry.totalAssets,
      returnRatePct: entry.returnRatePct,
      profitAmount: entry.profitAmount,
      cash: entry.player.cash,
      stockValue: entry.stockValue,
      maxDrawdownPct: entry.player.stats.maxDrawdownPct,
      isLoss: entry.profitAmount < 0,
      isSevereLoss: entry.returnRatePct <= GAME_CONFIG.severeLossThresholdPct,
    };
  });
}

function generateParentChildPrompts(
  state: GameState,
  rankings: readonly PlayerRanking[],
): readonly [string, string] {
  const severeLoser = rankings.find((r) => r.isSevereLoss);
  const highestDd = [...rankings].sort((a, b) => b.maxDrawdownPct - a.maxDrawdownPct)[0];
  const mostLossSell = [...state.players].sort(
    (a, b) => b.stats.lossSellCount - a.stats.lossSellCount,
  )[0];
  const topDiv = [...state.players].sort(
    (a, b) => b.stats.totalDividends - a.stats.totalDividends,
  )[0];

  const hadBearPhase =
    state.marketRegime.firstHalf === 'BEAR' || state.marketRegime.secondHalf === 'BEAR';

  let q1 = hadBearPhase
    ? '很多股票一起跌的那天，手上有留一些錢，和把錢都花完，有什麼差別？'
    : `有沒有一則新聞讓你改變想法？當時你想買、賣，還是先等等？`;
  if (severeLoser) {
    q1 = '如果這局總資產變少，哪則新聞值得再看？';
  } else if (mostLossSell && mostLossSell.stats.lossSellCount >= 2) {
    q1 = `這局有玩家賠錢賣出 ${mostLossSell.stats.lossSellCount} 次。如果是你，什麼時候會想賣？`;
  } else if (highestDd && highestDd.maxDrawdownPct >= 15) {
    q1 = '手上的股票和現金加起來變少時，多留一點現金會多哪些選擇？';
  }

  const hadEmergencyShortfall = state.players.find((p) => (p.stats.emergencyShortfalls ?? 0) > 0);
  const happyBuyer = state.players.find((p) => (p.stats.happyBadges ?? 0) > 0);
  const topInterest = [...state.players].sort(
    (a, b) => (b.stats.totalInterest ?? 0) - (a.stats.totalInterest ?? 0),
  )[0];

  let q2 =
    topDiv && topDiv.stats.totalDividends > 0
      ? `${topDiv.name} 在第 ${getDividendDays(state.maxDays).join('、')} 天共領到 $${topDiv.stats.totalDividends} 股息。股價當時怎麼變？`
      : '下一局再拿到 $1,000，你想先留多少在手上？';

  if (hadEmergencyShortfall) {
    q2 = `${hadEmergencyShortfall.name} 遇到突發修補花費時現金不夠，平常先留 $200 預備金有多重要？`;
  } else if (happyBuyer) {
    q2 = `${happyBuyer.name} 買了喜歡的小東西拿到快樂貼紙！如果你重來一次，會花錢享受還是留著投資？`;
  } else if (topInterest && (topInterest.stats.totalInterest ?? 0) > 0) {
    q2 = `${topInterest.name} 靠撲滿存錢領到 $${topInterest.stats.totalInterest} 利息，存錢和買股票哪個比較適合你？`;
  }

  return [q1, q2];
}

export class SummaryView {
  private readonly root: HTMLElement;
  private props: SummaryViewProps;
  private readonly handleClickBound: (ev: Event) => void;

  constructor(container: HTMLElement, props: SummaryViewProps) {
    this.root = container;
    this.props = props;
    this.handleClickBound = (ev) => this.handleClick(ev);
    this.root.addEventListener('click', this.handleClickBound);
    this.render();
  }

  public update(nextProps: SummaryViewProps): void {
    this.props = nextProps;
    this.render();
  }

  public destroy(): void {
    this.root.removeEventListener('click', this.handleClickBound);
  }

  private handleClick(ev: Event): void {
    const target = ev.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'play-again') {
      this.props.onPlayAgainSameSeats();
    } else if (action === 'back-setup') {
      this.props.onBackToSetup();
    }
  }

  private render(): void {
    const { state } = this.props;
    const rankings = state.finalRankings ?? buildFallbackRankings(state);
    const winners = rankings
      .filter((r) => r.rank === 1)
      .map((r) => state.players.find((p) => p.id === r.playerId)?.name ?? '')
      .filter(Boolean);
    const winnerText =
      winners.length > 1
        ? `${state.maxDays} 天 ${state.maxDays * GAME_CONFIG.sessionsPerDay} 拍結束！並列冠軍是【${winners.join('、')}】！`
        : `${state.maxDays} 天 ${state.maxDays * GAME_CONFIG.sessionsPerDay} 拍結束！第一名是【${winners[0] ?? '小小股神'}】！`;

    const [prompt1, prompt2] = generateParentChildPrompts(state, rankings);
    const cols = Math.max(1, Math.min(4, rankings.length));

    const cardsHtml = rankings
      .map((r) => {
        const player = state.players.find((p) => p.id === r.playerId);
        if (!player) return '';
        const seatColor = SEAT_COLORS[player.seatIndex];
        const isWinner = r.rank === 1;
        const pctCls =
          r.returnRatePct > 0
            ? 'summary-return-pct--up'
            : r.returnRatePct < 0
              ? 'summary-return-pct--down'
              : 'summary-return-pct--flat';
        const profitText = r.profitAmount >= 0 ? `+$${r.profitAmount}` : `-$${Math.abs(r.profitAmount)}`;

        const lossAlertHtml = r.isSevereLoss
          ? `<span class="summary-loss-alert summary-loss-alert--severe" data-testid="summary-severe-loss-${escapeHtml(player.id)}">比開局少很多</span>`
          : r.isLoss
            ? `<span class="summary-loss-alert summary-loss-alert--mild">比開局少</span>`
            : '';

        return `<article
          class="summary-card ${isWinner ? 'summary-card--winner' : ''} ${r.isSevereLoss ? 'summary-card--severe-loss' : ''}"
          data-testid="summary-card-${escapeHtml(player.id)}"
        >
          <div class="summary-card__head">
            <div class="summary-card__avatar" style="border-color:${seatColor.main};">
              ${renderAvatarSvg(player.avatarId, 28)}
            </div>
            <div class="summary-card__name-wrap">
              <span class="summary-card__name">${escapeHtml(player.name)}</span>
              <div class="summary-card__meta">
                <span class="summary-rank-badge">${getRankBadge(r.rank, r.isTied)}</span>
                <span class="summary-card__role">${player.role === 'HUMAN' ? '真人玩家' : '電腦對手'}</span>
              </div>
            </div>
          </div>

          <div class="summary-return-box">
            <div class="summary-return-pct tabular-nums ${pctCls}" data-testid="summary-return-${escapeHtml(player.id)}">
              ${formatReturnRate(r.returnRatePct)}
            </div>
            <div class="summary-assets-sub tabular-nums" data-testid="summary-assets-${escapeHtml(player.id)}">
              總資產 $${r.totalAssets}（${profitText}）
            </div>
            <div class="summary-assets-sub tabular-nums">現金 $${r.cash} ＋ 股票 $${r.stockValue}</div>
          </div>

          ${lossAlertHtml}

          <div class="summary-metrics-grid">
            <div class="summary-metric-tile">
              <span class="summary-metric-label">${renderUiIcon('downChart', 15)} 最多跌過</span>
              <span class="summary-metric-val tabular-nums" data-testid="summary-drawdown-${escapeHtml(player.id)}">${r.maxDrawdownPct.toFixed(1)}%</span>
            </div>
            <div class="summary-metric-tile">
              <span class="summary-metric-label">${renderUiIcon('wallet', 15)} 現金偏少</span>
              <span class="summary-metric-val tabular-nums" data-testid="summary-lowcash-${escapeHtml(player.id)}">${player.stats.lowCashSessions} / ${getTradingSessionCount(state.maxDays)} 拍</span>
            </div>
            <div class="summary-metric-tile">
              <span class="summary-metric-label">${renderUiIcon('down', 15)} 賠錢賣出</span>
              <span class="summary-metric-val tabular-nums" data-testid="summary-losssell-${escapeHtml(player.id)}">${player.stats.lossSellCount} 次${
                player.stats.distressedDays > 0 ? `<small class="summary-metric-note">大跌 ${player.stats.distressedDays} 天</small>` : ''
              }</span>
            </div>
            <div class="summary-metric-tile">
              <span class="summary-metric-label">${renderUiIcon('coins', 15)} 股息${(player.stats.totalInterest ?? 0) > 0 ? '／撲滿息' : ''}</span>
              <span class="summary-metric-val tabular-nums" style="color:var(--safe-text);" data-testid="summary-dividend-${escapeHtml(player.id)}">+$${player.stats.totalDividends}${(player.stats.totalInterest ?? 0) > 0 ? ` / +$${player.stats.totalInterest}` : ''}</span>
            </div>
          </div>

          <div class="summary-badge-tag">${getEducationBadge(player, r)}${(player.stats.happyBadges ?? 0) > 0 ? `<span class="summary-sticker" data-testid="summary-happy-badge-${escapeHtml(player.id)}">${renderBadgeArt('happy', 18)} 快樂貼紙×${player.stats.happyBadges}</span>` : ''}${(player.stats.emergencyShortfalls ?? 0) > 0 ? ' ・ 預備金不足' : (player.stats.emergencyCovered ?? 0) > 0 ? `<span class="summary-sticker" data-testid="summary-shield-badge-${escapeHtml(player.id)}">${renderBadgeArt('shield', 18)} 預備金過關</span>` : ''}</div>
        </article>`;
      })
      .join('');

    this.root.innerHTML = `<main class="page-shell summary-page" data-testid="summary-view">
      <header class="summary-banner" data-testid="summary-banner">
        ${renderTrophySvg(57)}
        <div><h1 class="summary-banner__title">交易室成績單</h1><p class="summary-banner__subtitle">${escapeHtml(winnerText)}</p></div>
      </header>

      <section class="summary-talk-card" data-testid="summary-talk-card" aria-labelledby="summary-talk-title">
        <h2 id="summary-talk-title" class="summary-talk-card__title">${renderUiIcon('chat', 23)} 賽後聊聊</h2>
        <div class="summary-talk-grid">
          <p class="summary-talk-item">${escapeHtml(prompt1)}</p>
          <p class="summary-talk-item">${escapeHtml(prompt2)}</p>
        </div>
      </section>

      <section
        class="summary-cards-grid"
        style="grid-template-columns:repeat(${cols}, minmax(0, ${cols < 4 ? '280px' : '1fr'}));"
        aria-label="${state.maxDays} 天報酬率與回顧排行"
      >
        ${cardsHtml}
      </section>

      <footer class="summary-footer">
        <button
          type="button"
          class="ksm-btn"
          data-action="back-setup"
          data-testid="btn-back-setup"
          style="min-width:200px;min-height:50px;"
        >${renderUiIcon('back', 20)} 回首頁調整席次</button>
        <button
          type="button"
          class="ksm-btn ksm-btn--primary"
          data-action="play-again"
          data-testid="btn-play-again"
          style="min-width:240px;min-height:50px;"
        >${renderUiIcon('play', 19)} 同組合再玩一局</button>
      </footer>
    </main>`;
  }
}
