export const DOMAINSVC_AVAILABLE: boolean = false;

export interface Connection {
  id: string;
  host: string;
  status: string;
  method?: string;
}

export interface DomainsvcClient {
  connect(input: { host: string; appUuid: string }): Promise<Connection>;
  detach(id: string): Promise<void>;
  connection(id: string): Promise<Connection>;
}

const unavailable = (): Promise<never> => Promise.reject(new Error('Aucun service de noms de domaine dans cette édition.'));

export function createDomainsvcClient(_apiUrl: string, _language: () => string = () => 'fr'): DomainsvcClient {
  return { connect: unavailable, detach: unavailable, connection: unavailable };
}

export function domainsvcText(_lang: string, _key: string, _params: Record<string, string | number> = {}): string {
  return '';
}
