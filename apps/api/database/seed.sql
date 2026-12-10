INSERT INTO events (id, slug, title, description)
VALUES (
  '10000000-0000-4000-8000-000000000001',
  'evento-demostracion',
  'Taller de café de especialidad',
  'Una sesión práctica para descubrir nuevos métodos de preparación.'
)
ON CONFLICT (slug) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description;

INSERT INTO sessions (id, event_id, starts_at, capacity)
SELECT
  '20000000-0000-4000-8000-000000000001',
  events.id,
  statement_timestamp() + INTERVAL '7 days',
  5
FROM events
WHERE events.slug = 'evento-demostracion'
ON CONFLICT (id) DO UPDATE
SET capacity = EXCLUDED.capacity,
    starts_at = EXCLUDED.starts_at;
