# @idem/graphic-engine

Generates IDEM's graphic deliverables (business plan pages, brand-book pages, slides, business-card faces, social
visuals, charts) from structured content and the brand, as HTML rendered and checked in Chromium.

Consumers compile its sources through a `paths` alias. The public surface is `src/index.ts`; the host connects its
agents, renderer and logs once (see `src/host.ts`).

```bash
npm run typecheck
```
