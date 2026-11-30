/**
 * Ce que le proxy a servi, résumé pour les compteurs gratuits d'IDEM (Graine) : octets par application et
 * dernière visite d'une page.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../api/config/db.config', () => ({ default: { query: vi.fn() } }));
vi.mock('../../../api/config/redis.config', () => ({ default: {} }));

import { isPageVisit, summarize } from '../../../api/services/meter-usage-report.service';
import { parseAccessLogLine, type AccessLogEntry } from '../../../api/services/traffic-ingestion.service';

const UUID = '68351ee5-67d8-4314-8561-0d31f62482cf';
const entry = (fields: Record<string, unknown>): AccessLogEntry =>
  parseAccessLogLine(
    JSON.stringify({
      RouterName: `https-0-${UUID}@docker`,
      RequestMethod: 'GET',
      RequestPath: '/',
      DownstreamStatus: 200,
      OriginStatus: 200,
      DownstreamContentSize: 1000,
      StartUTC: '2026-11-29T10:00:00Z',
      ...fields,
    })
  )!;

describe('isPageVisit', () => {
  it('compte une page, pas un fichier ni une requête refusée', () => {
    expect(isPageVisit(entry({ RequestPath: '/' }))).toBe(true);
    expect(isPageVisit(entry({ RequestPath: '/contact' }))).toBe(true);
    expect(isPageVisit(entry({ RequestPath: '/a-propos.html?x=1' }))).toBe(true);
    expect(isPageVisit(entry({ RequestPath: '/assets/app.js' }))).toBe(false);
    expect(isPageVisit(entry({ RequestMethod: 'POST' }))).toBe(false);
    expect(isPageVisit(entry({ DownstreamStatus: 404, OriginStatus: 404 }))).toBe(false);
    expect(isPageVisit(entry({ DownstreamStatus: 403, OriginStatus: 0 }))).toBe(false);
  });
});

describe('summarize', () => {
  it('additionne les octets servis et garde la dernière visite d’une page', () => {
    const s = summarize([
      entry({ StartUTC: '2026-11-29T10:00:00Z' }),
      entry({ RequestPath: '/logo.png', DownstreamContentSize: 5000, StartUTC: '2026-11-29T12:00:00Z' }),
      entry({ RequestPath: '/tarifs', StartUTC: '2026-11-29T11:00:00Z' }),
      entry({ DownstreamStatus: 429, OriginStatus: 0, DownstreamContentSize: 99 }),
    ]).get(UUID)!;
    expect(s.bytes).toBe(7000);
    expect(s.lastVisit?.toISOString()).toBe('2026-11-29T11:00:00.000Z');
  });
});
