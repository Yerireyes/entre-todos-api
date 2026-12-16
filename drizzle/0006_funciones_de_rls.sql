-- Funciones que usan las políticas de Row-Level Security (ADR 0006). Las políticas están en
-- schema.ts (migración siguiente); Drizzle no gestiona funciones, por eso van aquí.
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO entre_todos_app;
--> statement-breakpoint
-- Usuario de la petición en curso: lo fija la API con set_config('app.user_id', ..., true) al
-- abrir la transacción de cada petición autenticada. Sin contexto, NULL (no se ve nada).
CREATE OR REPLACE FUNCTION app.current_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
-- Familias en las que el usuario de la petición es miembro activo. SECURITY DEFINER: corre como
-- dueño de las tablas y no pasa por la política de `members`, que a su vez usa esta función.
CREATE OR REPLACE FUNCTION app.my_family_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT family_id FROM public.members
    WHERE user_id = app.current_user_id() AND active
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_user_id() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.my_family_ids() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_user_id() TO entre_todos_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.my_family_ids() TO entre_todos_app;
