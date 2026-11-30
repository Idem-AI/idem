import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Édition communautaire : rien à gérer ni à acheter (`IDOMAIN_AVAILABLE` est faux). */
@Component({ selector: 'idem-domain-manage', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
export class DomainManageComponent {
  readonly apiUrl = input.required<string>();
  readonly appUuid = input.required<string>();
  readonly lang = input('fr');
  readonly changed = output<void>();
  reload(): void {}
}

@Component({ selector: 'idem-domain-purchase', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
export class DomainPurchaseComponent {
  readonly apiUrl = input.required<string>();
  readonly appUuid = input<string>();
  readonly appName = input<string>();
  readonly lang = input('fr');
  readonly topupUrl = input.required<string>();
  readonly initial = input('');
  readonly closed = output<void>();
  readonly finished = output<void>();
}
