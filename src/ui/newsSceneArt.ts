/** 新聞配圖。場景名稱由呼叫端選擇，插圖本身不包含新聞資料或操作元件。 */
export type NewsSceneAnim =
  | 'ship-trouble'
  | 'rocket-launch'
  | 'rocket-glitch'
  | 'weather-storm'
  | 'solar-shine'
  | 'milk-boom'
  | 'robo-expo'
  | 'economy-boom'
  | 'economy-tight'
  | 'power-alert'
  | 'policy-split'
  | 'port-expand';

const cream = '#FFFAEC';
const ink = '#243956';
const gold = '#EDBC66';
const sea = '#AAD2D0';
const teal = '#4D8383';
const red = '#B64F42';
const green = '#39725D';
const mist = '#DCE6E6';
const paper = '#F4E4C8';

const cloud = 'M-17 7a6 6 0 0 1 2-12 9 9 0 0 1 16-3 7 7 0 0 1 12 4 6 6 0 0 1-1 12h-29Z';
const star = 'M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z';
const heart = 'M0 7C-17-2-5-12 0-5c5-7 17 3 0 12Z';
const bolt = 'M2-13-9 2h8l-2 11L9-3H1Z';
const coin = `<circle r="6" fill="${gold}"/><path d="M0-3v6" fill="none" stroke-width="1.25"/>`;

function symbol(path: string, x: number, y: number, fill: string, className: string): string {
  // 外層負責定位，內層讓 CSS 能獨立移動，避免覆蓋 SVG 座標。
  return `<g transform="translate(${x} ${y})"><path class="${className}" d="${path}" fill="${fill}"/></g>`;
}

const harbor = `
  <path d="M1 62 24 48l12 4 17-12 23 15 14-7 25 16Z" fill="${mist}" stroke="none"/>
  <path d="M150 67V52h18v15m-19-15 10-9 10 9" fill="${paper}"/>
  <path d="M158 57h4m-2-2v4" stroke-width="1.3"/>
  <path d="M0 67h180v33H0Z" fill="${sea}" stroke="none"/>
  <path d="M3 70h27m104 2h12m17 8h17M5 88h31m107 6h17" stroke="${teal}" stroke-width="1.3" opacity=".65"/>`;

const waves = `<g class="ns-waves" fill="none" stroke="${teal}" stroke-width="1.6">
  <path d="M-9 82q8-5 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0"/>
  <path d="M-8 92q7-4 14 0t14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0 14 0" opacity=".55"/>
</g>`;

const freighter = `
  <path d="M75 37h8v13h-8z" fill="${red}"/>
  <path d="M57 49h31v16H57z" fill="${cream}"/>
  <path d="M62 54h7v5h-7zm12 0h7v5h-7z" fill="${sea}" stroke-width="1.1"/>
  <path d="M90 51h14v14H90z" fill="${red}"/>
  <path d="M104 51h15v14h-15z" fill="${gold}"/>
  <path d="M119 56h13v9h-13z" fill="${sea}"/>
  <path d="M44 65h98l-13 15H57Z" fill="${ink}"/>
  <path d="M47 69h90" fill="none" stroke="${gold}"/>
  <circle cx="123" cy="73" r="2" fill="${cream}" stroke="none"/>`;

const town = `<path d="M8 84h164M14 89h51m49 0h43" fill="none" opacity=".35"/>
  <path d="M18 82V64h20v18m-23-18 13-11 13 11m102 18V65h20v17m-23-17 13-12 13 12"
    fill="${paper}" opacity=".75" stroke-width="1.4"/>`;

const scenes: Readonly<Record<NewsSceneAnim, string>> = {
  'ship-trouble': `
    ${harbor}
    ${symbol(cloud, 38, 24, mist, 'ns-cloud')}
    <g class="ns-smoke" fill="${mist}" stroke="none">
      <circle cx="79" cy="32" r="5"/><circle cx="74" cy="24" r="7"/><circle cx="67" cy="16" r="6"/>
    </g>
    <g class="ns-ship">${freighter}</g>
    ${waves}
    <g transform="translate(142 34)">
      <circle class="ns-signal" r="13" fill="none" stroke="${red}"/>
      <circle r="9" fill="${red}" stroke="${red}"/><path d="M0-4v4m0 3v1" stroke="${cream}"/>
    </g>`,
  'rocket-launch': `
    <path d="M44 88h91M63 84l6-15h42l6 15" fill="${paper}"/>
    ${symbol(star, 29, 29, gold, 'ns-spark')}
    ${symbol(star, 142, 16, gold, 'ns-spark ns-late')}
    ${symbol(star, 126, 46, sea, 'ns-spark')}
    <g class="ns-rocket">
      <path class="ns-flame" d="M84 59h12q2 13-6 22-8-9-6-22Z" fill="${gold}" stroke="${red}"/>
      <path d="M80 46 71 60l13-3m16-11 9 14-13-3" fill="${red}"/>
      <path d="M90 16q16 13 10 44H80q-6-31 10-44Z" fill="${cream}"/>
      <path d="M90 16q7 6 9 14H81q2-8 9-14Z" fill="${red}"/>
      <circle cx="90" cy="42" r="5.5" fill="${sea}"/>
    </g>
    ${symbol(cloud, 66, 81, mist, 'ns-exhaust-left')}
    ${symbol(cloud, 116, 82, mist, 'ns-exhaust-right')}`,
  'rocket-glitch': `
    ${town}
    <g class="ns-smoke" fill="${mist}" stroke="none">
      <circle cx="104" cy="34" r="7"/><circle cx="111" cy="25" r="6"/><circle cx="110" cy="16" r="4"/>
    </g>
    <rect x="46" y="39" width="70" height="40" rx="7" fill="${teal}"/>
    <rect x="53" y="46" width="40" height="22" rx="3" fill="${cream}"/>
    <path d="M57 59h7l4-7 6 12 5-6h9" fill="none" stroke="${red}"/>
    <circle class="ns-lamp" cx="104" cy="51" r="4" fill="${red}"/>
    <circle cx="104" cy="63" r="3" fill="${gold}"/>
    <g transform="translate(135 66)"><path class="ns-wrench" d="M-9 9 2-3q-2-10 8-10L6-8l4 4 5-4q0 10-10 9L-7 13Z" fill="${gold}"/></g>`,
  'weather-storm': `
    <path d="M0 76 23 59l23 9 23-15 24 9 19-12 22 18 18-8 28 15v25H0Z" fill="${mist}" stroke="none"/>
    ${symbol(cloud, 42, 35, sea, 'ns-cloud')}
    <g transform="translate(90 33) scale(1.55)"><path class="ns-cloud" d="${cloud}" fill="#748B9A"/></g>
    ${symbol(cloud, 134, 35, sea, 'ns-cloud ns-late')}
    ${symbol(bolt, 91, 49, gold, 'ns-lightning')}
    <g class="ns-rain" stroke="${teal}" fill="none" stroke-width="1.6">
      <path d="m45 52-5 9m18-5-5 9m18-8-5 9m44-13-5 9m18-7-5 9m17-16-5 9m-55 8-5 9m26-7-5 9"/>
    </g>
    <path class="ns-wind" d="M20 78q10-6 27-3m-10 10q13-7 28-4m38-2q13-5 26-2t29-5m-39 16q10-6 26-5" fill="none" stroke="${teal}"/>`,
  'solar-shine': `
    <path d="M0 86q40-13 82-7t98-1v22H0Z" fill="${mist}" stroke="none"/>
    <g transform="translate(51 36)">
      <g class="ns-rays" stroke="${gold}">
        <path d="M0-25v6m0 38v6m-25-25h6m38 0h6m-43-18 5 5m26 26 5 5m0-36-5 5m-26 26-5 5" stroke-width="3"/>
      </g>
      <circle r="14" fill="${gold}"/>
    </g>
    <path d="M51 64h69l-10 21H40Z" fill="${teal}"/>
    <path d="M75 65 65 84m33-19L88 84M46 75h68m-41 11v5m16-5v5" stroke="${cream}" stroke-width="1.4"/>
    <path d="M140 33h11v7h-11Z" fill="${gold}"/>
    <rect x="134" y="39" width="23" height="44" rx="4" fill="${cream}"/>
    <g fill="${green}" stroke="none">
      <rect class="ns-charge" x="139" y="71" width="13" height="7" rx="2"/>
      <rect class="ns-charge ns-charge--middle" x="139" y="60" width="13" height="7" rx="2"/>
      <rect class="ns-charge ns-charge--high" x="139" y="49" width="13" height="7" rx="2"/>
    </g>`,
  'milk-boom': `
    ${town}
    <ellipse cx="91" cy="85" rx="28" ry="4" fill="${paper}" stroke="none"/>
    <g class="ns-milk">
      <path d="M80 39q0 7-6 13v26q0 4 6 4h22q6 0 6-4V52q-6-6-6-13Z" fill="${cream}"/>
      <path d="M80 32h22v9H80z" fill="${teal}"/>
      <path d="M74 53h34v21H74z" fill="${sea}"/>
      <circle cx="86" cy="61" r="1" fill="${ink}"/><circle cx="96" cy="61" r="1" fill="${ink}"/>
      <path d="M88 66q3 3 6 0" fill="none"/>
    </g>
    ${symbol(heart, 48, 47, red, 'ns-float')}
    ${symbol(star, 125, 39, gold, 'ns-float ns-late')}
    ${symbol(heart, 142, 61, gold, 'ns-float ns-later')}`,
  'robo-expo': `
    <path class="ns-spot" d="M36 18 61 83h33L43 15Z" fill="${gold}" stroke="none" opacity=".4"/>
    <path class="ns-spot ns-late" d="M143 18 118 83H85l51-68Z" fill="${gold}" stroke="none" opacity=".4"/>
    <path d="M44 84h92v8H44Z" fill="${teal}"/>
    <path d="M77 77v7m25-7v7" stroke-width="4"/>
    <path d="M71 65q-14 1-17 9" fill="none" stroke-width="3"/>
    <g transform="translate(108 65)"><g class="ns-arm" fill="${gold}">
      <path d="M0 1Q15-1 15-14" fill="none" stroke-width="3"/><circle cx="15" cy="-15" r="4"/>
    </g></g>
    <rect x="71" y="56" width="37" height="22" rx="5" fill="${gold}"/>
    <path d="M90 30v-9" fill="none"/><circle cx="90" cy="19" r="3" fill="${red}"/>
    <rect x="66" y="30" width="48" height="27" rx="8" fill="${sea}"/>
    <path d="M77 43h2m22 0h2m-17 5q4 4 8 0" fill="none" stroke-width="2.5"/>
    ${symbol(star, 48, 48, cream, 'ns-spark')}
    ${symbol(star, 136, 41, gold, 'ns-spark ns-late')}`,
  'economy-boom': `
    ${town}
    <g class="ns-bunting">
      <path d="M15 15q75 38 150 0" fill="none"/>
      <path d="m27 21 7 14 9-7m21 6 7 13 9-10m21 0 9 10 7-13m20-5 9 7 7-14" fill="${red}"/>
      <path d="m45 29 7 13 9-9m21 5 8 12 8-12m21-5 9 9 7-13" fill="${gold}"/>
    </g>
    <path d="M58 64h64l-6 20H64Z" fill="${teal}"/>
    <path d="M73 64q4-13 17-13t17 13" fill="none"/>
    <g transform="translate(57 50)"><g class="ns-coin">${coin}</g></g>
    <g transform="translate(89 44)"><g class="ns-coin ns-late">${coin}</g></g>
    <g transform="translate(123 48)"><g class="ns-coin ns-later">${coin}</g></g>`,
  'economy-tight': `
    ${town}
    <g class="ns-pig">
      <path d="M41 55q-12-7-9-13 3-3 6 2" fill="none"/>
      <path d="M38 59q1-18 23-19l7-9 10 12q10 4 13 12h9v13H88q-4 6-9 9v7h-9v-6H54v6h-9l-2-10q-7-5-5-15Z" fill="#E7AA91"/>
      <path d="M54 47h10m12 9h1m18 4v2" stroke-width="2.4"/>
    </g>
    <path class="ns-trend" d="m109 33 15 13 11-4 19 18h-11m11 0v-11" fill="none" stroke="${green}" stroke-width="4"/>
    <path class="ns-alert-lines" d="M106 70h25m-20 6h14m-90-8H23" fill="none" stroke="${red}" stroke-width="1.6"/>`,
  'power-alert': `
    <path d="M22 83h49m38 0h49M23 75q16 0 19-16m115 16q-16 0-19-16" fill="none" opacity=".4"/>
    <path d="M64 21a20 20 0 0 1 15 33q-6 7-6 12H55q0-5-6-12a20 20 0 0 1 15-33Z" fill="${paper}"/>
    <path class="ns-bulb" d="M64 22a19 19 0 0 1 14 31q-6 7-6 12H56q0-5-6-12a19 19 0 0 1 14-31Z" fill="${gold}" stroke="none"/>
    <path d="M59 51h10l-5 14m-9 3h18m-16 5h14m-12 5h10" fill="none"/>
    <path d="M96 50h15m-5-5 5 5-5 5" fill="none" stroke="${teal}"/>
    <circle cx="136" cy="50" r="23" fill="${mist}"/>
    ${symbol(bolt, 136, 50, green, 'ns-backup')}`,
  'policy-split': `
    <path d="M64 85h52l-9-7H73Zm26-51v46" fill="${gold}" stroke-width="2.5"/>
    <g class="ns-balance">
      <path d="M45 38h90M54 39 42 62m12-23 12 23m60-23-12 23m12-23 12 23" fill="none"/>
      <path d="M39 62h30q-4 13-15 13T39 62Zm72 0h30q-4 13-15 13t-15-13Z" fill="${gold}"/>
    </g>
    <circle cx="90" cy="38" r="5" fill="${cream}"/>
    <g class="ns-arrow-up" fill="none" stroke="${red}" stroke-width="3"><path d="M27 53V25m-6 7 6-7 6 7"/></g>
    <g class="ns-arrow-down" fill="none" stroke="${green}" stroke-width="3"><path d="M153 24v28m-6-7 6 7 6-7"/></g>`,
  'port-expand': `
    ${harbor}
    <path d="M129 75h51v10h-51Z" fill="${paper}"/>
    <path d="M148 73V27h-30m26 5 15 30m-11-17 15 30m-15-48h15v48m-15-34h15m-15 14h15" fill="none" stroke="${teal}" stroke-width="2.4"/>
    <path class="ns-hoist-cable" d="M120 28v23" fill="none" stroke-dasharray="1.5 2"/>
    <g class="ns-hoist-load">
      <path d="M113 51h14v11h-14z" fill="${gold}"/>
      <path d="M117 54v5m6-5v5" stroke-width="1.1"/>
    </g>
    <g transform="translate(8 13) scale(.77)">
      <g class="ns-ship-forward">${freighter}</g>
    </g>
    <path class="ns-wake" d="M10 75q8-4 16 0t16 0m-22 5q9-3 19-1" fill="none" stroke="${cream}"/>
    ${waves}`,
};

export function renderNewsSceneHtml(scene: NewsSceneAnim): string {
  return `<div class="news-scene news-scene--${scene}" data-scene-anim="${scene}" aria-hidden="true">
    <svg width="180" height="100" viewBox="0 0 180 100" xmlns="http://www.w3.org/2000/svg" focusable="false" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M0 0h180v100H0Z" fill="${cream}" stroke="none"/>
      <path d="M12 15h16m-16 4h8m139 63h9m-16 4h16M7 97h166" fill="none" stroke="${gold}" stroke-width="1" opacity=".44"/>
      ${scenes[scene]}
    </svg>
  </div>`;
}
