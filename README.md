# Sistema de reservas de capacidad

Aplicación de reservas con cupos limitados. El frontend usa Next.js; la API usa NestJS y PostgreSQL.

## Requisitos

- Node.js 22 o superior
- pnpm 12.25.1
- Docker Desktop en ejecución

## Primer inicio

Ejecuta desde la raíz del repositorio, en PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d postgres
docker compose cp apps/api/database/migrations/001_initial.sql postgres:/tmp/001_initial.sql
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/001_initial.sql'
docker compose cp apps/api/database/migrations/002_reservation_access_token.sql postgres:/tmp/002_reservation_access_token.sql
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/002_reservation_access_token.sql'
docker compose cp apps/api/database/seed.sql postgres:/tmp/seed.sql
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/seed.sql'
```

Aplica las migraciones `001` y `002` una sola vez y en ese orden. Si la base ya tiene el esquema inicial, no repitas `001`; aplica `002` solo si aún falta. El seed puede volver a ejecutarse para restablecer la sesión de demostración. Si cambias la contraseña en `.env`, actualízala también dentro de `DATABASE_URL`.

## Levantar API y web

Abre dos terminales desde la raíz. En la primera:

```powershell
Set-Location apps/api
pnpm install
pnpm start:dev
```

En la segunda:

```powershell
Set-Location apps/web
pnpm install
pnpm dev
```

La web queda en <http://localhost:3000> y la API en <http://localhost:3001>. La variable `NEXT_PUBLIC_API_URL` permite cambiar la URL de la API; `WEB_ORIGIN` en `.env` debe coincidir con el origen del frontend.

## Probar una reserva

La sesión de demostración es `20000000-0000-4000-8000-000000000001`. Abre la web, ingresa un correo y reserva un cupo. El sistema lo aparta por 10 minutos; luego puedes confirmarlo o cancelarlo. La API también ofrece `GET /sessions/:sessionId/availability`, `POST /sessions/:sessionId/reservations`, `POST /reservations/:reservationId/confirm` y `DELETE /reservations/:reservationId`.

Las variables reales viven en `.env`, que está excluido de Git. Usa `.env.example` como plantilla y nunca publiques credenciales.
