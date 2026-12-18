CREATE TABLE "liga_banners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"liga_id" uuid NOT NULL,
	"imagen_url" text NOT NULL,
	"enlace" text,
	"orden" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "liga_banners" ADD CONSTRAINT "liga_banners_liga_id_ligas_id_fk" FOREIGN KEY ("liga_id") REFERENCES "public"."ligas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "liga_banners_liga_idx" ON "liga_banners" USING btree ("liga_id");--> statement-breakpoint
ALTER TABLE "liga_banners" ENABLE ROW LEVEL SECURITY;