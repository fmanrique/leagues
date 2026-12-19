CREATE TABLE "draft_sugerencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"busqueda_id" uuid NOT NULL,
	"transferible_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "draft_sugerencias" ADD CONSTRAINT "draft_sugerencias_busqueda_id_draft_busquedas_id_fk" FOREIGN KEY ("busqueda_id") REFERENCES "public"."draft_busquedas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_sugerencias" ADD CONSTRAINT "draft_sugerencias_transferible_id_transferibles_id_fk" FOREIGN KEY ("transferible_id") REFERENCES "public"."transferibles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "draft_sugerencias_idx" ON "draft_sugerencias" USING btree ("busqueda_id","transferible_id");