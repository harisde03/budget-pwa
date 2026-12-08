import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiError } from './api';
import { Icon } from './icon';
import { dayTitle, fullDate, grouped, monthTitle, parseRp, relDay, rp, thisMonth, today } from './money';
import { Borrower, Loan, LoanDraft, LoanType, Store, Summary, UNDO_MS } from './store';
import { S } from './strings';
import { Sheet, Toast, WalletBadge, goBack } from './ui';

type Form = { edit: Loan | null; type: LoanType; borrower: string; amount: string; neg: boolean; wallet: string; date: string; description: string };
type Opt = { key: string; name: string; meta: string; avatar?: boolean; wallet?: boolean };

const TYPES: LoanType[] = ['Lent', 'Repaid', 'Adjust'];
const message = (e: unknown) => (e instanceof ApiError ? e.message : S.errors['generic']);
/** How an entry moves what the borrower owes: Lent raises it, Repaid and Adjust lower it (the sheet's rule). */
const effectOf = (l: Pick<LoanDraft, 'type' | 'amount'>) => (l.type === 'Lent' ? l.amount : -l.amount);
const signedRp = (n: number) => `${n < 0 ? '−' : '+'}${grouped(n)}`;
const shortDate = (d: string) => new Date(`${d}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** Months of entries shown before "Load entries before …". */
const MONTHS_STEP = 4;

/**
 * Loans: the sheet's per-borrower figures, and the Loan entries list with its filters (who, type, wallet live in
 * the URL, as Activity's do, so Back returns from a borrower to the list). Writes need a connection.
 */
@Component({
  selector: 'app-loans',
  imports: [Icon, Sheet, WalletBadge],
  template: `
    @if (!onEntries()) {
      <header class="title-row">
        <span class="head">
          <button type="button" class="back" [attr.aria-label]="S.loans.back" (click)="back()"><app-icon name="back" /></button>
          <h1>{{ S.more.loans }}</h1>
        </span>
      </header>
      <div class="page">
        @if (!data()) {
          <p class="card pad muted" role="status">{{ error() || S.loans.notLoaded }}</p>
        } @else {
          <div class="total">
            <span class="label">{{ S.loans.stillOwed }}</span>
            <strong>{{ rp(data()!.stillOwed) }}</strong>
            <span class="label">{{ totalMeta() }}</span>
          </div>
          @if (!owing().length && !showSettled()) {
            <div class="card empty">
              <span class="big-badge ok" aria-hidden="true"><app-icon name="check" /></span>
              <strong>{{ S.loans.allSettledTitle }}</strong>
              <p>{{ S.loans.allSettledText }}</p>
            </div>
          }
          @if (people().length) {
            <div class="card">
              @for (b of people(); track b.name) {
                <button type="button" class="row" [attr.aria-label]="S.loans.personAria(b.name, rp(b.owed))" (click)="go({ view: 'entries', who: b.name })">
                  <span class="initial" aria-hidden="true">{{ b.name.charAt(0) }}</span>
                  <span class="lines"><span>{{ b.name }}</span><span class="meta">{{ personMeta(b) }}</span></span>
                  <span class="num" [class.muted]="b.settled">{{ rp(b.owed) }}</span>
                  <app-icon name="chevron" class="chev" />
                </button>
              }
            </div>
          }
          <label class="toggle">
            {{ S.loans.showSettled }}
            <input type="checkbox" [checked]="showSettled()" (change)="showSettled.set($any($event.target).checked)" />
          </label>
          <div class="card">
            <button type="button" class="row all" (click)="go({ view: 'entries' })">
              <span class="badge" aria-hidden="true"><app-icon name="activity" /></span>
              <span class="lines"><span>{{ S.loans.allEntries }}</span><span class="meta">{{ S.loans.allEntriesHint }}</span></span>
              <app-icon name="chevron" class="chev" />
            </button>
          </div>
          <button type="button" class="btn primary big" [disabled]="offline()" (click)="newEntry({})">{{ S.loans.newEntry }}</button>
          @if (offline()) {
            <p class="meta center">{{ S.entry.needsConnection }}</p>
          }
        }
      </div>
    } @else {
      <header class="title-row">
        <span class="head">
          <button type="button" class="back" [attr.aria-label]="S.loans.backToLoans" (click)="back()"><app-icon name="back" /></button>
          <h1>{{ S.loans.entries }}</h1>
        </span>
        <button type="button" class="new-pill" [disabled]="offline()" (click)="newEntry(who() ? { borrower: who()! } : {})">
          <app-icon name="plus" />{{ S.loans.newShort }}
        </button>
      </header>
      <div class="page">
        <div class="controls">
          @if (person(); as p) {
            <div class="card who">
              <span class="who-head">
                <span class="initial small" aria-hidden="true">{{ p.name.charAt(0) }}</span>
                <span class="lines grow">
                  <strong>{{ p.name }}</strong>
                  <span class="meta num">{{ p.settled ? S.loans.settled : S.loans.lentRepaid(rp(p.lent), rp(p.repaid)) }}</span>
                </span>
                <span class="lines end num">
                  <span class="meta">{{ p.owed < 0 ? S.loans.overpaidLabel : S.loans.owedLabel }}</span>
                  <strong class="owed">{{ rp(p.owed < 0 ? -p.owed : p.owed) }}</strong>
                </span>
              </span>
              @if (p.owed < 0) {
                <p class="note">{{ S.loans.overpaidNote(p.name, rp(-p.owed)) }}</p>
              }
              <span class="two">
                @if (!p.settled) {
                  <button type="button" class="btn" [disabled]="offline()" (click)="sheet.set('settle')">{{ S.loans.settle }}</button>
                }
                <button type="button" class="btn primary" [class.span]="p.settled" [disabled]="offline()" (click)="primary(p)">{{ primaryLabel(p) }}</button>
              </span>
            </div>
          } @else {
            <div class="totals">
              <div class="card total"><span class="label">{{ S.loans.lent }}</span><strong class="num">{{ rp(sums().lent) }}</strong></div>
              <div class="card total"><span class="label">{{ S.loans.repaidAdjusted }}</span><strong class="num">{{ rp(sums().back) }}</strong></div>
            </div>
          }
          <label class="search">
            <app-icon name="search" />
            <input type="search" [attr.aria-label]="S.loans.search" [placeholder]="S.loans.searchPlaceholder" [value]="q()" (input)="q.set($any($event.target).value)" />
            @if (q().trim()) {
              <button type="button" class="clear" [attr.aria-label]="S.loans.clearSearch" (click)="q.set('')"><app-icon name="close" /></button>
            }
          </label>
          <div class="filters">
            @for (f of filterPills(); track f.kind) {
              <button type="button" class="filter" [class.active]="f.active" aria-haspopup="dialog" [attr.aria-label]="S.loans.filterAria(f.title, f.label)" (click)="opt.set(f.kind)">
                <span class="ellipsis">{{ f.label }}</span><app-icon name="down" />
              </button>
            }
          </div>
          @if (activeFilters().length) {
            <div class="showing">
              <span class="ellipsis">{{ S.loans.showing(activeFilters(), shown().length) }}</span>
              <button type="button" class="link" (click)="go({ who: null, type: null, wallet: null })">{{ S.loans.clearFilters }}</button>
            </div>
          }
        </div>

        @for (g of groups(); track g.month) {
          <section class="group">
            <h2 class="group-head"><span>{{ g.label }}</span><span>{{ g.total }}</span></h2>
            <div class="card">
              @for (e of g.rows; track e.ref.id) {
                <button type="button" class="row entry" aria-haspopup="dialog" (click)="openEntry(e)">
                  <span class="icons" aria-hidden="true">
                    <span class="initial small">{{ e.borrower.charAt(0) }}</span>
                    @if (e.wallet) {
                      <app-wallet class="corner" [name]="e.wallet" />
                    }
                  </span>
                  <span class="lines">
                    <span class="ellipsis">{{ e.description || S.loans.types[e.type] }}</span>
                    <span class="meta ellipsis">{{ e.borrower }} · {{ shortDate(e.date) }} · {{ e.wallet || S.loans.noWallet }}</span>
                  </span>
                  <span class="lines end num">
                    <span>{{ rp(e.amount) }}</span>
                    <span class="meta">{{ S.loans.types[e.type].toLowerCase() }}</span>
                  </span>
                </button>
              }
            </div>
          </section>
        } @empty {
          @if (data()) {
            <div class="empty none">
              <strong>{{ S.loans.noMatchTitle }}</strong>
              <p>{{ S.loans.noMatchText }}</p>
            </div>
          }
        }
        @if (olderMonth(); as m) {
          <button type="button" class="btn pill older" (click)="monthsShown.set(monthsShown() + MONTHS_STEP)">{{ S.loans.loadOlder(m) }}</button>
        }
      </div>
    }

    <!-- Filters -->
    <app-sheet [open]="!!opt()" (openChange)="!$event && opt.set(null)" [label]="optTitle()">
      <h2 class="title sheet-title">{{ optTitle() }}</h2>
      @for (o of optRows(); track o.key) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="o.key === optValue()" (click)="pickOpt(o.key)">
          @if (o.avatar) {
            <span class="initial small" aria-hidden="true">{{ o.name.charAt(0) }}</span>
          }
          @if (o.wallet) {
            <app-wallet [name]="o.name" />
          }
          <span class="grow">{{ o.name }}</span>
          <span class="meta">{{ o.meta }}</span>
          @if (o.key === optValue()) { <app-icon name="check" class="tick" /> }
        </button>
      }
    </app-sheet>

    <!-- Settle -->
    <app-sheet [open]="sheet() === 'settle'" (openChange)="!$event && sheet.set(null)" [label]="S.loans.settleTitle(who() ?? '')">
      @if (person(); as p) {
        <h2 class="title">{{ S.loans.settleTitle(p.name) }}</h2>
        <p class="label confirm-text">{{ S.loans.settleText(rp(p.owed), p.name) }}</p>
        <span class="two">
          <button type="button" class="btn big plain" (click)="sheet.set(null)">{{ S.loans.cancel }}</button>
          <button type="button" class="btn big primary" [disabled]="busy() || offline()" [attr.aria-busy]="busy()" (click)="settle(p)">{{ S.loans.settle }}</button>
        </span>
      }
    </app-sheet>

    <!-- Entry details -->
    <app-sheet [open]="sheet() === 'entry'" (openChange)="!$event && sheet.set(null)" [label]="S.loans.details">
      @if (entry(); as e) {
        <div class="detail">
          <span class="label">{{ S.loans.types[e.type] }} · #{{ e.ref.id }}</span>
          <strong class="hero num">{{ rp(e.amount) }}</strong>
          <span>{{ e.description }}</span>
        </div>
        <dl class="fields">
          <div><dt>{{ S.loans.borrower }}</dt><dd>{{ e.borrower }}</dd></div>
          <div><dt>{{ S.loans.wallet }}</dt><dd>{{ e.wallet || S.loans.noWalletAdjust }}</dd></div>
          <div><dt>{{ S.activity.date }}</dt><dd>{{ fullDate(e.date) }}</dd></div>
          <div><dt>{{ S.loans.effect }}</dt><dd class="num">{{ signedRp(effectOf(e)) }}</dd></div>
        </dl>
        <span class="two">
          <button type="button" class="btn big danger" [disabled]="offline()" (click)="sheet.set('confirm')">{{ S.activity.delete }}</button>
          <button type="button" class="btn big primary" [disabled]="offline()" (click)="editEntry(e)">{{ S.activity.edit }}</button>
        </span>
        @if (offline()) {
          <p class="meta center">{{ S.entry.needsConnection }}</p>
        }
      }
    </app-sheet>

    <!-- Delete confirm -->
    <app-sheet [open]="sheet() === 'confirm'" (openChange)="!$event && sheet.set('entry')" [label]="S.activity.deleteTitle">
      @if (entry(); as e) {
        <h2 class="title">{{ S.activity.deleteTitle }}</h2>
        <p class="label confirm-text">{{ deleteText(e) }}</p>
        <span class="two">
          <button type="button" class="btn big plain" (click)="sheet.set('entry')">{{ S.activity.keep }}</button>
          <button type="button" class="btn big danger solid" (click)="remove(e)">{{ S.activity.delete }}</button>
        </span>
      }
    </app-sheet>

    <!-- New / edit entry, laid out like Add's panel -->
    <app-sheet [open]="sheet() === 'form'" (openChange)="!$event && sheet.set(null)" [label]="formTitle()">
      @if (form(); as f) {
        <form class="form" novalidate (submit)="$event.preventDefault(); save()">
          <h2 class="title">{{ formTitle() }}</h2>
          <div class="segmented" role="tablist" [attr.aria-label]="S.loans.entryType">
            @for (t of types; track t) {
              <button type="button" role="tab" [attr.aria-selected]="f.type === t" (click)="patch({ type: t, neg: false })">{{ S.loans.types[t] }}</button>
            }
          </div>
          @if (f.type === 'Adjust') {
            <p class="meta hint">{{ S.loans.adjustHint }}</p>
          }

          <button type="button" class="field-btn tall" aria-haspopup="dialog" [attr.aria-label]="S.loans.borrowerAria(f.borrower || S.loans.chooseWho)" (click)="openPicker('borrower')">
            <span class="initial small" [class.blank]="!f.borrower" aria-hidden="true">{{ f.borrower ? f.borrower.charAt(0) : '?' }}</span>
            <span class="lines grow">
              <span class="name-line">
                <span class="muted">{{ S.loans.borrower }}</span>
                <span [class.muted]="!f.borrower">{{ f.borrower || S.loans.chooseWho }}</span>
                @if (isNew()) { <span class="new-tag">{{ S.loans.isNew }}</span> }
              </span>
              @if (f.borrower) { <span class="meta num">{{ borrowerMeta() }}</span> }
            </span>
            <span class="change">{{ f.borrower ? S.loans.change : S.loans.choose }}</span>
          </button>

          @if (f.type !== 'Adjust') {
            <button type="button" class="field-btn" aria-haspopup="dialog" [attr.aria-label]="S.loans.walletAria(walletLabel(), f.wallet)" (click)="openPicker('wallet')">
              <app-wallet [name]="f.wallet" style="--size: 1.875rem" />
              <span class="grow"><span class="muted">{{ walletLabel() }}</span> {{ f.wallet }}</span>
              <span class="change">{{ S.loans.change }}</span>
            </button>
          }

          <div class="line">
            <label class="chip date" [attr.aria-label]="S.loans.dateAria(day(f.date))">
              <app-icon name="calendar" />{{ day(f.date) }}
              <input type="date" [value]="f.date" (change)="$any($event.target).value && patch({ date: $any($event.target).value })" />
            </label>
            <input class="input pill grow" type="text" autocomplete="off" maxlength="500" [placeholder]="S.loans.description" [attr.aria-label]="S.loans.description"
              [value]="f.description" (input)="patch({ description: $any($event.target).value })" />
          </div>

          <div class="line">
            @if (f.type === 'Adjust') {
              <button type="button" class="neg-btn" [attr.aria-label]="S.loans.negative" [attr.aria-pressed]="f.neg" (click)="patch({ neg: !f.neg })">−</button>
            }
            <label class="amount-box">
              <span class="cur" aria-hidden="true">{{ f.type === 'Adjust' && f.neg ? '−' : '' }}Rp</span>
              <input type="text" inputmode="numeric" autocomplete="off" placeholder="0" [attr.aria-label]="S.loans.amountAria" [value]="f.amount" (input)="typed($event)" />
            </label>
            <button type="submit" class="save" [attr.aria-label]="f.edit ? S.loans.saveChanges : S.loans.save"
              [attr.aria-disabled]="busy() || offline()" [class.off]="busy() || offline()" [attr.aria-busy]="busy()">
              <app-icon name="check" />
            </button>
          </div>
          <span role="status" class="preview" [class.neg]="!!formError()">{{ formError() || hint() }}</span>
          @if (offline()) {
            <span class="meta">{{ S.entry.needsConnection }}</span>
          }
        </form>
      }
    </app-sheet>

    <!-- Borrower list, over the form -->
    <app-sheet [open]="picker() === 'borrower'" (openChange)="!$event && picker.set(null)" [label]="S.loans.borrower">
      <h2 class="title sheet-title">{{ S.loans.borrower }}</h2>
      <label class="search find">
        <app-icon name="search" />
        <input type="search" autocomplete="off" maxlength="100" [attr.aria-label]="S.loans.searchBorrowers" [placeholder]="S.loans.searchBorrowersPlaceholder"
          [value]="bq()" (input)="bq.set($any($event.target).value)" (keydown.enter)="$event.preventDefault(); canAddNew() && pickBorrower(bq().trim())" />
      </label>
      @if (canAddNew()) {
        <button type="button" class="sheet-row add-new" (click)="pickBorrower(bq().trim())">
          <span class="initial small plus" aria-hidden="true"><app-icon name="plus" /></span>
          <span class="lines grow"><span>{{ S.loans.addBorrower(bq().trim()) }}</span><span class="meta">{{ S.loans.savedWithEntry }}</span></span>
        </button>
      }
      @for (b of borrowerRows(); track b.name) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="b.name === form()?.borrower" (click)="pickBorrower(b.name)">
          <span class="initial small" aria-hidden="true">{{ b.name.charAt(0) }}</span>
          <span class="grow">{{ b.name }}</span>
          <span class="meta num">{{ owedMeta(b.owed, true) }}</span>
          @if (b.name === form()?.borrower) { <app-icon name="check" class="tick" /> }
        </button>
      }
      @if (bq().trim() && !borrowerRows().length) {
        <p class="meta nobody">{{ S.loans.nobodyCalled(bq().trim()) }}</p>
      }
    </app-sheet>

    <!-- Wallet list, over the form -->
    <app-sheet [open]="picker() === 'wallet'" (openChange)="!$event && picker.set(null)" [label]="walletLabel()">
      <h2 class="title sheet-title">{{ walletLabel() }}</h2>
      @for (w of wallets(); track w) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="w === form()?.wallet" (click)="patch({ wallet: w }); picker.set(null)">
          <app-wallet [name]="w" />
          <span class="grow">{{ w }}</span>
          <span class="muted num">{{ rp(balance(w)) }}</span>
          @if (w === form()?.wallet) { <app-icon name="check" class="tick" /> }
        </button>
      }
    </app-sheet>
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      gap: 0.125rem;
    }
    .back {
      width: 2.75rem;
      height: 2.75rem;
      margin-left: -0.75rem;
      border: 0;
      background: none;
      color: var(--link);
      display: grid;
      place-items: center;
    }
    .back app-icon {
      width: 1.375rem;
      height: 1.375rem;
    }
    .new-pill {
      height: 2.25rem;
      padding: 0 0.875rem 0 0.625rem;
      border: 0;
      border-radius: 999px;
      background: var(--press);
      color: var(--on-press);
      display: flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.8125rem;
      font-weight: 500;
    }
    .new-pill:disabled {
      opacity: 0.55;
    }
    .new-pill app-icon {
      width: 1rem;
      height: 1rem;
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    .center {
      text-align: center;
    }
    .total {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 0 0.125rem;
    }
    .total > strong {
      font-size: 1.75rem;
      font-weight: 600;
      letter-spacing: -0.015em;
      font-variant-numeric: tabular-nums;
    }
    .big-badge.ok {
      color: var(--pos);
    }
    .initial {
      flex: none;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 50%;
      background: var(--selected-soft);
      color: var(--link);
      display: grid;
      place-items: center;
      font-size: 0.8125rem;
      font-weight: 600;
    }
    .initial.small {
      width: 2rem;
      height: 2rem;
      font-size: 0.75rem;
    }
    .initial.blank {
      background: var(--paper);
    }
    .initial.plus app-icon {
      width: 1rem;
      height: 1rem;
    }
    .chev {
      flex: none;
      width: 1rem;
      height: 1rem;
      color: var(--meta);
    }
    .toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 2.75rem;
      padding: 0 0.125rem;
    }
    .toggle input {
      width: 1.375rem;
      height: 1.375rem;
      accent-color: var(--press);
    }
    .all {
      text-align: left;
      color: var(--ink);
    }
    .all .badge app-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .lines {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      min-width: 0;
    }
    .lines.end {
      flex: none;
      align-items: flex-end;
    }
    .controls {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .who {
      padding: 0.875rem;
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
    .who-head {
      display: flex;
      align-items: center;
      gap: 0.625rem;
    }
    .who-head strong {
      font-weight: 600;
    }
    .owed {
      font-size: 1.125rem;
    }
    .note {
      margin: 0;
      padding: 0.625rem 0.75rem;
      border-radius: 0.625rem;
      background: var(--paper);
      font-size: 0.78125rem;
      line-height: 1.45;
      color: var(--secondary);
    }
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .two .span {
      grid-column: 1 / -1;
    }
    .btn.plain {
      color: var(--ink);
    }
    .totals {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.625rem;
    }
    .totals .total {
      padding: 0.75rem 0.875rem;
      border-radius: 0.875rem;
      gap: 0.125rem;
    }
    .totals .label {
      font-size: 0.75rem;
    }
    .totals strong {
      font-size: 1rem;
      font-weight: 600;
    }
    .search.find {
      height: 2.75rem;
      border-radius: 0.75rem;
      margin-bottom: 0.375rem;
    }
    .group {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .group-head {
      display: flex;
      justify-content: space-between;
      padding: 0 0.25rem;
      font-size: 0.71875rem;
      font-weight: 400;
      color: var(--secondary);
      font-variant-numeric: tabular-nums;
    }
    .group-head span:first-child {
      font-weight: 600;
    }
    .row.entry {
      padding: 0.75rem 0.875rem;
    }
    .icons {
      position: relative;
      flex: none;
    }
    .icons .corner {
      --size: 1.25rem;
      position: absolute;
      right: -0.25rem;
      bottom: -0.25rem;
      background: var(--surface);
      box-shadow: 0 0 0 1px var(--border);
    }
    .none {
      padding: 2.5rem 0.75rem;
    }
    .older {
      align-self: stretch;
      min-height: 2.75rem;
    }
    .confirm-text {
      line-height: 1.5;
      padding: 0.5rem 0 0.75rem;
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding-bottom: 1rem;
    }
    .hero {
      font-size: 1.625rem;
      font-weight: 600;
      letter-spacing: -0.015em;
    }
    .fields {
      margin: 0 0 1rem;
      border-top: 1px solid var(--divider);
    }
    .fields div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.625rem 0;
      border-bottom: 1px solid var(--divider);
    }
    .fields dt {
      color: var(--secondary);
    }
    .fields dd {
      margin: 0;
      text-align: right;
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .hint {
      margin: -0.25rem 0 0;
      line-height: 1.45;
    }
    .field-btn {
      min-height: 3rem;
      border-radius: 0.75rem;
      border: 1px solid var(--control-border);
      background: var(--surface);
      color: var(--ink);
      padding: 0 0.75rem;
      display: flex;
      align-items: center;
      gap: 0.625rem;
      text-align: left;
    }
    .field-btn.tall {
      min-height: 3.25rem;
      padding-block: 0.5rem;
    }
    .name-line {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }
    .new-tag {
      font-size: 0.65625rem;
      color: var(--link);
      background: var(--selected-soft);
      padding: 0.125rem 0.375rem;
      border-radius: 0.3125rem;
    }
    .change {
      flex: none;
      color: var(--link);
      font-weight: 500;
    }
    .line {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    /* The native date picker sits invisibly over the chip, so a tap opens the phone's own calendar. */
    .chip.date {
      position: relative;
      gap: 0.375rem;
    }
    .chip.date input {
      position: absolute;
      inset: 0;
      opacity: 0;
      width: 100%;
    }
    .neg-btn {
      flex: none;
      width: 2.75rem;
      height: 3.5rem;
      border-radius: 0.875rem;
      border: 1px solid var(--control-border);
      background: var(--surface);
      color: var(--ink);
      font-size: 1.375rem;
      font-weight: 600;
    }
    .neg-btn[aria-pressed='true'] {
      border-color: transparent;
      background: var(--press);
      color: var(--on-press);
    }
    .amount-box {
      flex: 1;
      min-width: 0;
      height: 3.5rem;
      border-radius: 0.875rem;
      background: var(--paper);
      padding: 0 0.875rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .amount-box:focus-within {
      outline: 2px solid var(--link);
    }
    .cur {
      font-size: 1.125rem;
      font-weight: 500;
      color: var(--secondary);
    }
    .amount-box input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      padding: 0;
      font-size: 1.625rem;
      font-weight: 600;
      letter-spacing: -0.015em;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .save {
      flex: none;
      width: 3.5rem;
      height: 3.5rem;
      border: 0;
      border-radius: 0.875rem;
      background: var(--press);
      color: var(--on-press);
      display: grid;
      place-items: center;
    }
    .save.off {
      background: light-dark(#c9b3b8, #4a3439);
    }
    .save app-icon {
      width: 1.5rem;
      height: 1.5rem;
    }
    .preview {
      min-height: 1.5rem;
      margin-top: -0.375rem;
      display: flex;
      align-items: center;
      font-size: 0.8125rem;
      color: var(--secondary);
    }
    .preview.neg {
      color: var(--neg);
    }
    .add-new {
      min-height: 3.5rem;
      color: var(--link);
      text-align: left;
    }
    .add-new .initial {
      background: var(--selected-soft);
    }
    .add-new .lines > span:first-child {
      font-weight: 500;
    }
    .nobody {
      padding: 0.625rem 0.125rem;
    }
  `,
})
export class Loans {
  protected readonly store = inject(Store);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  protected readonly S = S;
  protected readonly rp = rp;
  protected readonly fullDate = fullDate;
  protected readonly shortDate = shortDate;
  protected readonly effectOf = effectOf;
  protected readonly signedRp = signedRp;
  protected readonly types = TYPES;
  protected readonly MONTHS_STEP = MONTHS_STEP;
  protected readonly offline = this.store.offline;

  protected readonly onEntries = computed(() => this.params().get('view') === 'entries');
  protected readonly who = computed(() => this.params().get('who'));
  private readonly type = computed(() => this.params().get('type') as LoanType | null);
  private readonly wallet = computed(() => this.params().get('wallet'));

  protected readonly sheet = signal<'settle' | 'entry' | 'confirm' | 'form' | null>(null);
  protected readonly opt = signal<'who' | 'type' | 'wallet' | null>(null);
  protected readonly picker = signal<'borrower' | 'wallet' | null>(null);
  protected readonly showSettled = signal(false);
  protected readonly q = signal('');
  protected readonly bq = signal('');
  protected readonly monthsShown = signal(MONTHS_STEP);
  protected readonly entry = signal<Loan | null>(null);
  protected readonly form = signal<Form | null>(null);
  protected readonly formError = signal('');
  protected readonly busy = signal(false);
  /** Deleted on the phone, waiting out the Undo window. */
  private readonly hidden = signal<Set<number>>(new Set());

  protected readonly data = computed(() => this.store.loans()?.data);
  protected readonly error = computed(() => this.store.errors()['loans']);
  private readonly borrowers = computed(() => this.data()?.borrowers ?? []);
  private readonly entries = computed(() => (this.data()?.entries ?? []).filter((e) => !this.hidden().has(e.ref.id)));
  protected readonly owing = computed(() => this.borrowers().filter((b) => !b.settled));
  protected readonly people = computed(() => (this.showSettled() ? this.borrowers() : this.owing()));
  private readonly find = (name: string | null | undefined) => this.borrowers().find((b) => b.name === name);
  protected readonly person = computed(() => {
    const n = this.who();
    return n ? this.find(n) ?? { name: n, lent: null, repaid: null, owed: 0, settled: true } : null;
  });

  protected readonly totalMeta = computed(() => {
    const owing = this.owing();
    if (!owing.length) return S.loans.allSettledMeta;
    const over = owing.find((b) => b.owed < 0);
    const lent = this.store.summaries()[thisMonth()]?.data.totals.lentThisMonth;
    const tail = over ? S.loans.overpaidBy(over.name, rp(-over.owed)) : lent ? S.loans.lentThisMonth(rp(lent)) : '';
    return [S.loans.byPeople(owing.filter((b) => b.owed > 0).length), tail].filter(Boolean).join(' · ');
  });

  // ---- entries list ------------------------------------------------------

  protected readonly shown = computed(() => {
    const [who, type, wallet, q] = [this.who(), this.type(), this.wallet(), this.q().trim().toLowerCase()];
    return this.entries().filter(
      (e) =>
        (!who || e.borrower === who) &&
        (!type || e.type === type) &&
        (!wallet || e.wallet === wallet) &&
        (!q || e.description.toLowerCase().includes(q) || e.borrower.toLowerCase().includes(q)),
    );
  });

  /** The list's own sums, for the two cards when no borrower is picked: Repaid and Adjust together, as the sheet counts them. */
  protected readonly sums = computed(() =>
    this.shown().reduce((s, e) => (e.type === 'Lent' ? { ...s, lent: s.lent + e.amount } : { ...s, back: s.back + e.amount }), { lent: 0, back: 0 }),
  );

  private readonly allGroups = computed(() => {
    const out: { month: string; label: string; total: string; rows: Loan[] }[] = [];
    let lent = 0;
    let back = 0;
    const close = () => {
      const g = out[out.length - 1];
      if (g) g.total = S.loans.groupTotal(rp(lent), back ? rp(back) : null);
    };
    for (const e of this.shown()) {
      const m = e.date.slice(0, 7);
      if (out[out.length - 1]?.month !== m) {
        close();
        out.push({ month: m, label: monthTitle(m), total: '', rows: [] });
        [lent, back] = [0, 0];
      }
      out[out.length - 1].rows.push(e);
      if (e.type === 'Lent') lent += e.amount;
      else back += e.amount;
    }
    close();
    return out;
  });
  protected readonly groups = computed(() => this.allGroups().slice(0, this.monthsShown()));
  /** "Load entries before September": names the oldest month shown. */
  protected readonly olderMonth = computed(() => {
    const g = this.groups();
    return this.allGroups().length > g.length ? monthTitle(g[g.length - 1].month).split(' ')[0] : null;
  });

  protected readonly filterPills = computed(() => [
    { kind: 'who' as const, title: S.loans.borrower, label: this.who() ?? S.loans.borrower, active: !!this.who() },
    { kind: 'type' as const, title: S.loans.type, label: this.type() ? S.loans.types[this.type()!] : S.loans.allTypes, active: !!this.type() },
    { kind: 'wallet' as const, title: S.loans.wallet, label: this.wallet() ?? S.loans.wallet, active: !!this.wallet() },
  ]);
  protected readonly activeFilters = computed(() => [this.who(), this.type() && S.loans.types[this.type()!], this.wallet()].filter((x): x is string => !!x));

  protected readonly optTitle = computed(() => this.filterPills().find((f) => f.kind === this.opt())?.title ?? '');
  protected readonly optValue = computed(() => ({ who: this.who(), type: this.type(), wallet: this.wallet() })[this.opt() ?? 'who'] ?? '');
  protected readonly optRows = computed<Opt[]>(() => {
    const all = this.entries();
    const count = (f: (e: Loan) => boolean) => String(all.filter(f).length);
    switch (this.opt()) {
      case 'who':
        return [{ key: '', name: S.loans.allBorrowers, meta: '' }, ...this.borrowers().map((b) => ({ key: b.name, name: b.name, meta: count((e) => e.borrower === b.name), avatar: true }))];
      case 'type':
        return [{ key: '', name: S.loans.allTypes, meta: String(all.length) }, ...TYPES.map((t) => ({ key: t, name: S.loans.types[t], meta: count((e) => e.type === t) }))];
      case 'wallet':
        return [{ key: '', name: S.loans.allWallets, meta: '' }, ...this.wallets().map((w) => ({ key: w, name: w, meta: count((e) => e.wallet === w), wallet: true }))];
      default:
        return [];
    }
  });

  // ---- form --------------------------------------------------------------

  protected readonly wallets = computed(() => this.store.ordered((this.store.boot()?.data.wallets ?? []).map((w) => w.name), 'wallets'));
  protected readonly isNew = computed(() => {
    const n = this.form()?.borrower;
    return !!n && !this.find(n);
  });
  protected readonly formTitle = computed(() => (this.form()?.edit ? S.loans.editTitle(this.form()!.edit!.ref.id) : S.loans.newEntry));
  protected readonly walletLabel = computed(() => (this.form()?.type === 'Repaid' ? S.loans.receivedInto : S.loans.paidFrom));
  protected readonly borrowerMeta = computed(() => (this.isNew() ? S.loans.addedOnSave : this.owedMeta(this.find(this.form()?.borrower)?.owed ?? 0, false)));

  protected readonly canAddNew = computed(() => {
    const t = this.bq().trim().toLowerCase();
    return !!t && !this.borrowers().some((b) => b.name.toLowerCase() === t);
  });
  protected readonly borrowerRows = computed(() => {
    const t = this.bq().trim().toLowerCase();
    return this.borrowers().filter((b) => !t || b.name.toLowerCase().includes(t));
  });

  /** A preview from the sheet's own owed figure, less what the entry being edited already counts for; the sheet does the real sum. */
  protected readonly hint = computed(() => {
    const f = this.form();
    if (!f) return '';
    if (!f.borrower) return S.loans.chooseFirst;
    const amount = parseRp(f.amount);
    if (!amount) return f.type === 'Adjust' ? S.loans.typeAdjust : S.loans.typeAmount;
    const prior = f.edit && f.edit.borrower === f.borrower ? effectOf(f.edit) : 0;
    const owed = (this.find(f.borrower)?.owed ?? 0) - prior + effectOf({ type: f.type, amount: f.neg ? -amount : amount });
    return owed < 0 ? S.loans.afterOver(f.borrower, rp(-owed)) : S.loans.after(f.borrower, rp(owed));
  });

  constructor() {
    effect(() => {
      const at = this.store.loans()?.at;
      untracked(() => {
        if (this.store.stale(at)) this.store.loadLoans();
        if (this.store.stale(this.store.summaries()[thisMonth()]?.at)) this.store.loadSummary(thisMonth());
      });
    });
    // A new filter starts the list at the newest months again.
    effect(() => {
      [this.who(), this.type(), this.wallet(), this.q()];
      untracked(() => this.monthsShown.set(MONTHS_STEP));
    });
  }

  /** Change the URL's view and filters; null removes one. */
  protected go(p: Record<string, string | null>) {
    this.router.navigate([], { queryParams: p, queryParamsHandling: 'merge' });
  }

  protected back() {
    goBack(() => this.router.navigateByUrl(this.onEntries() ? '/more/loans' : '/more'));
  }

  protected pickOpt(key: string) {
    this.go({ [this.opt()!]: key || null });
    this.opt.set(null);
  }

  protected day(d: string) {
    return relDay(d, { today: S.today, yesterday: S.yesterday });
  }

  protected personMeta(b: Borrower) {
    if (b.settled) return S.loans.settled;
    return b.owed < 0 ? S.loans.overpaidMeta(rp(-b.owed)) : S.loans.lentRepaid(rp(b.lent), rp(b.repaid));
  }

  protected owedMeta(owed: number, list: boolean) {
    if (owed > 0) return S.loans.owes(rp(owed));
    if (owed < 0) return S.loans.overpaid(rp(-owed));
    return list ? S.loans.settledLower : S.loans.owesNothing;
  }

  protected primaryLabel(p: Borrower) {
    if (p.settled) return S.loans.lendAgain;
    return p.owed < 0 ? S.loans.returnOver(rp(-p.owed)) : S.loans.recordRepayment;
  }

  protected deleteText(e: Loan) {
    return S.loans.deleteText(e.description || S.loans.types[e.type], rp(e.amount), e.type, e.wallet, dayTitle(e.date), e.borrower, signedRp(-effectOf(e)));
  }

  protected balance(w: string) {
    return this.store.summaries()[thisMonth()]?.data.wallets.find((x) => x.name === w)?.balance ?? null;
  }

  protected openEntry(e: Loan) {
    this.entry.set(e);
    this.sheet.set('entry');
  }

  protected openPicker(p: 'borrower' | 'wallet') {
    this.bq.set('');
    this.picker.set(p);
  }

  protected pickBorrower(name: string) {
    this.patch({ borrower: name });
    this.picker.set(null);
  }

  protected patch(p: Partial<Form>) {
    this.form.update((f) => (f ? { ...f, ...p } : f));
    this.formError.set('');
  }

  protected typed(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const n = parseRp(input.value);
    input.value = n === null ? '' : grouped(n);
    this.patch({ amount: input.value });
  }

  private walletFor(type: LoanType) {
    return this.store.lastWallet(type === 'Repaid' ? 'income' : 'expense') ?? this.wallets()[0] ?? '';
  }

  protected newEntry(p: Partial<Form>) {
    const type = p.type ?? 'Lent';
    this.form.set({ edit: null, type, borrower: '', amount: '', neg: false, wallet: this.walletFor(type), date: today(), description: '', ...p });
    this.formError.set('');
    this.sheet.set('form');
  }

  protected primary(p: Borrower) {
    if (p.settled) return this.newEntry({ borrower: p.name });
    if (p.owed < 0) return this.newEntry({ type: 'Lent', borrower: p.name, amount: grouped(-p.owed), description: S.loans.returnDesc });
    this.newEntry({ type: 'Repaid', borrower: p.name });
  }

  protected editEntry(e: Loan) {
    this.form.set({
      edit: e,
      type: e.type,
      borrower: e.borrower,
      amount: grouped(e.amount),
      neg: e.amount < 0,
      wallet: e.wallet || this.walletFor(e.type),
      date: e.date,
      description: e.description,
    });
    this.formError.set('');
    this.sheet.set('form');
  }

  protected async save() {
    const f = this.form();
    if (!f || this.busy() || this.offline()) return;
    const amount = parseRp(f.amount);
    if (!f.borrower) return this.formError.set(S.loans.chooseFirst);
    if (!amount) return this.formError.set(f.type === 'Adjust' ? S.loans.typeAdjust : S.loans.typeAmount);
    const draft: LoanDraft = {
      date: f.date,
      borrower: f.borrower,
      type: f.type,
      amount: f.type === 'Adjust' && f.neg ? -amount : amount,
      wallet: f.type === 'Adjust' ? '' : f.wallet,
      description: f.description.trim(),
    };
    const isNew = this.isNew();
    this.busy.set(true);
    try {
      if (f.edit) {
        const { ref, ...before } = f.edit;
        await this.store.loanWrite('loan.update', { ref, before, after: draft });
      } else {
        await this.store.loanWrite('loan.create', draft, crypto.randomUUID());
      }
      this.sheet.set(null); // a toast cannot show above a modal sheet
      const type = S.loans.types[f.type];
      this.toast.show({ text: f.edit ? S.loans.changesSaved : isNew ? S.loans.added(f.borrower, type) : S.loans.saved(type), icon: 'ok' });
    } catch (e) {
      this.formError.set(message(e));
      if (e instanceof ApiError && e.code === 'CONFLICT') void this.store.loadLoans();
    } finally {
      this.busy.set(false);
    }
  }

  protected async settle(p: Borrower) {
    this.busy.set(true);
    try {
      const r = await this.store.loanWrite<{ summary: Summary | null; amount: number }>('loan.settle', { borrower: p.name, date: today(), description: S.loans.settleDesc });
      this.store.settledLocally(p.name, r.amount);
      this.sheet.set(null);
      this.go({ view: null, who: null, type: null, wallet: null });
      this.toast.show({ text: S.loans.settledToast(p.name), icon: 'ok' });
    } catch (e) {
      this.sheet.set(null);
      this.toast.show({ text: message(e) }, 5000);
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * The row hides at once; the delete goes out after the Undo window.
   * shortcut: unlike Activity, a reload inside those 4 seconds drops the delete (nothing is stored); store it if that bites.
   */
  protected remove(e: Loan) {
    this.sheet.set(null); // the Undo toast cannot show above an open sheet
    const id = e.ref.id;
    const show = (on: boolean) =>
      this.hidden.update((h) => {
        const n = new Set(h);
        if (on) n.delete(id);
        else n.add(id);
        return n;
      });
    show(false);
    const timer = setTimeout(async () => {
      try {
        const { ref, ...before } = e;
        await this.store.loanWrite('loan.delete', { ref, before });
        this.store.dropLoan(id);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'NOT_FOUND') this.store.dropLoan(id); // already gone; IDs are never reused
        else {
          this.toast.show({ text: message(err) }, 5000);
          void this.store.loadLoans();
        }
      } finally {
        show(true);
      }
    }, UNDO_MS);
    this.toast.show(
      {
        text: S.activity.deleted(e.description || S.loans.types[e.type]),
        action: {
          label: S.activity.undo,
          run: () => {
            clearTimeout(timer);
            show(true);
            setTimeout(() => this.toast.show({ text: S.activity.restored }));
          },
        },
      },
      UNDO_MS,
    );
  }
}
