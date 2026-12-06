import { Component, input } from '@angular/core';

/** One stroke family for every icon: 24px grid, 1.75 stroke, round joins. */
export const ICONS = {
  home: 'M3.5 10.5 12 3.5l8.5 7V20.5h-5.5v-6h-6v6H3.5z',
  transactions: 'M4 6.5h16M4 12h16M4 17.5h10',
  budget: 'M5 20V12M10.5 20V5M16 20v-9M3 20.5h18',
  portfolio: 'M3.5 16.5l5.5-5.5 4 4 7.5-7.5M15 7.5h5.5V13',
  more: 'M4.5 4.5h5.5V10H4.5zM14 4.5h5.5V10H14zM4.5 14h5.5v5.5H4.5zM14 14h5.5v5.5H14z',
  plus: 'M12 4.5v15M4.5 12h15',
  chevron: 'M9.5 6l6 6-6 6',
} as const;

@Component({
  selector: 'app-icon',
  template: `<svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="d()" /></svg>`,
  styles: `
    :host {
      display: inline-grid;
      width: 1.5rem;
      height: 1.5rem;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<keyof typeof ICONS>();
  protected d = () => ICONS[this.name()];
}
