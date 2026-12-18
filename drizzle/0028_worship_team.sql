--> The Worship Team (owner, 2026-12-18): chord sheets kept from Lyrics Finder saves, and the team's sets of them.
--> Only the team's phones read these (`main/remote/team-api.ts`).
CREATE TABLE `chord_sheets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`artist` text,
	`match_key` text NOT NULL,
	`sheet` text NOT NULL,
	`source_url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_chord_sheets_match` ON `chord_sheets` (`match_key`);--> statement-breakpoint
CREATE TABLE `team_sets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);--> statement-breakpoint
CREATE TABLE `team_set_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`set_id` integer NOT NULL,
	`sheet_id` integer NOT NULL,
	`position` integer NOT NULL,
	`transpose` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`set_id`) REFERENCES `team_sets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sheet_id`) REFERENCES `chord_sheets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ix_team_set_items_set` ON `team_set_items` (`set_id`,`position`);
