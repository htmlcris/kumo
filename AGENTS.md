<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## KUMO en Windows

Para pruebas de interfaz usa `npm run test:ui -- carga`, `acceso` o `flows`. Para design-taste-frontend, ejecuta cada revisión mediante `npm run test:visual -- gate`, `consistency`, `layout`, `perf` o `shoot` con sus argumentos. El script usa Chrome Headless Shell y comprueba el cierre por perfil. Edge puede relanzarse con un PID distinto y dejar procesos activos al ejecutar directamente el verificador. Comprueba al terminar que se liberaron los puertos y el perfil de la prueba. Nunca cierres procesos por el nombre del navegador o de Node.
