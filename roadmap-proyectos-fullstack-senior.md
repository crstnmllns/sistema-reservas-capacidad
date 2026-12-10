# Roadmap de proyectos: Full Stack Senior con TypeScript

## 1. Análisis de habilidades

Para acercarte a Senior, el salto no es sumar frameworks: es demostrar que puedes tomar decisiones con requisitos incompletos y operar el resultado. Prioriza estas competencias:

- **Backend:** límites de dominio, contratos compatibles, transacciones, idempotencia, autorización y degradación ante fallos.
- **Frontend:** diseño de flujos complejos, accesibilidad, estados de carga/error, límites entre Server y Client Components y medición de rendimiento. En App Router, los Server Components ayudan a obtener datos cerca del servidor; los Client Components deben reservarse para interactividad y APIs del navegador ([documentación oficial](https://nextjs.org/docs/app/getting-started/server-and-client-components)).
- **Datos y arquitectura:** modelado relacional, índices guiados por consultas, concurrencia, migraciones, aislamiento multi-tenant y caché con invalidación explícita.
- **Cloud/DevOps:** IaC, mínimos privilegios, despliegues repetibles, secretos, backups y recuperación. Evalúa las decisiones con seguridad, fiabilidad, eficiencia, costes y excelencia operativa, no solo con disponibilidad ([AWS Well-Architected](https://docs.aws.amazon.com/wellarchitected/latest/framework/)).
- **Calidad y liderazgo técnico:** pirámide de pruebas, observabilidad útil, ADRs con alternativas/consecuencias, estimación de riesgos y documentación de operación.

## 2. Comparación y progresión

| Orden | Proyecto | Nivel | Foco principal | Portafolio |
|---|---|---|---|---|
| 1 | Reservas con capacidad limitada | Intermedio | Concurrencia e integridad | Sí |
| 2 | SaaS multi-tenant TaskFlow | Avanzado | Aislamiento, autorización y producto | Sí, prioritario |
| 3 | E-commerce y fulfillment | Avanzado | Consistencia entre dominios | Sí |
| 4 | Ledger y orquestación de pagos | Experto | Corrección financiera | Sí, prioritario |
| 5 | Centro de operaciones en tiempo real | Avanzado | WebSockets y UX en vivo | Sí |
| 6 | Plataforma de notificaciones | Avanzado | Colas, reintentos y entregas | Sí |
| 7 | Analítica de producto near-real-time | Experto | Ingesta, agregación y costes | Sí |
| 8 | Plataforma interna de despliegues | Experto | Cloud, seguridad y autoservicio | Sí, prioritario |

## 3. Proyectos

### 1. Reservas con capacidad limitada

**Problema y objetivo:** vender cupos para eventos, turnos o recursos sin sobre-reservar bajo solicitudes concurrentes. **Stack:** Next.js/React, NestJS, TypeScript, PostgreSQL/Prisma; Redis solo para rate limit o caché, no como autoridad de inventario. **Arquitectura:** monolito modular con módulos de catálogo, disponibilidad, reserva y pago simulado.

**Funciones:** búsqueda, disponibilidad, retención temporal, confirmación y cancelación. Extensiones: lista de espera, expiración de holds y panel de capacidad. **Retos/patrones:** bloqueo o actualización condicional en transacción, restricciones únicas, idempotency keys, state machine, outbox; demostrar que la capacidad nunca cae bajo cero. **Desarrolla:** SQL, concurrencia, pruebas de integración y UX de estados transitorios. **Antes:** REST, SQL, transacciones y React. **Validación:** prueba concurrente con miles de intentos, sin sobreventa ni dobles cargos; medir latencias y recuperación de holds vencidos.

### 2. SaaS multi-tenant TaskFlow

**Problema y objetivo:** equipos administran proyectos, miembros y planes con aislamiento entre empresas. **Stack:** NestJS, Next.js App Router, PostgreSQL, Prisma, Redis, Docker Compose; AWS y Terraform después de validar el modelo. **Arquitectura:** monolito modular (Identity, Tenancy, Authorization, Billing, Projects, Quotas, Audit); PostgreSQL compartido con `tenant_id` y Row-Level Security (RLS). PostgreSQL permite aplicar políticas por fila; el rol de aplicación, el dueño de tablas y las migraciones deben diseñarse para que no se eludan accidentalmente ([RLS oficial](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)).

**Funciones:** alta de organización, invitaciones, roles, proyectos/tareas, cuotas y auditoría. Extensiones: SSO, feature flags, facturación y exportación. **Retos/patrones:** establecer tenant context por transacción, RBAC, RLS, límites por plan, cache keys tenant-scoped, trazas y migraciones seguras. **Desarrolla:** arquitectura de dominio, seguridad y frontend multi-organización. **Antes:** auth, SQL, NestJS y Next.js. **Validación:** pruebas que intenten leer/modificar datos de otro tenant por API y SQL; ninguna debe pasar; ADR compara schema compartido, schema por tenant y base por tenant; mostrar restauración y onboarding repetible.

### 3. E-commerce y fulfillment

**Problema y objetivo:** manejar pedidos, stock, despacho, devoluciones y cambios de estado sin una transacción distribuida ficticia. **Stack:** NestJS, Next.js, PostgreSQL, Prisma, Redis; S3 para imágenes y proveedor de pago sandbox. **Arquitectura:** monolito modular inicialmente (Catálogo, Inventario, Checkout, Pedidos, Fulfillment); separar worker asíncrono cuando las métricas lo justifiquen.

**Funciones:** catálogo, carrito, precio, checkout, reserva de inventario y seguimiento. Extensiones: promociones, múltiples bodegas, devoluciones y webhook de pago. **Retos/patrones:** snapshot de precio, idempotencia, outbox/inbox, saga con compensaciones, control optimista y reconciliación. **Desarrolla:** modelado de estados y fallos parciales. **Antes:** proyecto 1 y pruebas API. **Validación:** reintentar webhook no duplica pedido/cargo; fallar despacho tras cobro genera compensación o caso operativo visible; pruebas de contrato y E2E cubren ciclo feliz y fallos.

### 4. Ledger y orquestación de pagos

**Problema y objetivo:** registrar movimientos financieros auditables y coordinar autorización, captura, reembolso y conciliación. **Stack:** TypeScript/NestJS, PostgreSQL (SQL explícito para invariantes), Prisma para CRUD no crítico, proveedor sandbox, cola BullMQ para procesos diferibles. **Arquitectura:** módulos de Payments, Ledger, Reconciliation y Webhooks; ledger append-only, asientos balanceados y libro separado del estado externo del proveedor.

**Funciones:** crear pago, registrar doble partida, reembolsar, importar extractos y mostrar discrepancias. Extensiones: múltiples monedas, disputas y cierre contable. **Retos/patrones:** no usar floats, moneda como unidad menor/decimal controlado, claves de idempotencia, estados monotónicos, webhook firmado, transacciones serializables donde se requieran, auditoría inmutable. **Desarrolla:** integridad, seguridad y recuperación. **Antes:** transacciones, índices, HMAC y proyecto 3. **Validación:** invariantes automatizados: débitos=créditos, repetición segura, conciliación detecta diferencias; nunca almacenar datos de tarjeta. No afirmes “exactly once”: documenta entrega al menos una vez y deduplicación.

### 5. Centro de operaciones en tiempo real

**Problema y objetivo:** equipos de soporte/operaciones comparten incidentes, asignaciones y presencia sin refrescar la pantalla. **Stack:** Next.js/React, NestJS, PostgreSQL, WebSocket/SSE, Redis Pub/Sub solo si se necesita escalar instancias, OpenTelemetry. **Arquitectura:** API modular más canal de eventos; PostgreSQL conserva estado duradero y eventos versionados.

**Funciones:** tablero, asignación, comentarios, actividad y notificaciones de cambios. Extensiones: presencia, edición colaborativa acotada, filtros guardados y SLA. **Retos/patrones:** autorización por evento, reconexión, cursores/versiones, orden parcial, backpressure, paginación y prevención de fugas de datos. **Desarrolla:** sistemas reactivos y manejo de estado en UI. **Antes:** auth, React y HTTP. **Validación:** pruebas con clientes que se desconectan/reconectan; reconstrucción desde cursor sin perder cambios; el tablero funciona con latencia alta y tiene alternativa accesible sin WebSocket.

### 6. Plataforma de notificaciones

**Problema y objetivo:** enviar email, notificaciones in-app y webhooks con preferencias, reintentos y trazabilidad. **Stack:** NestJS, PostgreSQL, Redis + BullMQ, proveedor email sandbox, Next.js para consola. Los workers deben ser idempotentes: BullMQ advierte que los jobs pueden repetirse y recomienda procesadores idempotentes; los reintentos requieren backoff y límites ([guía BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs)).

**Funciones:** plantillas, preferencias, deduplicación, estado de entrega y reenvío manual. Extensiones: ventanas horarias, prioridad, dead-letter/revisión y límites por tenant. **Retos/patrones:** transactional outbox, retries exponenciales con jitter, rate limits, DLQ, versionado de plantillas y PII. **Desarrolla:** asincronía y operación de workers. **Antes:** proyecto 2 o fundamentos de colas. **Validación:** inyectar caídas y duplicados; demostrar no perder evento de negocio ni enviar duplicados fuera de la política definida; dashboard muestra backlog, edad y tasa de fallo.

### 7. Analítica de producto near-real-time

**Problema y objetivo:** transformar eventos de uso en métricas por tenant sin bloquear operaciones transaccionales. **Stack:** SDK TypeScript, API de ingesta NestJS, SQS o Kafka (elige uno según volumen/objetivo), almacenamiento bruto S3 y PostgreSQL/ClickHouse para consulta; Next.js para panel. **Arquitectura:** ingesta desacoplada, esquema versionado, workers idempotentes y agregaciones incrementales.

**Funciones:** eventos, embudos y métricas temporales. Extensiones: replay, detección de anomalías y exportación. **Retos/patrones:** eventos tardíos/duplicados, particionamiento, backpressure, cardinalidad, retención, privacidad y costo por consulta. **Desarrolla:** diseño de datos y trade-offs consistencia/latencia/costo. **Antes:** SQL, colas y métricas operativas. **Validación:** carga reproducible, reconciliar conteos con fuente, cumplir latencia objetivo declarada y explicar costo/retención; probar re-procesamiento desde datos brutos.

### 8. Plataforma interna de despliegues

**Problema y objetivo:** dar a equipos un flujo self-service para desplegar servicios con permisos y rollback controlados. **Stack:** TypeScript/NestJS para control plane, Next.js para portal, AWS ECS/Fargate antes que Kubernetes para reducir carga operativa; Terraform, GitHub Actions, OIDC y CloudWatch/OpenTelemetry. **Arquitectura:** API de control, workers, catálogo de servicios, plantillas y adaptadores de infraestructura; separar plano de control del plano de ejecución.

**Funciones:** crear servicio, configurar entornos, desplegar artefacto y ver estado. Extensiones: approvals, canary, rollback, políticas y presupuestos. **Retos/patrones:** IAM least privilege, secretos, aislamiento de cuentas/entornos, estado Terraform, idempotencia, auditoría, supply chain y límites de costo. **Desarrolla:** cloud, automatización y diseño de plataforma. **Antes:** Docker, CI/CD, AWS e IaC básico. **Validación:** una app de ejemplo se despliega desde commit limpio, con permisos mínimos, health check, rollback probado, logs y guía de recuperación. Justifica cuándo ECS basta y qué requisito futuro justificaría Kubernetes.

## 4. Roadmap de aprendizaje

1. **Reservas:** fija fundamentos de SQL, transacciones, contratos REST y testing.
2. **TaskFlow:** consolida auth, autorización, RLS y frontend completo; es el mejor proyecto inicial de portfolio por amplitud y claridad de demo.
3. **E-commerce:** practica consistencia entre módulos y procesos con compensación.
4. **Notificaciones:** vuelve observable y tolerante a fallos un flujo asíncrono; puedes extraerlo como módulo del e-commerce.
5. **Centro de operaciones:** añade tiempo real y UX de conexión inestable.
6. **Ledger/pagos:** profundiza en invariantes y auditoría antes de tocar datos financieros reales.
7. **Analítica:** separa cargas operacionales y analíticas con límites explícitos de volumen/costo.
8. **Plataforma interna:** termina con Cloud/IaC, seguridad operativa y autoservicio.

No construyas los ocho a la vez. Termina un MVP operable por proyecto, registra decisiones en ADRs y luego agrega una extensión avanzada. Para portfolio prioriza **TaskFlow**, **ledger/pagos** y **plataforma de despliegues**: prueban amplitud full stack, criterio de integridad y capacidad de operar infraestructura. Si necesitas una primera demo más acotada, sustituye ledger por reservas.

## 5. Criterios profesionales comunes

Cada proyecto debe incluir README de arranque, diagrama C4, ADRs (incluyendo alternativas descartadas), `.env.example` sin secretos, migraciones, datos de demo, CI, pruebas unitarias/integración/E2E, métricas y logs correlacionados, threat model breve y runbook. Define SLO y presupuesto de costo antes de optimizar. En las demos, muestra también un fallo inducido y cómo se detecta y recupera; no presentes “microservicios”, Kubernetes o Redis como objetivos por sí mismos.

## Fuentes técnicas

- [Next.js: Server y Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)
- [PostgreSQL: Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [BullMQ: trabajos idempotentes](https://docs.bullmq.io/patterns/idempotent-jobs)
- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/)
