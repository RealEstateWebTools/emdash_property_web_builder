import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

import { exportSqliteForD1 } from "../../scripts/export-sqlite-for-d1.mjs";
import {
	buildAdminAccessResetSql,
	getAdditiveSchemaSyncPlan,
	getAdminAccessResetPlanFromSqliteDatabase,
	buildResetSqlFromSchema,
	chunkSqlStatements,
	getBackupTableNamesFromSqliteDatabase,
	getD1DatabaseNameFromConfig,
	getResetPlanFromSqliteDatabase,
	isDuplicateConstraintError,
	keepInsertStatementsOnly,
	orderStatementsForD1FullImport,
	parseWranglerConfig,
	sanitizeSqliteDump,
	splitSqlStatements,
} from "../../scripts/lib/d1-sync-utils.mjs";

describe("sanitizeSqliteDump", () => {
	it("removes transaction and sqlite_schema statements that D1 rejects", () => {
		const input = [
			"PRAGMA foreign_keys=OFF;",
			"BEGIN TRANSACTION;",
			"CREATE TABLE test (id integer primary key);",
			"INSERT INTO test VALUES(1);",
			"PRAGMA writable_schema=ON;",
			"INSERT INTO sqlite_schema(type,name,tbl_name,rootpage,sql)VALUES('table','x','x',0,'CREATE VIRTUAL TABLE x USING fts5(content)');",
			"CREATE TABLE x_data(id INTEGER PRIMARY KEY, block BLOB);",
			"PRAGMA writable_schema=OFF;",
			"COMMIT;",
		].join("\n");

		const result = sanitizeSqliteDump(input);

		expect(result.sql).toContain("CREATE TABLE test");
		expect(result.sql).toContain("INSERT INTO test VALUES(1);");
		expect(result.sql).not.toContain("BEGIN TRANSACTION");
		expect(result.sql).not.toContain("COMMIT");
		expect(result.sql).not.toContain("sqlite_schema");
		expect(result.sql).not.toContain("writable_schema");
		expect(result.sql).not.toContain("CREATE TABLE x_data");
		expect(result.removedLineCount).toBe(7);
	});

	it("preserves regular indexes and triggers that sqlite3 .dump places inside writable_schema while dropping FTS objects", () => {
		const input = [
			"PRAGMA foreign_keys=OFF;",
			"BEGIN TRANSACTION;",
			'CREATE TABLE IF NOT EXISTS "options" ("name" text primary key, "revision" text default \'0\' not null);',
			"INSERT INTO options VALUES('site:title','rev-1');",
			"PRAGMA writable_schema=ON;",
			"INSERT INTO sqlite_schema(type,name,tbl_name,rootpage,sql)VALUES('table','_emdash_fts_posts','_emdash_fts_posts',0,'CREATE VIRTUAL TABLE \"_emdash_fts_posts\" USING fts5(\n  id UNINDEXED, title\n)');",
			"CREATE TABLE IF NOT EXISTS '_emdash_fts_posts_data'(id INTEGER PRIMARY KEY, block BLOB);",
			"INSERT INTO _emdash_fts_posts_data VALUES(1,X'01');",
			'CREATE INDEX "idx_options_revision" on "options" ("revision");',
			'CREATE TRIGGER "emdash_options_revision_insert"',
			'  AFTER INSERT ON "options"',
			"  WHEN NEW.revision = '0'",
			"  BEGIN",
			'    UPDATE "options" SET revision = \'auto\' WHERE "name" = NEW."name";',
			"  END;",
			'CREATE TRIGGER "_emdash_fts_posts_insert"',
			'  AFTER INSERT ON "ec_posts"',
			"  BEGIN",
			'    INSERT INTO "_emdash_fts_posts"(id, title) VALUES (NEW.id, CASE WHEN NEW.title IS NULL THEN \'\' ELSE NEW.title END);',
			"  END;",
			"PRAGMA writable_schema=OFF;",
			"COMMIT;",
		].join("\n");

		const result = sanitizeSqliteDump(input);

		expect(result.sql).toContain('CREATE INDEX "idx_options_revision"');
		expect(result.sql).toContain('CREATE TRIGGER "emdash_options_revision_insert"');
		expect(result.sql).not.toContain("_emdash_fts_posts");
		expect(result.sql).not.toContain("writable_schema");
		expect(result.sql).not.toContain("sqlite_schema");
	});
});

describe("orderStatementsForD1FullImport", () => {
	it("places PRAGMA defer_foreign_keys, all CREATE TABLEs, all INSERTs, then indexes and triggers", () => {
		const input = [
			'CREATE TABLE "media" ("id" text primary key, "folder_id" text references "media_folders" ("id"));',
			"INSERT INTO media VALUES('m1','f1');",
			'CREATE TABLE "media_folders" ("id" text primary key, "name" text);',
			"INSERT INTO media_folders VALUES('f1','Photos');",
			'CREATE INDEX "idx_media_folder" ON "media" ("folder_id");',
			'CREATE TRIGGER "tr_media_after" AFTER INSERT ON "media" BEGIN SELECT 1; END;',
		].join("\n");

		const ordered = orderStatementsForD1FullImport(input);
		const statements = splitSqlStatements(ordered);

		expect(statements[0]).toBe("PRAGMA defer_foreign_keys = true;");
		expect(statements[1]).toContain('CREATE TABLE "media"');
		expect(statements[2]).toContain('CREATE TABLE "media_folders"');
		expect(statements[3]).toBe("INSERT INTO media VALUES('m1','f1');");
		expect(statements[4]).toBe("INSERT INTO media_folders VALUES('f1','Photos');");
		expect(statements[5]).toContain('CREATE INDEX "idx_media_folder"');
		expect(statements[6]).toContain('CREATE TRIGGER "tr_media_after"');
	});
});

describe("exportSqliteForD1", () => {
	it("exports a full dump that initializes an empty FK-enforced database even when child tables precede parents", async () => {
		const tempDir = mkdtempSync(join(tmpdir(), "d1-full-export-"));
		const sourcePath = join(tempDir, "source.db");
		const outputPath = join(tempDir, "export.sql");
		const targetPath = join(tempDir, "target.db");
		const sourceDb = new Database(sourcePath);

		try {
			// Reproduce the EmDash schema order: `media` is created before `media_folders`
			// (which was added in a later migration), and references `media_folders(id)`.
			sourceDb.exec(`
				CREATE TABLE "media" (
					"id" text primary key,
					"folder_id" text references "media_folders" ("id") on delete set null
				);
				CREATE TABLE "options" (
					"name" text primary key,
					"revision" text default '0' not null
				);
				CREATE TABLE "media_folders" (
					"id" text primary key,
					"name" text not null,
					"parent_id" text references "media_folders" ("id") on delete set null
				);
				CREATE TABLE "ec_posts" (
					"id" text primary key,
					"title" text
				);
				CREATE INDEX "idx_media_folder" ON "media" ("folder_id");
				CREATE VIRTUAL TABLE "_emdash_fts_posts" USING fts5(id UNINDEXED, title);
				CREATE TRIGGER "_emdash_fts_posts_insert"
					AFTER INSERT ON "ec_posts"
					BEGIN
						INSERT INTO "_emdash_fts_posts"(id, title)
						VALUES (NEW.id, CASE WHEN NEW.title IS NULL THEN '' ELSE NEW.title END);
					END;
				CREATE TRIGGER "emdash_options_revision_insert"
					AFTER INSERT ON "options"
					WHEN NEW.revision = '0'
					BEGIN
						UPDATE "options" SET revision = 'auto-rev' WHERE "name" = NEW."name";
					END;
			`);

			sourceDb.pragma("foreign_keys = ON");
			sourceDb.exec(`
				INSERT INTO "media_folders" VALUES ('root', 'Root', NULL);
				INSERT INTO "media_folders" VALUES ('child', 'Child', 'root');
				INSERT INTO "media" VALUES ('m1', 'child');
				INSERT INTO "ec_posts" VALUES ('p1', 'Hello');
				INSERT INTO "options" VALUES ('site:title', 'preserved-rev');
			`);
			sourceDb.close();

			const result = await exportSqliteForD1({ sourcePath, outputPath, mode: "full" });
			const exportedSql = readFileSync(outputPath, "utf8");

			expect(result.mode).toBe("full");
			expect(exportedSql).toMatch(/^PRAGMA defer_foreign_keys = true;\n/);
			expect(exportedSql.indexOf('CREATE TABLE IF NOT EXISTS "media_folders"')).toBeLessThan(
				exportedSql.indexOf("INSERT INTO media VALUES"),
			);
			expect(exportedSql).toContain('CREATE INDEX "idx_media_folder"');
			expect(exportedSql).toContain('CREATE TRIGGER "emdash_options_revision_insert"');
			expect(exportedSql).not.toContain("_emdash_fts_posts");

			// Replay against a fresh empty SQLite DB with FKs enforced inside a
			// transaction, matching Cloudflare D1's single-file import behavior.
			const targetDb = new Database(targetPath);
			try {
				targetDb.pragma("foreign_keys = ON");
				targetDb.exec(`BEGIN;\n${exportedSql}\nCOMMIT;`);

				expect(targetDb.pragma("foreign_key_check")).toEqual([]);
				expect(targetDb.prepare('SELECT id, folder_id FROM "media"').all()).toEqual([
					{ id: "m1", folder_id: "child" },
				]);
				expect(targetDb.prepare('SELECT id, parent_id FROM "media_folders" ORDER BY id').all()).toEqual([
					{ id: "child", parent_id: "root" },
					{ id: "root", parent_id: null },
				]);
				expect(
					targetDb.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_media_folder'").get(),
				).toEqual({ name: "idx_media_folder" });

				// Trigger was preserved and fires on subsequent writes.
				targetDb.exec(`INSERT INTO "options" ("name", "revision") VALUES ('new:key', '0');`);
				expect(targetDb.prepare('SELECT name, revision FROM "options" ORDER BY name').all()).toEqual([
					{ name: "new:key", revision: "auto-rev" },
					{ name: "site:title", revision: "preserved-rev" },
				]);
			} finally {
				targetDb.close();
			}
		} finally {
			if (sourceDb.open) sourceDb.close();
			rmSync(tempDir, { recursive: true, force: true });
		}
	});
});

describe("parseWranglerConfig", () => {
	it("parses jsonc and returns the first D1 database name", () => {
		const input = `
			// comment
			{
				"$schema": "https://example.com/schema.json",
				"d1_databases": [
					{
						"binding": "DB",
						"database_name": "emdash-property-web-builder",
					},
				],
			}
		`;

		const config = parseWranglerConfig(input);

		expect(getD1DatabaseNameFromConfig(config)).toBe("emdash-property-web-builder");
	});
});

describe("keepInsertStatementsOnly", () => {
	it("keeps only insert statements for data-only imports", () => {
		const input = [
			"CREATE TABLE test (id integer primary key);",
			"INSERT INTO test VALUES(1);",
			"INSERT INTO _emdash_migrations VALUES('001_initial','2026-04-05T08:30:03.925Z');",
			"INSERT INTO _emdash_migrations_lock VALUES('migration_lock',0);",
			"INSERT INTO users VALUES('user-1','user@example.com',NULL,NULL,10,1,NULL,'now','now',0);",
			"INSERT INTO credentials VALUES('cred-1','user-1',X'01',0,'singleDevice',0,NULL,NULL,'now','now');",
			"CREATE INDEX idx_test_id ON test(id);",
			"INSERT INTO test VALUES(2);",
		].join("\n");

		expect(keepInsertStatementsOnly(input)).toBe(["INSERT INTO test VALUES(1);", "INSERT INTO test VALUES(2);"].join("\n"));
	});

	// A --force-reset sync used to overwrite production leads, plugin data and
	// environment settings with the local copies (local test enquiries, the
	// console email provider, a localhost site URL).
	it("drops local rows for data production owns", () => {
		const input = [
			"INSERT INTO ec_enquiries VALUES('e1','local test enquiry');",
			"INSERT INTO _plugin_storage VALUES('lead-reports','events','1',NULL);",
			"INSERT INTO options VALUES('site:title','\"Demo Realty\"','0');",
			"INSERT INTO options VALUES('plugin:resend-email:settings:api_key','\"re_local\"','0');",
			"INSERT INTO options VALUES('emdash:exclusive_hook:email:deliver','\"emdash-console-email\"','0');",
			"INSERT INTO options VALUES('emdash:site_url','\"http://localhost:4393\"','0');",
			"INSERT INTO options VALUES('emdash:setup_complete','true','0');",
			"INSERT INTO revisions VALUES('r1','posts','p1','{}',NULL,'now');",
			"INSERT INTO revisions VALUES('r2','enquiries','e1','{}',NULL,'now');",
		].join("\n");

		expect(keepInsertStatementsOnly(input).split("\n")).toEqual([
			"INSERT INTO options VALUES('site:title','\"Demo Realty\"','0');",
			"INSERT INTO options VALUES('emdash:setup_complete','true','0');",
			"INSERT INTO revisions VALUES('r1','posts','p1','{}',NULL,'now');",
		]);
	});

	it("matches preserved option names exactly, including escaped quotes", () => {
		const input = [
			"INSERT INTO options VALUES('emdash:site_url_note','x','0');",
			"INSERT INTO options VALUES('it''s plugin:like','x','0');",
		].join("\n");

		expect(keepInsertStatementsOnly(input).split("\n")).toHaveLength(2);
	});
});

describe("splitSqlStatements", () => {
	it("splits SQL safely without breaking on semicolons inside quoted strings", () => {
		const sql = [
			"INSERT INTO posts VALUES('hello;world');",
			'INSERT INTO config VALUES("double;quoted");',
			"DELETE FROM posts;",
		].join("\n");

		expect(splitSqlStatements(sql)).toEqual([
			"INSERT INTO posts VALUES('hello;world');",
			'INSERT INTO config VALUES("double;quoted");',
			"DELETE FROM posts;",
		]);
	});

	it("keeps multi-statement CREATE TRIGGER blocks intact, including nested CASE END expressions", () => {
		const sql = [
			"-- trigger comment; should not split",
			'CREATE TRIGGER "tr_test" AFTER UPDATE ON "ec_posts"',
			"BEGIN",
			'  DELETE FROM "log" WHERE id = OLD.id;',
			'  INSERT INTO "log" VALUES (NEW.id, CASE WHEN NEW.title IS NULL THEN \'none\' ELSE NEW.title END);',
			"END;",
			"INSERT INTO posts VALUES('after');",
		].join("\n");

		const statements = splitSqlStatements(sql);
		expect(statements).toHaveLength(2);
		expect(statements[0]).toContain('CREATE TRIGGER "tr_test"');
		expect(statements[0]).toContain("END;");
		expect(statements[1]).toBe("INSERT INTO posts VALUES('after');");
	});
});

describe("chunkSqlStatements", () => {
	it("groups statements into bounded command batches", () => {
		const statements = [
			"INSERT INTO a VALUES(1);",
			"INSERT INTO a VALUES(2);",
			"INSERT INTO a VALUES(3);",
		];

		expect(chunkSqlStatements(statements, 30, 2)).toEqual([
			["INSERT INTO a VALUES(1);"].join("\n"),
			["INSERT INTO a VALUES(2);"].join("\n"),
			["INSERT INTO a VALUES(3);"].join("\n"),
		]);
	});
});

describe("buildResetSqlFromSchema", () => {
	it("orders deletes from children to parents", () => {
		const tables = ["parent", "child", "grandchild"];
		const dependencyMap = new Map([
			["parent", []],
			["child", ["parent"]],
			["grandchild", ["child"]],
		]);

		expect(buildResetSqlFromSchema(tables, dependencyMap)).toBe(
			['DELETE FROM "grandchild";', 'DELETE FROM "child";', 'DELETE FROM "parent";'].join("\n"),
		);
	});

	it("excludes preserved auth/passkey tables from reset plans", () => {
		const tempDir = mkdtempSync(join(tmpdir(), "d1-reset-plan-"));
		const dbPath = join(tempDir, "reset.db");
		const db = new Database(dbPath);

		try {
			db.exec(`
				CREATE TABLE users (id TEXT PRIMARY KEY);
				CREATE TABLE credentials (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id));
				CREATE TABLE posts (id TEXT PRIMARY KEY);
				CREATE TABLE comments (id TEXT PRIMARY KEY, post_id TEXT REFERENCES posts(id));
			`);

			const plan = getResetPlanFromSqliteDatabase(dbPath);

			expect(plan.tables).toEqual(["comments", "posts"]);
			expect(plan.sql).toContain('DELETE FROM "comments";');
			expect(plan.sql).toContain('DELETE FROM "posts";');
			expect(plan.sql).not.toContain('DELETE FROM "users";');
			expect(plan.sql).not.toContain('DELETE FROM "credentials";');
		} finally {
			db.close();
			rmSync(tempDir, { recursive: true, force: true });
		}
	});

	it("keeps production-owned tables and rows when the reset SQL runs", () => {
		const tempDir = mkdtempSync(join(tmpdir(), "d1-reset-plan-"));
		const localPath = join(tempDir, "local.db");
		const remotePath = join(tempDir, "remote.db");
		const schema = `
			CREATE TABLE options (name TEXT PRIMARY KEY, value TEXT);
			CREATE TABLE revisions (id TEXT PRIMARY KEY, collection TEXT);
			CREATE TABLE ec_posts (id TEXT PRIMARY KEY);
			CREATE TABLE ec_enquiries (id TEXT PRIMARY KEY, draft_revision_id TEXT REFERENCES revisions(id));
			CREATE TABLE _plugin_storage (id TEXT PRIMARY KEY);
		`;
		const local = new Database(localPath);
		const remote = new Database(remotePath);

		try {
			local.exec(schema);
			const plan = getResetPlanFromSqliteDatabase(localPath);

			// Run the plan against a "production" database with FKs enforced, as D1 does.
			remote.exec(schema);
			remote.pragma("foreign_keys = ON");
			remote.exec(`
				INSERT INTO options VALUES ('site:title', 'Prod'), ('plugin:resend-email:settings:api_key', 're_prod'),
					('emdash:exclusive_hook:email:deliver', 'resend-email'), ('emdash:site_url', 'https://agency.example');
				INSERT INTO revisions VALUES ('r-post', 'posts'), ('r-enq', 'enquiries');
				INSERT INTO ec_posts VALUES ('p1');
				INSERT INTO ec_enquiries VALUES ('e1', 'r-enq');
				INSERT INTO _plugin_storage VALUES ('valuation-1');
			`);
			remote.exec(plan.sql);

			expect(plan.tables).not.toContain("ec_enquiries");
			expect(plan.tables).not.toContain("_plugin_storage");
			expect(remote.prepare("SELECT name FROM options ORDER BY name").all().map((r: any) => r.name)).toEqual([
				"emdash:exclusive_hook:email:deliver",
				"emdash:site_url",
				"plugin:resend-email:settings:api_key",
			]);
			expect(remote.prepare("SELECT id FROM revisions").all()).toEqual([{ id: "r-enq" }]);
			expect(remote.prepare("SELECT count(*) AS n FROM ec_posts").get()).toEqual({ n: 0 });
			expect(remote.prepare("SELECT count(*) AS n FROM ec_enquiries").get()).toEqual({ n: 1 });
			expect(remote.prepare("SELECT count(*) AS n FROM _plugin_storage").get()).toEqual({ n: 1 });
		} finally {
			local.close();
			remote.close();
			rmSync(tempDir, { recursive: true, force: true });
		}
	});
});

describe("buildAdminAccessResetSql", () => {
	it("clears auth tables and reopens the EmDash setup flow", () => {
		const sql = buildAdminAccessResetSql(["credentials", "users", "auth_tokens"]);

		expect(sql).toContain('DELETE FROM "credentials";');
		expect(sql).toContain('DELETE FROM "auth_tokens";');
		expect(sql).toContain('DELETE FROM "users";');
		expect(sql).toContain(`DELETE FROM "options" WHERE "name" = 'emdash:setup_state';`);
		expect(sql).toContain(
			`INSERT INTO "options" ("name", "value") VALUES ('emdash:setup_complete', 'false') ON CONFLICT("name") DO UPDATE SET "value" = excluded."value";`,
		);
	});
});

describe("getBackupTableNamesFromSqliteDatabase", () => {
	it("excludes FTS virtual and shadow tables from backup exports", () => {
		const tempDir = mkdtempSync(join(tmpdir(), "d1-sync-utils-"));
		const dbPath = join(tempDir, "backup-test.db");
		const db = new Database(dbPath);

		try {
			db.exec(`
				CREATE TABLE posts (id TEXT PRIMARY KEY);
				CREATE TABLE _emdash_migrations (name TEXT PRIMARY KEY);
				CREATE VIRTUAL TABLE _emdash_fts_posts USING fts5(content);
			`);

			expect(getBackupTableNamesFromSqliteDatabase(dbPath)).toEqual(["_emdash_migrations", "posts"]);
		} finally {
			db.close();
			rmSync(tempDir, { recursive: true, force: true });
		}
	});
});

describe("getAdditiveSchemaSyncPlan", () => {
	it("generates ALTER TABLE statements for columns missing from the remote backup schema", () => {
		const tempDir = mkdtempSync(join(tmpdir(), "d1-schema-sync-"));
		const dbPath = join(tempDir, "local.db");
		const db = new Database(dbPath);

		try {
			db.exec(`
				CREATE TABLE ec_pages (
					id TEXT PRIMARY KEY,
					title TEXT,
					featured_section_heading TEXT
				);
			`);

			const remoteBackupSql = `
				CREATE TABLE IF NOT EXISTS "ec_pages" ("id" text primary key, "title" text);
				INSERT INTO ec_pages VALUES ('1', 'Home');
			`;

			const plan = getAdditiveSchemaSyncPlan(dbPath, remoteBackupSql);

			expect(plan.statements).toEqual([
				'ALTER TABLE "ec_pages" ADD COLUMN featured_section_heading TEXT;',
			]);
		} finally {
			db.close();
			rmSync(tempDir, { recursive: true, force: true });
		}
	});
});

describe("getAdminAccessResetPlanFromSqliteDatabase", () => {
	it("includes only auth-related tables and leaves content tables alone", () => {
		const tempDir = mkdtempSync(join(tmpdir(), "d1-admin-reset-"));
		const dbPath = join(tempDir, "admin-reset.db");
		const db = new Database(dbPath);

		try {
			db.exec(`
				CREATE TABLE options (name TEXT PRIMARY KEY, value TEXT NOT NULL);
				CREATE TABLE users (id TEXT PRIMARY KEY);
				CREATE TABLE credentials (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id));
				CREATE TABLE auth_tokens (token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id));
				CREATE TABLE ec_pages (id TEXT PRIMARY KEY, title TEXT);
			`);

			const plan = getAdminAccessResetPlanFromSqliteDatabase(dbPath);

			expect(plan.tables).toEqual(["credentials", "auth_tokens", "users"]);
			expect(plan.optionNames).toEqual(["emdash:setup_state"]);
			expect(plan.sql).toContain('DELETE FROM "credentials";');
			expect(plan.sql).toContain('DELETE FROM "auth_tokens";');
			expect(plan.sql).toContain('DELETE FROM "users";');
			expect(plan.sql).not.toContain('DELETE FROM "ec_pages";');
			expect(plan.sql).toContain(`DELETE FROM "options" WHERE "name" = 'emdash:setup_state';`);
		} finally {
			db.close();
			rmSync(tempDir, { recursive: true, force: true });
		}
	});
});

describe("isDuplicateConstraintError", () => {
	it("detects duplicate-key style D1 import failures", () => {
		expect(isDuplicateConstraintError("UNIQUE constraint failed: _emdash_migrations.name")).toBe(true);
		expect(isDuplicateConstraintError("SQLITE_CONSTRAINT_PRIMARYKEY")).toBe(true);
		expect(isDuplicateConstraintError("some other failure")).toBe(false);
	});
});
