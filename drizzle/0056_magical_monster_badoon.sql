ALTER TABLE "workers" ALTER COLUMN "key_sealed" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "worker_runs" ADD COLUMN "paid" text DEFAULT 'expense' NOT NULL;--> statement-breakpoint
ALTER TABLE "worker_runs" ADD COLUMN "credits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "workers" ADD COLUMN "source" text DEFAULT 'own' NOT NULL;--> statement-breakpoint
ALTER TABLE "workers" ADD COLUMN "tier" text;--> statement-breakpoint
ALTER TABLE "workers" ADD COLUMN "max_credits" integer;