import { Component, input } from '@angular/core';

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

// Centred low: clears the top edge (an installed app sits right under a flat status bar) and bleeds off the bottom.
const ROSETTE = rosette(540, 130, 104, 15, 12, 14) + rosette(540, 130, 64, 10, 9, 10);
const WAVES = waves(640, 18, 9, 15);

/** The banknote band every screen opens on: title at left, the screen's figure (projected) at bottom right. */
@Component({
  selector: 'app-band',
  template: `
    <svg class="print" viewBox="0 0 640 170" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <path class="waves" [attr.d]="waves" />
      <path class="rosette" [attr.d]="rosette" />
    </svg>
    <div class="inner">
      <div class="head">
        <h1>{{ title() }}</h1>
        <ng-content select="[bandNav]" />
      </div>
      <div class="value"><ng-content /></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      overflow: hidden;
      background: var(--note);
      color: var(--on-note);
      padding-top: env(safe-area-inset-top);
      /* The note's frame: one fine line just inside the lower edge. */
      box-shadow:
        inset 0 -5px 0 var(--note),
        inset 0 -6px 0 rgb(246 241 228 / 0.4);
    }
    .print {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      fill: none;
      stroke-width: 0.6;
    }
    /* Stronger print in dark, where the band ground is deeper. */
    .waves {
      stroke: light-dark(rgb(246 241 228 / 0.2), rgb(246 241 228 / 0.3));
    }
    .rosette {
      stroke: light-dark(rgb(246 241 228 / 0.24), rgb(246 241 228 / 0.36));
    }
    .inner {
      position: relative;
      max-width: var(--measure);
      margin: 0 auto;
      min-height: 9rem;
      padding: 1.25rem 1.25rem 1rem;
      display: grid;
      align-content: end;
      gap: 0.75rem;
    }
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 0.75rem;
    }
    h1 {
      margin: 0;
      font-size: 2rem;
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.015em;
      text-wrap: balance;
    }
    .value {
      justify-self: end;
    }
    .value:empty {
      display: none;
    }
  `,
})
export class Band {
  readonly title = input.required<string>();
  protected readonly rosette = ROSETTE;
  protected readonly waves = WAVES;
}
