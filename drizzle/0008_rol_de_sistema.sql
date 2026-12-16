-- Rol de sistema (ADR 0006). La API lo adopta con `asSystem` solo donde el usuario aún no
-- pertenece a la familia: crearla o ver y aceptar una invitación por su token. No tiene LOGIN ni
-- BYPASSRLS: ve todas las filas por su propia política `sistema` (migración 0009), así que no
-- depende de que el usuario dueño de las tablas pueda saltarse RLS (en Neon puede).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'entre_todos_system') THEN
    CREATE ROLE entre_todos_system NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO entre_todos_system;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO entre_todos_system;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO entre_todos_system;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO entre_todos_system;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO entre_todos_system;
--> statement-breakpoint
-- La API puede cambiar a este rol con SET ROLE, pero sin heredar sus permisos ni sus políticas:
-- fuera de `asSystem` sigue viendo solo sus familias.
GRANT entre_todos_system TO entre_todos_app WITH INHERIT FALSE, SET TRUE;
