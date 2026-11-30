/** Édition communautaire : aucun service de noms de domaine. Le catalogue est vide, aucune offre n'en propose. */
export interface DomainPrice {
  priceXaf: number | null;
  renewalXaf: number | null;
  packXaf: number | null;
}

export const idomainClient = {
  async catalog(): Promise<Record<string, DomainPrice>> {
    return {};
  },
  async prepaidOrder(_input: { userId: string; domain: string; reference: string; source: 'pack' | 'pass' | 'idem'; appUuid?: string }): Promise<{ id: string; status: string }> {
    throw new Error('Aucun service de noms de domaine dans cette édition.');
  },
  async userDomains(_userId: string): Promise<{ domains: unknown[]; orders: unknown[] }> {
    return { domains: [], orders: [] };
  },
  webUrl(): string {
    return '';
  },
};

/** Extension d'un nom enregistrable (`ma-boutique.africa` → `africa`), ou null s'il est invalide. */
export function domainExtension(domain: string): string | null {
  const match = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.([a-z]{2,24})$/.exec(domain.trim().toLowerCase());
  return match ? match[1] : null;
}
