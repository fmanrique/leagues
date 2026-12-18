CREATE TABLE "eliminatoria_llaves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"torneo_id" uuid NOT NULL,
	"ronda" varchar(32) NOT NULL,
	"orden" smallint NOT NULL,
	"jornada" smallint NOT NULL,
	"partido_id" uuid,
	"equipo_local_id" uuid,
	"equipo_visitante_id" uuid,
	"origen_local" varchar(8),
	"origen_visitante" varchar(8),
	"fecha" date NOT NULL,
	"hora" varchar(5) NOT NULL,
	"cancha_id" uuid,
	"arbitro_id" uuid
);
--> statement-breakpoint
ALTER TABLE "partidos" ADD COLUMN "penales_local" smallint;--> statement-breakpoint
ALTER TABLE "partidos" ADD COLUMN "penales_visitante" smallint;--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ADD CONSTRAINT "eliminatoria_llaves_torneo_id_torneos_id_fk" FOREIGN KEY ("torneo_id") REFERENCES "public"."torneos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ADD CONSTRAINT "eliminatoria_llaves_partido_id_partidos_id_fk" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ADD CONSTRAINT "eliminatoria_llaves_equipo_local_id_equipos_id_fk" FOREIGN KEY ("equipo_local_id") REFERENCES "public"."equipos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ADD CONSTRAINT "eliminatoria_llaves_equipo_visitante_id_equipos_id_fk" FOREIGN KEY ("equipo_visitante_id") REFERENCES "public"."equipos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ADD CONSTRAINT "eliminatoria_llaves_cancha_id_canchas_id_fk" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ADD CONSTRAINT "eliminatoria_llaves_arbitro_id_arbitros_id_fk" FOREIGN KEY ("arbitro_id") REFERENCES "public"."arbitros"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eliminatoria_llaves_lugar_idx" ON "eliminatoria_llaves" USING btree ("torneo_id","ronda","orden");--> statement-breakpoint
CREATE INDEX "eliminatoria_llaves_partido_idx" ON "eliminatoria_llaves" USING btree ("partido_id");--> statement-breakpoint
ALTER TABLE "eliminatoria_llaves" ENABLE ROW LEVEL SECURITY;
