import { Component, input } from '@angular/core';

/** One stroke family for every icon: 24px grid, 1.5 stroke, round joins. */
export const ICONS = {
  home: 'M3.5 10.5 12 3.5l8.5 7V20.5h-5.5v-6h-6v6H3.5z',
  transactions: 'M4 6.5h16M4 12h16M4 17.5h10',
  budget: 'M5 20V12M10.5 20V5M16 20v-9M3 20.5h18',
  portfolio: 'M3.5 16.5l5.5-5.5 4 4 7.5-7.5M15 7.5h5.5V13',
  more: 'M4.5 4.5h5.5V10H4.5zM14 4.5h5.5V10H14zM4.5 14h5.5v5.5H4.5zM14 14h5.5v5.5H14z',
  plus: 'M12 4.5v15M4.5 12h15',
  chevron: 'M9.5 6l6 6-6 6',
  out: 'M7 17L17 7M9 7h8v8',
  in: 'M17 7L7 17M15 17H7V9',
  transfer: 'M4 8.5h14l-3.5-3.5M20 15.5H6l3.5 3.5',
  history: 'M12 7.5V12l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4.5V8.5h4',
  loans: 'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.7c2 .6 3.5 2.4 3.5 4.8',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.3-1.3',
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
      stroke-width: 1.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<keyof typeof ICONS>();
  protected d = () => ICONS[this.name()];
}
