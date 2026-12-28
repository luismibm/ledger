# Changelog

Fases de `ledger` hasta la app web. El dominio y PostgreSQL son la fuente de verdad. React es un cliente.

Las fases cerradas llevan timestamp. Las futuras quedan abiertas, sin fecha de cierre.

## Final del proyecto

App web multi-tenant de partida doble.

- Varias personas y varios libros. Un usuario entra a los libros donde tiene membresía.
- Un `tenant` es un libro. `users` no guarda credenciales. `tenant_memberships` usa los roles `owner`, `member` y `viewer`.
- API en Go. Frontend React en el mismo proyecto Vercel, con Services: `/api` al backend Go y el resto a React.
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

## Fase 5 — App React

Estado: pendiente.

Elegir libro, plan de cuentas, asentar, conciliar, ver flujo y saldos, gestionar miembros.

## Fase 6 — Publicación

Estado: pendiente.

Vercel Hobby y Supabase Free: `PORT`, pooler, variables de entorno y health check en producción.

## Fase 7 — Operación del libro

Estado: pendiente.

Export y dump, pausa de Supabase Free, y consultas de reporting (lenses, rollups mensuales).
