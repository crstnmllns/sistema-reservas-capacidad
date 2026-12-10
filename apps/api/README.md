# API de reservas

API REST construida con NestJS, TypeScript y PostgreSQL. La raíz del repositorio contiene los pasos completos de configuración inicial de la base y el seed en [README.md](../../README.md#primer-inicio).

## Levantar localmente

Desde la raíz, inicia PostgreSQL y aplica las migraciones siguiendo la guía anterior. Después, abre una terminal para la API:

```powershell
Set-Location apps/api
pnpm install
pnpm start:dev
```

La API escucha en `http://localhost:3001`. Lee `DATABASE_URL`, `PORT` y `WEB_ORIGIN` desde el `.env` ubicado en la raíz.

## Endpoints

La sesión de demostración es `20000000-0000-4000-8000-000000000001`.

- `GET /sessions/:sessionId/availability`: devuelve cupos disponibles y ocupados.
- `POST /sessions/:sessionId/reservations`: crea un apartado temporal. Requiere encabezado `Idempotency-Key: <UUID v4>` y cuerpo `{"customerEmail":"persona@example.com","reservationToken":"<UUID v4>"}`.
- `POST /reservations/:reservationId/confirm`: confirma el apartado; requiere `Reservation-Token: <UUID v4>`.
- `DELETE /reservations/:reservationId`: cancela una reserva antes del inicio; requiere el mismo `Reservation-Token`.

El apartado vence en 10 minutos. Conserva la misma clave de idempotencia y el mismo token al reintentar una solicitud. La API guarda únicamente el hash del token de acceso.

## Comandos útiles

Desde `apps/api`:

```powershell
pnpm build
pnpm lint
pnpm test
pnpm test:e2e
```

Para levantar la experiencia completa, inicia también la web según [apps/web/README.md](../web/README.md).
