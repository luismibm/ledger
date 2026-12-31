# Changelog

Fases de `ledger` hasta la app web. El dominio y PostgreSQL son la fuente de verdad. La PWA de Next.js es un cliente.

Las fases cerradas llevan timestamp. Las futuras quedan abiertas, sin fecha de cierre.

## Final del proyecto

App web multi-tenant de partida doble.

- Varias personas y varios libros. Un usuario entra a los libros donde tiene membresía.
- Un `tenant` es un libro. `users` no guarda credenciales. `tenant_memberships` usa los roles `owner`, `member` y `viewer`.
- Un solo repo y un solo proyecto Vercel. API en Go y PWA Next.js responsive, con Services: `/api` al backend Go y el resto a Next.js. En el iPhone se instala como PWA.
- Base de datos: un proyecto Supabase Free. La API Go usa `DATABASE_URL` por el pooler en modo transacción (puerto 6543, sin prepared statements, pool pequeño).
- Identidad: el login (Supabase Auth) se enlaza con `users.email`.
- Hosting: Vercel Hobby y Supabase Free. El Postgres es tuyo, así que el dump sigue siendo posible. En Free hay 500 MB, pausa por inactividad a la semana y no hay backups automáticos.

## Fase 0 — Libro y dominio

Estado: hecha.

- 2026-12-28 02:13 +0100 — Esquema PostgreSQL de partida doble, invariantes SQL, dominio Go (dinero, cuentas, asientos) y conexión `pgx`. Un libro por base de datos.

## Fase 1 — Multi-tenant

Estado: hecha.

- 2026-12-28 18:41 +0100 — `tenants`, `users` y `tenant_memberships`. Cada fila del libro lleva `tenant_id`, con FKs compuestas. El dominio cubre tenant, usuario, roles y rechazo de asientos cruzados. Tests de dominio en verde.

## Fase 2 — Persistencia

Estado: hecha.

- 2026-12-28 18:50 +0100 — Store Postgres con migraciones embebidas, CLI `ledger migrate|seed`, libros demo Casa y Partner, y tests de invariantes contra la base (cuadre, tenant cruzado, asiento de una línea, inmutabilidad conciliada, seed re-ejecutable).

## Fase 3 — API HTTP

Estado: hecha.

- 2026-12-28 18:56 +0100 — API JSON en `/api`: salud, libros, cuentas, asientos, saldos, flujo y rollup. Autorización por membresía. Tests HTTP contra Postgres en verde.

## Fase 4 — Identidad

Estado: hecha.

- 2026-12-28 18:59 +0100 — La API exige `Authorization: Bearer` con el access token de Supabase Auth. Verifica el JWT, enlaza `users.auth_id` y `users.email`, y rechaza sesiones anónimas. El login lo hace el cliente contra Supabase.

## Fase 5 — App Next.js

Estado: hecha.

- 2026-12-28 19:09 +0100 — PWA responsive en `web/`: login con Supabase Auth, libros, plan de cuentas, asientos, conciliación, flujo, saldos y miembros. La API incorpora alta, listado y baja de miembros.

## Clave Indexa del libro

Estado: hecha en código; falta aplicar `ledger upgrade` y `LEDGER_MASTER_KEY` en el servidor.

- La clave API de Indexa se guarda en el libro, cifrada en reposo. Solo el owner la crea, rota o borra. Tras guardarla la API lista prefijo y fechas.

## Fase 6 — Publicación

Estado: pendiente.

Vercel Hobby y Supabase Free: `PORT`, pooler, variables de entorno y health check en producción.

## Fase 7 — Operación del libro

Estado: pendiente.

Export y dump, pausa de Supabase Free, y consultas de reporting (lenses, rollups mensuales).
