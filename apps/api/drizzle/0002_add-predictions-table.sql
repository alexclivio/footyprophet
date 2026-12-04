CREATE TYPE "public"."prediction_result" AS ENUM('exact', 'outcome', 'miss');--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "predictions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"match_id" integer NOT NULL,
	"season" integer NOT NULL,
	"round" integer NOT NULL,
	"home_goals" integer NOT NULL,
	"away_goals" integer NOT NULL,
	"is_banker" boolean DEFAULT false NOT NULL,
	"points" integer,
	"result" "prediction_result",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_goals_range" CHECK ("predictions"."home_goals" >= 0 AND "predictions"."home_goals" <= 20),
	CONSTRAINT "away_goals_range" CHECK ("predictions"."away_goals" >= 0 AND "predictions"."away_goals" <= 20)
);
--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "predictions_match_id_idx" ON "predictions" USING btree ("match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "predictions_user_match_idx" ON "predictions" USING btree ("user_id","match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "predictions_one_banker_idx" ON "predictions" USING btree ("user_id","season","round") WHERE "predictions"."is_banker" = true;