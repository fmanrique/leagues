CREATE TABLE "transferible_solicitudes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transferible_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"mensaje" text DEFAULT '' NOT NULL,
	"estado" varchar(16) DEFAULT 'pendiente' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transferibles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"liga_id" uuid NOT NULL,
	"jugador_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"estado" varchar(16) DEFAULT 'disponible' NOT NULL,
	"nota" text DEFAULT '' NOT NULL,
	"equipo_destino_id" uuid,
	"fichado_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ligas" ADD COLUMN "draft_cierre" date;--> statement-breakpoint
ALTER TABLE "transferible_solicitudes" ADD CONSTRAINT "transferible_solicitudes_transferible_id_transferibles_id_fk" FOREIGN KEY ("transferible_id") REFERENCES "public"."transferibles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferible_solicitudes" ADD CONSTRAINT "transferible_solicitudes_equipo_id_equipos_id_fk" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferibles" ADD CONSTRAINT "transferibles_liga_id_ligas_id_fk" FOREIGN KEY ("liga_id") REFERENCES "public"."ligas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferibles" ADD CONSTRAINT "transferibles_jugador_id_jugadores_id_fk" FOREIGN KEY ("jugador_id") REFERENCES "public"."jugadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferibles" ADD CONSTRAINT "transferibles_equipo_id_equipos_id_fk" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferibles" ADD CONSTRAINT "transferibles_equipo_destino_id_equipos_id_fk" FOREIGN KEY ("equipo_destino_id") REFERENCES "public"."equipos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transferible_solicitudes_equipo_idx" ON "transferible_solicitudes" USING btree ("transferible_id","equipo_id");--> statement-breakpoint
CREATE INDEX "transferibles_liga_idx" ON "transferibles" USING btree ("liga_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transferibles_disponible_idx" ON "transferibles" USING btree ("jugador_id") WHERE "transferibles"."estado" = 'disponible';--> statement-breakpoint
ALTER TABLE "transferibles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transferible_solicitudes" ENABLE ROW LEVEL SECURITY;
