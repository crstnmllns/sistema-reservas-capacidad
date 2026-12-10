# Turno Web

Interfaz Next.js para reservar cupos en la sesión de demostración. Usa la API de NestJS en `http://localhost:3001` por defecto; puedes cambiar esa dirección con `NEXT_PUBLIC_API_URL`.

## Desarrollo local

1. Inicia PostgreSQL y aplica la migración y los datos demo siguiendo [las instrucciones de la API](../api/README.md#reservas-locales).
2. Inicia la API desde `apps/api` con `pnpm start:dev`.
3. En otra terminal, desde `apps/web`, ejecuta:

   ```powershell
   pnpm dev
   ```

4. Abre `http://localhost:3000`.

La página muestra disponibilidad, permite apartar un cupo por 10 minutos, confirmarlo y cancelarlo antes del inicio de la sesión. Si la respuesta de red se pierde, conserva la misma clave de idempotencia al reintentar la misma reserva.
