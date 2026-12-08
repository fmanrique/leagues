CREATE TABLE "torneo_jugadores" (
	"torneo_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"jugador_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "torneo_jugadores_torneo_id_equipo_id_jugador_id_pk" PRIMARY KEY("torneo_id","equipo_id","jugador_id")
);
--> statement-breakpoint
ALTER TABLE "torneo_jugadores" ADD CONSTRAINT "torneo_jugadores_torneo_id_torneos_id_fk" FOREIGN KEY ("torneo_id") REFERENCES "public"."torneos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "torneo_jugadores" ADD CONSTRAINT "torneo_jugadores_equipo_id_equipos_id_fk" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "torneo_jugadores" ADD CONSTRAINT "torneo_jugadores_jugador_id_jugadores_id_fk" FOREIGN KEY ("jugador_id") REFERENCES "public"."jugadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "torneo_jugadores_jugador_idx" ON "torneo_jugadores" USING btree ("jugador_id");--> statement-breakpoint
ALTER TABLE "torneo_jugadores" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Torneos ya finalizados: su plantilla se arma con quienes anotaron o
-- recibieron tarjeta con cada equipo (no hay otro registro de esa época)
INSERT INTO "torneo_jugadores" ("torneo_id", "equipo_id", "jugador_id")
SELECT DISTINCT p."torneo_id", e."equipo_id", e."jugador_id"
FROM (
  SELECT "partido_id", "equipo_id", "jugador_id" FROM "goles"
  UNION
  SELECT "partido_id", "equipo_id", "jugador_id" FROM "tarjetas"
) e
JOIN "partidos" p ON p."id" = e."partido_id"
JOIN "torneos" t ON t."id" = p."torneo_id"
WHERE t."estado" IN ('finalizado', 'cancelado')
ON CONFLICT DO NOTHING;
