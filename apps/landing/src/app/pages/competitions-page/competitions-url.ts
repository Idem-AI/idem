import { environment } from '../../../environments/environment';

/** La console d'IDEM Compétitions : son adresse se déduit de l'environnement, sans variable de plus. */
export const competitionsUrl = (): string => (environment.environment === 'prod' ? 'https://competitions.idem.africa' : 'http://localhost:4400');
