-- Study plans move from the browser into the account (#271), so a plan is the
-- same on every device. Four new tables and nothing else: no existing column or
-- row changes. Adding their foreign keys briefly locks `users` and `courses`,
-- which takes no time while the new tables are empty.
--
-- One row per fact, as the browser kept one localStorage key per fact (ADR
-- 0011): the setup, each placement, each course left out, each dismissed
-- check. A plan's course codes are plain text, because a syllabus names courses
-- the catalogue may not hold; `catalogue_course_code` links a row to `courses`
-- only when the code is there, and falls back to null if the course is removed.
--
-- `study_plans.revision` is bumped by every write. A whole-plan replacement
-- (importing a file, claiming this browser's plan) names the revision it read
-- and is refused if another write came first.
CREATE TABLE "study_plan_courses" (
	"user_id" text NOT NULL,
	"course_code" text NOT NULL,
	"catalogue_course_code" text,
	"academic_year" integer NOT NULL,
	"period" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_plan_courses_user_id_course_code_pk" PRIMARY KEY("user_id","course_code"),
	CONSTRAINT "catalogue_course_code_matches" CHECK ("study_plan_courses"."catalogue_course_code" is null or "study_plan_courses"."catalogue_course_code" = "study_plan_courses"."course_code"),
	CONSTRAINT "academic_year_range" CHECK ("study_plan_courses"."academic_year" between 1991 and 2099),
	CONSTRAINT "period_range" CHECK ("study_plan_courses"."period" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "study_plan_dismissed_checks" (
	"user_id" text NOT NULL,
	"course_code" text NOT NULL,
	"rule_key" text NOT NULL,
	"catalogue_course_code" text,
	"academic_year" integer NOT NULL,
	"period" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_plan_dismissed_checks_user_id_course_code_rule_key_pk" PRIMARY KEY("user_id","course_code","rule_key"),
	CONSTRAINT "rule_key_format" CHECK ("study_plan_dismissed_checks"."rule_key" ~ '^[a-z-]+(:[0-9]+)?$'),
	CONSTRAINT "catalogue_course_code_matches" CHECK ("study_plan_dismissed_checks"."catalogue_course_code" is null or "study_plan_dismissed_checks"."catalogue_course_code" = "study_plan_dismissed_checks"."course_code"),
	CONSTRAINT "academic_year_range" CHECK ("study_plan_dismissed_checks"."academic_year" between 1991 and 2099),
	CONSTRAINT "period_range" CHECK ("study_plan_dismissed_checks"."period" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "study_plan_left_out" (
	"user_id" text NOT NULL,
	"course_code" text NOT NULL,
	"catalogue_course_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_plan_left_out_user_id_course_code_pk" PRIMARY KEY("user_id","course_code"),
	CONSTRAINT "catalogue_course_code_matches" CHECK ("study_plan_left_out"."catalogue_course_code" is null or "study_plan_left_out"."catalogue_course_code" = "study_plan_left_out"."course_code")
);
--> statement-breakpoint
CREATE TABLE "study_plans" (
	"user_id" text PRIMARY KEY NOT NULL,
	"programme" text,
	"intake" text,
	"master" text,
	"track" text,
	"master_track" text,
	"summer" boolean DEFAULT false NOT NULL,
	"continuation" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revision_nonnegative" CHECK ("study_plans"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "study_plan_courses" ADD CONSTRAINT "study_plan_courses_user_id_study_plans_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."study_plans"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_courses" ADD CONSTRAINT "study_plan_courses_catalogue_course_code_courses_code_fk" FOREIGN KEY ("catalogue_course_code") REFERENCES "public"."courses"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_dismissed_checks" ADD CONSTRAINT "study_plan_dismissed_checks_user_id_study_plans_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."study_plans"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_dismissed_checks" ADD CONSTRAINT "study_plan_dismissed_checks_catalogue_course_code_courses_code_fk" FOREIGN KEY ("catalogue_course_code") REFERENCES "public"."courses"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_left_out" ADD CONSTRAINT "study_plan_left_out_user_id_study_plans_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."study_plans"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_left_out" ADD CONSTRAINT "study_plan_left_out_catalogue_course_code_courses_code_fk" FOREIGN KEY ("catalogue_course_code") REFERENCES "public"."courses"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_plan_courses_catalogue_course_code_idx" ON "study_plan_courses" USING btree ("catalogue_course_code");--> statement-breakpoint
CREATE INDEX "study_plan_dismissed_checks_catalogue_course_code_idx" ON "study_plan_dismissed_checks" USING btree ("catalogue_course_code");--> statement-breakpoint
CREATE INDEX "study_plan_left_out_catalogue_course_code_idx" ON "study_plan_left_out" USING btree ("catalogue_course_code");