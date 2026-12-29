CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gin;--> statement-breakpoint
CREATE INDEX "records_search" ON "records" USING gin ("workspace_id","contract",("data"::text) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "records_key_search" ON "records" USING gin ("workspace_id","contract","key" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "records_contains" ON "records" USING gin ("workspace_id","contract","data" jsonb_path_ops);