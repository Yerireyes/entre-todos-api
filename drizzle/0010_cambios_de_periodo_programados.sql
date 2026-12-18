ALTER TABLE "families" ADD COLUMN "periods_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "families" ADD COLUMN "pending_change" jsonb;