/** Ce que iDeploy envoie à la relecture d'un site gratuit : la structure des pages, pas un jugement. */
import { describe, expect, it } from 'vitest';
import { readPage, splitPages } from '../../../api/services/site-review.client';

describe('readPage', () => {
  it('garde le titre, le texte visible et les champs des formulaires, sans scripts ni champs cachés', () => {
    const page = readPage(
      '/index.html',
      `<html><head><title>Ma boutique &amp; co</title><style>.a{}</style></head><body>
       <h1>Bienvenue</h1><script>var x = 1</script>
       <form action="/envoyer"><label for="t">Votre téléphone</label><input id="t" name="tel" type="tel">
       <input type="password" name="code" placeholder="Code secret"><input type="hidden" name="x"><button>OK</button></form>
       </body></html>`
    );
    expect(page.title).toBe('Ma boutique & co');
    expect(page.text).toContain('Bienvenue');
    expect(page.text).not.toContain('var x');
    expect(page.forms).toEqual([
      {
        action: '/envoyer',
        fields: [
          { type: 'tel', name: 'tel', label: 'Votre téléphone' },
          { type: 'password', name: 'code', label: 'Code secret' },
        ],
      },
    ]);
  });
});

describe('splitPages', () => {
  it('découpe la sortie distante et met la page d’accueil en premier', () => {
    const pages = splitPages('@@FILE ./b.html\n<title>B</title>\n@@FILE ./index.html\n<title>Accueil</title>\n');
    expect(pages.map((p) => p.path)).toEqual(['/index.html', '/b.html']);
    expect(pages[0].title).toBe('Accueil');
  });
});
