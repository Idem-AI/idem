/**
 * @idem/shared-idomain — édition communautaire : aucun vendeur de noms de domaine.
 *
 * Les applications lisent `IDOMAIN_AVAILABLE` pour ne pas proposer l'achat ; un nom acheté ailleurs se branche avec
 * ses réglages DNS. Pour brancher votre propre service, remplacez ce paquet par un module de même surface.
 */
export const IDOMAIN_AVAILABLE: boolean = false;

export interface Connection {
  id: string;
  host: string;
  status: string;
  method?: string;
}

export interface IdomainClient {
  connect(input: { host: string; appUuid: string }): Promise<Connection>;
  detach(id: string): Promise<void>;
  connection(id: string): Promise<Connection>;
}

const unavailable = (): Promise<never> => Promise.reject(new Error('Aucun service de noms de domaine dans cette édition.'));

export function createIdomainClient(_apiUrl: string, _language: () => string = () => 'fr'): IdomainClient {
  return { connect: unavailable, detach: unavailable, connection: unavailable };
}

export function idomainText(_lang: string, _key: string, _params: Record<string, string | number> = {}): string {
  return '';
}
