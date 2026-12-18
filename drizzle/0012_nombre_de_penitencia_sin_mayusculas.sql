DROP INDEX "penalties_family_id_index";--> statement-breakpoint
CREATE UNIQUE INDEX "penalties_family_name_lower_key" ON "penalties" USING btree ("family_id",lower("name"));