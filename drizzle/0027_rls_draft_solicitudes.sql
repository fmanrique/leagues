-- Igual que el resto de las tablas: sin acceso por la API pública de Supabase
ALTER TABLE "draft_busquedas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "draft_sugerencias" ENABLE ROW LEVEL SECURITY;
