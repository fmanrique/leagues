CREATE TABLE "draft_busquedas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"liga_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"posicion" varchar(32) NOT NULL,
	"nota" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "draft_busquedas" ADD CONSTRAINT "draft_busquedas_liga_id_ligas_id_fk" FOREIGN KEY ("liga_id") REFERENCES "public"."ligas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_busquedas" ADD CONSTRAINT "draft_busquedas_equipo_id_equipos_id_fk" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "draft_busquedas_liga_idx" ON "draft_busquedas" USING btree ("liga_id");--> statement-breakpoint
CREATE UNIQUE INDEX "draft_busquedas_equipo_posicion_idx" ON "draft_busquedas" USING btree ("equipo_id","posicion");