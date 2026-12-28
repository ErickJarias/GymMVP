CREATE TABLE `physical_evaluations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` integer DEFAULT 1 NOT NULL,
	`client_id` integer NOT NULL,
	`evaluator_user_id` integer,
	`evaluated_at` text NOT NULL,
	`weight_kg` real,
	`height_cm` real,
	`chest_cm` real,
	`waist_cm` real,
	`hip_cm` real,
	`arm_cm` real,
	`thigh_cm` real,
	`body_fat_pct` real,
	`notes` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`evaluator_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_evaluations_client_date` ON `physical_evaluations` (`client_id`,`evaluated_at`);--> statement-breakpoint
CREATE INDEX `idx_evaluations_org` ON `physical_evaluations` (`organization_id`);--> statement-breakpoint
ALTER TABLE `clients` ADD `birth_date` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `gender` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `fitness_goal` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `emergency_contact` text;