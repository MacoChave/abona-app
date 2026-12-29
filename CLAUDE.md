@AGENTS.md

# Abona

Reglas para todos los agentes. El rol de la conversación principal está en `.claude/rules/orquestador.md` y el de cada agente en `.claude/agents/`. La estructura del proyecto y los comandos están en `README.md`.

## Código

- Escribe en español la interfaz, los comentarios, la documentación y los commits. Los identificadores van en inglés.
- Tipa de forma explícita parámetros, variables y retornos, sin `any`. ESLint lo exige.
- El dinero se guarda en centavos enteros (`lib/money.ts`) y las fechas de calendario van en hora de Guatemala (`lib/dates.ts`). No uses decimales ni `Date` directo para esos valores.
- Cada módulo de `features/` separa `schemas.ts` (Zod, compartido entre cliente y servidor), `rules.ts` (sin base ni red), `service.ts` (escritura), `queries.ts` (lectura), `actions.ts` y `components/`.
- No uses `revalidatePath("/", "layout")`: descarta el service worker compilado. `runAction` ya refresca la página.
- Nunca pongas en el código, en los registros ni en un reporte claves, tokens de enlaces o datos de `.env`.

## Pruebas

- Todo: `docker compose run --rm --build test` (lint, tipos y Vitest). Navegador: `docker compose run --rm --build e2e`.
- Sin Docker: `npm run lint`, `npm run typecheck` y `npm run test:unit`. Di en el reporte que faltaron las de integración y las de navegador.
- Si algo falla, repite solo lo que falló mientras lo corriges.
