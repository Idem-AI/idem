import type { Connection } from '../index';

export { idomainText } from '../index';

/** Édition communautaire : aucun nom acheté à lister. */
export function useDomainConnections(_apiUrl: string, _appUuid: string | null | undefined, _refreshKey = 0, _options: { includeExternal?: boolean } = {}): Connection[] {
  return [];
}
