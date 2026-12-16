ALTER TABLE "families" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "penalties" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "penalty_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "penalty_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "period_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "point_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "task_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "task_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "families" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("families"."id" in (select app.my_family_ids())) WITH CHECK ("families"."id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "member_invites" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING (exists (select 1 from "members" where "members"."id" = "member_invites"."member_id" and "members"."family_id" in (select app.my_family_ids()))) WITH CHECK (exists (select 1 from "members" where "members"."id" = "member_invites"."member_id" and "members"."family_id" in (select app.my_family_ids())));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "members" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("members"."family_id" in (select app.my_family_ids())) WITH CHECK ("members"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "penalties" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("penalties"."family_id" in (select app.my_family_ids())) WITH CHECK ("penalties"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "penalty_assignments" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("penalty_assignments"."family_id" in (select app.my_family_ids())) WITH CHECK ("penalty_assignments"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "penalty_rules" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("penalty_rules"."family_id" in (select app.my_family_ids())) WITH CHECK ("penalty_rules"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "period_results" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("period_results"."family_id" in (select app.my_family_ids())) WITH CHECK ("period_results"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "point_adjustments" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("point_adjustments"."family_id" in (select app.my_family_ids())) WITH CHECK ("point_adjustments"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "task_categories" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("task_categories"."family_id" in (select app.my_family_ids())) WITH CHECK ("task_categories"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "task_logs" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("task_logs"."family_id" in (select app.my_family_ids())) WITH CHECK ("task_logs"."family_id" in (select app.my_family_ids()));--> statement-breakpoint
CREATE POLICY "solo_mis_familias" ON "tasks" AS PERMISSIVE FOR ALL TO "entre_todos_app" USING ("tasks"."family_id" in (select app.my_family_ids())) WITH CHECK ("tasks"."family_id" in (select app.my_family_ids()));