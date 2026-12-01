import type { Connection } from '../index';

export { domainsvcText } from '../index';

export function useDomainConnections(_apiUrl: string, _appUuid: string | null | undefined, _refreshKey = 0, _options: { includeExternal?: boolean } = {}): Connection[] {
  return [];
}
