# Editions and extension points

This repository is the **community edition** of IDEM. Everything here builds and runs on its own: the graphic
engine, the video engine, iCode and the APIs work without any external catalogue or private module.

The hosted service at idem.africa runs the same code and plugs its own modules into the extension points below.
Those modules are not part of this repository. Each extension point has a community implementation that is
simple, deterministic and readable, so you can study it, improve it, or replace it with your own.

| Extension point | Interface | Community implementation |
| --- | --- | --- |
| Page layout of the graphic engine (business plan, pitch deck, brand charter, cards, visuals) | `packages/graphic-engine/src/composer-api.ts`, module `src/catalog/` (`openComposer`, `composerAdmin`) | a header (title, lede) then the blocks of the page, stacked in content order, two columns on wide canvases, in the brand's colours and fonts; no model call |
| Art directions | `packages/graphic-engine/src/directions/schema.ts` (format), `src/directions/source.ts` (where the sheets come from) | two built-in directions, `editorial` and `swiss` |
| Film composition (HyperFrames scenes) | `apps/ivision/core/src/video/catalog/` (`composeFilmFromCatalog`, `reassembleFilm`, `nextSceneConfig`, `reviseSceneConfig`) | each scene shows its texts and first media in the brand's style, with a short GSAP entrance; two layouts |
| Website sections (iCode) | `apps/appgen/apps/we-dev-next/src/siteEngine/sectionCatalog/` | no ready-made compositions: every section, the header and the footer are written by the code author and checked by mounting them with the site data |
| Extra API routes and engine ports | `apps/api/api/extensions/`, `apps/ivision/api/src/extensions/` | none |

## Replacing an implementation

Keep the exported names and signatures of the module, and replace its body. The rest of the code only depends on
the interface. `npm run check:open-boundary` makes sure that open code never imports anything outside the open
tree.

## Contributing

Contributions to the community implementations are welcome, like any other contribution. See
[CONTRIBUTING.md](../CONTRIBUTING.md) and the [CLA](../CLA.md).
