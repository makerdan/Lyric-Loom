ALTER TABLE "terms" ADD COLUMN "fts_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))) STORED;--> statement-breakpoint
CREATE INDEX "terms_fts_gin_idx" ON "terms" USING gin ("fts_vector");--> statement-breakpoint
CREATE INDEX "messages_conversation_id_idx" ON "messages" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "knowledge_docs_user_id_idx" ON "knowledge_docs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "saved_songs_user_id_idx" ON "saved_songs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "saved_songs_folder_id_idx" ON "saved_songs" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "folders_user_id_idx" ON "folders" USING btree ("user_id");--> statement-breakpoint
UPDATE "saved_songs" SET "folder_id" = NULL WHERE "folder_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "folders" WHERE "folders"."id" = "saved_songs"."folder_id");--> statement-breakpoint
ALTER TABLE "saved_songs" ADD CONSTRAINT "saved_songs_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_no_self_ref" CHECK (id != parent_id);
