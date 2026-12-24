CREATE TABLE `organization_settings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` integer NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_org_settings_key` ON `organization_settings` (`organization_id`,`key`);--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`subtitle` text DEFAULT '' NOT NULL,
	`logo_url` text DEFAULT '/logo-cafmp.jpg' NOT NULL,
	`banner_url` text DEFAULT '/banner-cafmp.jpg' NOT NULL,
	`facebook_url` text DEFAULT '' NOT NULL,
	`facebook_label` text DEFAULT '' NOT NULL,
	`instagram_url` text DEFAULT '' NOT NULL,
	`instagram_label` text DEFAULT '' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organizations_slug_unique` ON `organizations` (`slug`);--> statement-breakpoint
INSERT OR IGNORE INTO `organizations` (`id`, `slug`, `name`, `subtitle`, `logo_url`, `banner_url`, `facebook_url`, `facebook_label`, `instagram_url`, `instagram_label`, `is_active`, `created_at`, `updated_at`) VALUES (1, 'cafmp', 'CAFMP', 'Centro de Acondicionamiento Físico Mulita Pérez', '/logo-cafmp.jpg', '/banner-cafmp.jpg', 'https://www.facebook.com/search/top?q=COACH%20MULITA', 'COACH MULITA', 'https://www.instagram.com/coach.mulitaperez/', '@coach.mulitaperez', 1, 1765400000000, 1765400000000);--> statement-breakpoint
INSERT OR IGNORE INTO `organization_settings` (`organization_id`, `key`, `value`, `updated_at`) SELECT 1, `key`, `value`, `updated_at` FROM `app_settings`;--> statement-breakpoint
CREATE TABLE `password_reset_tokens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_reset_tokens_user` ON `password_reset_tokens` (`user_id`);--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_audit_logs_org` ON `audit_logs` (`organization_id`);--> statement-breakpoint
ALTER TABLE `class_schedules` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_schedules_org` ON `class_schedules` (`organization_id`);--> statement-breakpoint
ALTER TABLE `class_sessions` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_sessions_org_date` ON `class_sessions` (`organization_id`,`session_date`);--> statement-breakpoint
ALTER TABLE `clients` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `clients` ADD `archived_at` integer;--> statement-breakpoint
CREATE INDEX `idx_clients_org_status` ON `clients` (`organization_id`,`status`);--> statement-breakpoint
ALTER TABLE `memberships` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_memberships_org` ON `memberships` (`organization_id`);--> statement-breakpoint
ALTER TABLE `payments` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_payments_org_paid` ON `payments` (`organization_id`,`paid_at`);--> statement-breakpoint
ALTER TABLE `reservations` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_reservations_org` ON `reservations` (`organization_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `organization_id` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `google_sub` text;--> statement-breakpoint
CREATE INDEX `idx_users_org` ON `users` (`organization_id`);