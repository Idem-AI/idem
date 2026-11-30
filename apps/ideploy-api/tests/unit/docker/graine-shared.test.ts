/** Le serveur web commun des sites gratuits : configuration et routes (comportement vérifié sur un vrai nginx). */
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { sharedCompose, sharedNginxConf, SITE_HEADER } from '../../../api/docker/graine-shared';
import { routesFileContent } from '../../../api/services/routes-file.service';

describe('serveur commun', () => {
  it('sert le dossier du site désigné par l’en-tête, et seulement un identifiant', () => {
    const conf = sharedNginxConf();
    expect(conf).toContain('root /sites/$site/current/html;');
    expect(conf).toContain('if ($site !~ "^[0-9a-f]{8}-');
    expect(conf).toContain('if (-f /sites/$site/asleep) { return 503; }');
    expect(conf).toContain('X-Robots-Tag "noindex"');
    expect(conf).toContain("sub_filter '</body>'");
  });

  it('ne publie aucun port et rejoint le réseau des applications', () => {
    const c = YAML.parse(sharedCompose('net-1'));
    expect(c.services.web.ports).toBeUndefined();
    expect(c.services.web.networks).toEqual(['net-1']);
    expect(YAML.parse(sharedCompose()).services.web.networks).toBeUndefined();
  });

  it('Traefik pose l’en-tête du site (il écrase celui du visiteur)', () => {
    const uuid = '11111111-1111-4111-8111-111111111111';
    const http = YAML.parse(
      routesFileContent({
        uuid,
        target: 'idem-graine-web:80',
        domains: ['https://monsite.ideploy.site'],
        routable: new Set(['monsite.ideploy.site']),
        context: { forceHttps: true, gzip: true, stripPrefix: false, redirect: 'both', hsts: false, redirectToPrimary: false, basicAuth: null, customLabels: '' } as never,
        siteHeader: { name: SITE_HEADER, value: uuid },
      }),
    ).http;
    expect(http.middlewares[`site-${uuid}`]).toEqual({ headers: { customRequestHeaders: { [SITE_HEADER]: uuid } } });
    expect(http.routers[`r0-${uuid}-https`].middlewares).toContain(`site-${uuid}`);
    expect(http.services[`app-${uuid}`].loadBalancer.servers[0].url).toBe('http://idem-graine-web:80');
  });
});
