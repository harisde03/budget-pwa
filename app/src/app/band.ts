import { Component } from '@angular/core';

// Guilloché, the fine-line security print of a banknote: a rosette of phase-shifted
// sine-modulated circles plus a field of interfering wave lines. Computed once.
const f = (n: number) => n.toFixed(1);

function rosette(cx: number, cy: number, r: number, amp: number, lobes: number, curves: number) {
  let d = '';
  for (let c = 0; c < curves; c++) {
    const phase = (c / curves) * Math.PI * 2;
    for (let i = 0; i <= 240; i++) {
      const t = (i / 240) * Math.PI * 2;
      const rr = r + amp * Math.sin(lobes * t + phase);
      d += `${i ? 'L' : 'M'}${f(cx + rr * Math.cos(t))} ${f(cy + rr * Math.sin(t))}`;
    }
  }
  return d;
}

function waves(width: number, y0: number, rows: number, gap: number) {
  let d = '';
  for (let k = 0; k < rows; k++) {
    for (let x = 0; x <= width; x += 6) {
      const y = y0 + k * gap + 7 * Math.sin(x / 23 + k * 0.55) + 3 * Math.sin(x / 9 - k);
      d += `${x ? 'L' : 'M'}${x} ${f(y)}`;
    }
  }
  return d;
}

// The rosette sits right of centre and low enough to clear an installed app's flat status bar.
const ROSETTE = rosette(520, 120, 104, 15, 12, 14) + rosette(520, 120, 64, 10, 9, 10);
const WAVES = waves(640, 18, 14, 15);

/** Home's banknote band: maroon ground, guilloché print, and whatever Home projects into it. */
@Component({
  selector: 'app-band',
  template: `
    <svg class="print" viewBox="0 0 640 236" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <path class="waves" [attr.d]="waves" />
      <path class="rosette" [attr.d]="rosette" />
    </svg>
    <div class="inner"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      overflow: hidden;
      background: var(--note);
      color: var(--on-note);
      padding-top: env(safe-area-inset-top);
    }
    .print {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      fill: none;
      stroke: var(--note-print);
    }
    .waves {
      stroke-width: 1;
      stroke-opacity: 0.1;
    }
    .rosette {
      stroke-width: 0.8;
      stroke-opacity: 0.16;
    }
    .inner {
      position: relative;
      max-width: var(--measure);
      margin: 0 auto;
      height: 14.75rem;
      padding: 0.5rem var(--page-x) 1.375rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    /* The hairline the canvas draws just above the band's foot. */
    .inner::after {
      content: '';
      position: absolute;
      left: var(--page-x);
      right: var(--page-x);
      bottom: 0.625rem;
      height: 1px;
      background: rgb(243 233 220 / 0.25);
    }
  `,
})
export class Band {
  protected readonly rosette = ROSETTE;
  protected readonly waves = WAVES;
}
