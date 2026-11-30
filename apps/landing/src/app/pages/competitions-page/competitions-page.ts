import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageArtComponent } from '../../shared/components/page-art/page-art';
import { OVERVIEW, OVERVIEW_GUARANTEES, OVERVIEW_STEPS, SERVICES } from './competitions-content';
import { competitionsUrl } from './competitions-url';

/**
 * IDEM Compétitions : l'offre aux organisations, présentée sur la landing. Le service se configure et s'achète dans
 * sa console (`competitionsUrl`) ; cette page explique, puis y envoie.
 */
@Component({
  selector: 'app-competitions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageArtComponent],
  templateUrl: './competitions-page.html',
  styleUrls: ['../../shared/styles/editorial-page.css', './competitions-page.css'],
})
export class CompetitionsPage {
  protected readonly text = OVERVIEW;
  protected readonly steps = OVERVIEW_STEPS;
  protected readonly guarantees = OVERVIEW_GUARANTEES;
  protected readonly services = SERVICES;
  protected readonly consoleUrl = competitionsUrl();
  protected readonly openUrl = `${competitionsUrl()}/organisation`;
  protected readonly packsUrl = `${competitionsUrl()}/#organisations`;
  protected readonly applyUrl = `${competitionsUrl()}/competitions`;
}
