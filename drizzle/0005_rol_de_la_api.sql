-- Rol con el que trabaja la API (ADR 0006). Sin LOGIN ni contraseña: la API se conecta con el
-- usuario de siempre y adopta este rol al abrir cada conexión. No es dueño de las tablas ni
-- tiene BYPASSRLS, así que las políticas de Row-Level Security sí se le aplican. El worker, las
-- migraciones y el seed siguen trabajando como dueño de las tablas.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'entre_todos_app') THEN
    CREATE ROLE entre_todos_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
-- El usuario de conexión debe poder adoptar el rol.
GRANT entre_todos_app TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO entre_todos_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO entre_todos_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO entre_todos_app;
--> statement-breakpoint
-- Las tablas que creen migraciones futuras (como dueño) también quedan a su alcance.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO entre_todos_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO entre_todos_app;
