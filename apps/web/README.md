# Web de reservas

Interfaz en Next.js y React para consultar disponibilidad y reservar, confirmar o cancelar cupos. Para iniciar PostgreSQL y la API, sigue primero la guía de la raíz: [README.md](../../README.md).

## Levantar localmente

Con PostgreSQL y la API activos, abre otra terminal desde la raíz:

```powershell
Set-Location apps/web
pnpm install
pnpm dev
```

Abre <http://localhost:3000>. La web consume `http://localhost:3001` por defecto. Si la API usa otra dirección, configura `NEXT_PUBLIC_API_URL` en el entorno de la web antes de iniciarla o compilarla. El origen de la web debe coincidir con `WEB_ORIGIN` en el `.env` de la raíz.

## Verificar el flujo

La página carga la sesión de demostración, solicita el correo para apartar un cupo durante 10 minutos y muestra acciones para confirmar o cancelar la reserva. Un apartado confirmado puede cancelarse antes del inicio de la sesión.

## Compilar

```powershell
pnpm build
pnpm start
```
