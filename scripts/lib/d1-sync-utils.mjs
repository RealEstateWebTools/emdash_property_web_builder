import { readFile } from "node:fs/promises";
import Database from "better-sqlite3";

const SQLITE_DUMP_STATEMENT_PATTERNS = [
	/^PRAGMA\s+foreign_keys\s*=\s*[^;]+;$/i,
	/^PRAGMA\s+writable_schema\s*=\s*(?:ON|OFF);$/i,
	/^BEGIN\s+TRANSACTION;$/i,
	/^COMMIT;$/i,
	/^ROLLBACK;$/i,
	/^VACUUM;$/i,
];

const VIRTUAL_SHADOW_TABLE_SUFFIXES = [
	"data",
	"idx",
	"content",
	"docsize",
	"config",
	"segments",
	"segdir",
	"stat",
	"node",
	"rowid",
	"parent",
];

export const PRESERVED_REMOTE_TABLES = new Set([
	"_emdash_api_tokens",
	"_emdash_authorization_codes",
	"_emdash_device_codes",
	"_emdash_oauth_clients",
	"_emdash_oauth_tokens",
	"auth_challenges",
	"auth_tokens",
	"credentials",
	"oauth_accounts",
	"users",
	// Data production creates on its own: leads, plugin data (lead events,
	// valuation requests), visitor comments and runtime logs. A content sync
	// must neither wipe these nor overwrite them with local test rows.
	"ec_enquiries",
	"_plugin_storage",
	"_emdash_comments",
	"_emdash_comment_reactions",
	"_emdash_404_log",
	"_emdash_rate_limits",
	"audit_logs",
]);

/**
 * Rows kept in tables that are otherwise synced. `where` selects the rows to
 * keep on the remote; `matchesInsert` recognises the same rows in a dump's
 * `INSERT INTO <table> VALUES(...)` line, so local copies are not imported.
 */
export const PRESERVED_REMOTE_ROWS = [
	{
		// Environment settings: plugin settings (e.g. the Resend API key), the
		// chosen email/moderation providers, and the site URL. Local values
		// (console email, http://localhost) would break production.
		table: "options",
		where: `"name" LIKE 'plugin:%' OR "name" LIKE 'emdash:exclusive_hook:%' OR "name" = 'emdash:site_url'`,
		matchesInsert: (values) => {
			const name = sqlStringValueAt(values, 0);
			return name !== null && (name.startsWith("plugin:") || name.startsWith("emdash:exclusive_hook:") || name === "emdash:site_url");
		},
	},
	{
		// Revisions of preserved enquiries (ec_enquiries references revisions).
		table: "revisions",
		where: `"collection" = 'enquiries'`,
		matchesInsert: (values) => sqlStringValueAt(values, 1) === "enquiries",
	},
];

/** The index-th leading value of a VALUES(...) list when it is a plain SQL string, else null. */
function sqlStringValueAt(values, index) {
	const pattern = /^\s*'((?:[^']|'')*)'\s*,?/;
	let rest = values;
	for (let i = 0; i <= index; i += 1) {
		const match = rest.match(pattern);
		if (!match) return null;
		if (i === index) return match[1].replaceAll("''", "'");
		rest = rest.slice(match[0].length);
	}
	return null;
}

export const ADMIN_ACCESS_RESET_TABLES = [
	"credentials",
	"auth_tokens",
	"auth_challenges",
	"oauth_accounts",
	"_emdash_api_tokens",
	"_emdash_authorization_codes",
	"_emdash_device_codes",
	"_emdash_oauth_tokens",
	"_emdash_oauth_clients",
	"users",
];

export const ADMIN_ACCESS_RESET_OPTION_NAMES = ["emdash:setup_state"];

function extractSqliteSchemaVirtualTableName(statement) {
	const match = statement.match(
		/^INSERT\s+INTO\s+(?:"?sqlite_(?:schema|master)"?)\b[\s\S]*?VALUES\s*\(\s*'table'\s*,\s*'((?:[^']|'')+)'/i,
	);
	if (!match) return null;
	if (!/CREATE\s+VIRTUAL\s+TABLE/i.test(statement)) return null;
	return match[1].replaceAll("''", "'");
}

function unquoteSqlIdentifier(raw) {
	if (!raw) return null;
	if (raw.startsWith('"') && raw.endsWith('"')) return raw.slice(1, -1).replaceAll('""', '"');
	if (raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1).replaceAll("''", "'");
	if (raw.startsWith("`") && raw.endsWith("`")) return raw.slice(1, -1).replaceAll("``", "`");
	if (raw.startsWith("[") && raw.endsWith("]")) return raw.slice(1, -1);
	return raw;
}

function getStatementTargetTable(statement) {
	const createTable = statement.match(
		/^CREATE\s+(?:(?:TEMP|TEMPORARY)\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?("(?:[^"]|"")+"|'(?:[^']|'')+'|`(?:[^`]|``)+`|\[[^\]]+\]|[A-Za-z0-9_]+)/i,
	);
	if (createTable) return unquoteSqlIdentifier(createTable[1]);

	const insertInto = statement.match(
		/^INSERT\s+(?:OR\s+[A-Z]+\s+)?INTO\s+("(?:[^"]|"")+"|'(?:[^']|'')+'|`(?:[^`]|``)+`|\[[^\]]+\]|[A-Za-z0-9_]+)/i,
	);
	if (insertInto) return unquoteSqlIdentifier(insertInto[1]);

	const createIndex = statement.match(
		/^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(?:"(?:[^"]|"")+"|'(?:[^']|'')+'|`(?:[^`]|``)+`|\[[^\]]+\]|[A-Za-z0-9_]+))\s+ON\s+("(?:[^"]|"")+"|'(?:[^']|'')+'|`(?:[^`]|``)+`|\[[^\]]+\]|[A-Za-z0-9_]+)/i,
	);
	if (createIndex) return unquoteSqlIdentifier(createIndex[1]);

	return null;
}

function getTriggerName(statement) {
	const match = statement.match(
		/^CREATE\s+(?:(?:TEMP|TEMPORARY)\s+)?TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?("(?:[^"]|"")+"|'(?:[^']|'')+'|`(?:[^`]|``)+`|\[[^\]]+\]|[A-Za-z0-9_]+)/i,
	);
	return match ? unquoteSqlIdentifier(match[1]) : null;
}

function isDroppedVirtualShadowTable(tableName, droppedVirtualTables) {
	if (!tableName) return false;
	if (tableName.startsWith("_emdash_fts_")) return true;
	for (const vtab of droppedVirtualTables) {
		if (tableName === vtab) return true;
		for (const suffix of VIRTUAL_SHADOW_TABLE_SUFFIXES) {
			if (tableName === `${vtab}_${suffix}`) return true;
		}
	}
	return false;
}

function referencesDroppedVirtualTable(statement, droppedVirtualTables) {
	const triggerName = getTriggerName(statement);
	if (triggerName) {
		if (triggerName.startsWith("_emdash_fts_")) return true;
		for (const vtab of droppedVirtualTables) {
			if (triggerName.startsWith(`${vtab}_`)) return true;
		}
	}
	for (const vtab of droppedVirtualTables) {
		const escaped = vtab.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const tableRefPattern = new RegExp(
			`\\b(?:INTO|FROM|JOIN|ON|UPDATE(?:\\s+OR\\s+[A-Z]+)?)\\s+(?:"${escaped}"|'${escaped}'|\`${escaped}\`|\\[${escaped}\\]|${escaped}(?![A-Za-z0-9_]))`,
			"i",
		);
		if (tableRefPattern.test(statement)) {
			return true;
		}
	}
	return false;
}

function countLines(statement) {
	return statement.split(/\r?\n/).length;
}

export function sanitizeSqliteDump(sql) {
	const statements = splitSqlStatements(sql);
	const kept = [];
	const droppedVirtualTables = new Set();
	let removedLineCount = 0;

	for (const statement of statements) {
		if (SQLITE_DUMP_STATEMENT_PATTERNS.some((pattern) => pattern.test(statement))) {
			removedLineCount += countLines(statement);
			continue;
		}

		if (/^INSERT\s+INTO\s+"?sqlite_(?:schema|master)"?\b/i.test(statement)) {
			const vtabName = extractSqliteSchemaVirtualTableName(statement);
			if (vtabName) droppedVirtualTables.add(vtabName);
			removedLineCount += countLines(statement);
			continue;
		}

		const targetTable = getStatementTargetTable(statement);
		if (isDroppedVirtualShadowTable(targetTable, droppedVirtualTables)) {
			removedLineCount += countLines(statement);
			continue;
		}

		if (
			/^CREATE\s+(?:(?:TEMP|TEMPORARY)\s+)?TRIGGER\b/i.test(statement) &&
			referencesDroppedVirtualTable(statement, droppedVirtualTables)
		) {
			removedLineCount += countLines(statement);
			continue;
		}

		kept.push(statement);
	}

	return {
		sql: kept.join("\n"),
		removedLineCount,
	};
}

/**
 * Reorder a sanitized full SQLite dump so it can initialize an empty D1 database:
 * 1. `PRAGMA defer_foreign_keys = true;` so row inserts don't fail on FK order
 *    within D1's import transaction (validated when the transaction commits).
 * 2. All `CREATE TABLE` statements before any `INSERT` (prevents `no such table`
 *    when a table references another created in a later migration).
 * 3. All `INSERT` / data statements.
 * 4. All `CREATE INDEX`, `CREATE VIEW`, and `CREATE TRIGGER` statements last so
 *    triggers do not fire during bulk data load.
 */
export function orderStatementsForD1FullImport(sql) {
	const statements = splitSqlStatements(sql);
	if (statements.length === 0) return "";

	const createTables = [];
	const dataStatements = [];
	const postDataSchema = [];
	let hasDeferForeignKeys = false;

	for (const statement of statements) {
		if (/^PRAGMA\s+defer_foreign_keys\s*=/i.test(statement)) {
			hasDeferForeignKeys = true;
			continue;
		}
		if (/^CREATE\s+(?:(?:TEMP|TEMPORARY)\s+)?TABLE\b/i.test(statement)) {
			createTables.push(statement);
			continue;
		}
		if (/^(?:INSERT|REPLACE|UPDATE|DELETE)\b/i.test(statement)) {
			dataStatements.push(statement);
			continue;
		}
		postDataSchema.push(statement);
	}

	const ordered = [];
	if (createTables.length > 0 || dataStatements.length > 0 || postDataSchema.length > 0 || hasDeferForeignKeys) {
		ordered.push("PRAGMA defer_foreign_keys = true;");
	}
	ordered.push(...createTables, ...dataStatements, ...postDataSchema);
	return `${ordered.join("\n")}\n`;
}

export function keepInsertStatementsOnly(sql) {
	const excludedTables = new Set([
		"_emdash_migrations",
		"_emdash_migrations_lock",
		...PRESERVED_REMOTE_TABLES,
	]);
	return splitSqlStatements(sql)
		.filter((statement) => {
			const match = statement.match(/^INSERT\s+INTO\s+("?)([A-Za-z0-9_]+)\1\s*(?:VALUES\s*\(([\s\S]*))?/i);
			if (!match) return false;
			if (excludedTables.has(match[2])) return false;
			const rowRule = PRESERVED_REMOTE_ROWS.find((rule) => rule.table === match[2]);
			return !(rowRule && match[3] !== undefined && rowRule.matchesInsert(match[3]));
		})
		.join("\n");
}

function isWordChar(char) {
	return char !== undefined && /[A-Za-z0-9_]/.test(char);
}

export function splitSqlStatements(sql) {
	const statements = [];
	let current = "";
	let inSingleQuote = false;
	let inDoubleQuote = false;
	let inBacktick = false;
	let inBracket = false;
	let inLineComment = false;
	let inBlockComment = false;

	let leadingWords = [];
	let isCreateTrigger = false;
	let inTriggerBody = false;
	let triggerCaseDepth = 0;
	let triggerEnded = false;
	let wordBuffer = "";

	function flushWord() {
		if (!wordBuffer) return;
		const upper = wordBuffer.toUpperCase();
		wordBuffer = "";

		if (leadingWords.length < 3) {
			leadingWords.push(upper);
			if (
				(leadingWords.length === 2 && leadingWords[0] === "CREATE" && leadingWords[1] === "TRIGGER") ||
				(leadingWords.length === 3 &&
					leadingWords[0] === "CREATE" &&
					(leadingWords[1] === "TEMP" || leadingWords[1] === "TEMPORARY") &&
					leadingWords[2] === "TRIGGER")
			) {
				isCreateTrigger = true;
			}
		}

		if (isCreateTrigger) {
			if (!inTriggerBody && upper === "BEGIN") {
				inTriggerBody = true;
				triggerCaseDepth = 0;
				triggerEnded = false;
			} else if (inTriggerBody && !triggerEnded) {
				if (upper === "CASE") {
					triggerCaseDepth += 1;
				} else if (upper === "END") {
					if (triggerCaseDepth > 0) {
						triggerCaseDepth -= 1;
					} else {
						triggerEnded = true;
					}
				}
			}
		}
	}

	function resetStatementState() {
		current = "";
		leadingWords = [];
		isCreateTrigger = false;
		inTriggerBody = false;
		triggerCaseDepth = 0;
		triggerEnded = false;
		wordBuffer = "";
	}

	for (let i = 0; i < sql.length; i += 1) {
		const char = sql[i];
		const next = sql[i + 1];
		current += char;

		if (inLineComment) {
			if (char === "\n") {
				inLineComment = false;
			}
			continue;
		}

		if (inBlockComment) {
			if (char === "*" && next === "/") {
				current += next;
				i += 1;
				inBlockComment = false;
			}
			continue;
		}

		if (inSingleQuote) {
			if (char === "'" && next === "'") {
				current += next;
				i += 1;
				continue;
			}
			if (char === "'") {
				inSingleQuote = false;
			}
			continue;
		}

		if (inDoubleQuote) {
			if (char === '"' && next === '"') {
				current += next;
				i += 1;
				continue;
			}
			if (char === '"') {
				inDoubleQuote = false;
			}
			continue;
		}

		if (inBacktick) {
			if (char === "`" && next === "`") {
				current += next;
				i += 1;
				continue;
			}
			if (char === "`") {
				inBacktick = false;
			}
			continue;
		}

		if (inBracket) {
			if (char === "]") {
				inBracket = false;
			}
			continue;
		}

		if (char === "-" && next === "-") {
			flushWord();
			current += next;
			i += 1;
			inLineComment = true;
			continue;
		}

		if (char === "/" && next === "*") {
			flushWord();
			current += next;
			i += 1;
			inBlockComment = true;
			continue;
		}

		if (char === "'") {
			flushWord();
			inSingleQuote = true;
			continue;
		}

		if (char === '"') {
			flushWord();
			inDoubleQuote = true;
			continue;
		}

		if (char === "`") {
			flushWord();
			inBacktick = true;
			continue;
		}

		if (char === "[") {
			flushWord();
			inBracket = true;
			continue;
		}

		if (isWordChar(char)) {
			wordBuffer += char;
			continue;
		}

		flushWord();

		if (char === ";" && (!inTriggerBody || triggerEnded)) {
			const trimmed = current.trim();
			if (trimmed) {
				statements.push(trimmed);
			}
			resetStatementState();
		}
	}

	flushWord();
	const trailing = current.trim();
	if (trailing) {
		statements.push(trailing);
	}

	return statements;
}

export function chunkSqlStatements(statements, maxBatchChars = 4000, maxBatchStatements = 20) {
	const batches = [];
	let currentBatch = [];
	let currentLength = 0;

	for (const statement of statements) {
		const normalized = statement.endsWith(";") ? statement : `${statement};`;
		const nextLength = currentLength + normalized.length + (currentBatch.length > 0 ? 1 : 0);
		const wouldOverflow =
			currentBatch.length >= maxBatchStatements ||
			(currentBatch.length > 0 && nextLength > maxBatchChars);

		if (wouldOverflow) {
			batches.push(currentBatch.join("\n"));
			currentBatch = [normalized];
			currentLength = normalized.length;
			continue;
		}

		currentBatch.push(normalized);
		currentLength = nextLength;
	}

	if (currentBatch.length > 0) {
		batches.push(currentBatch.join("\n"));
	}

	return batches;
}

export function isDuplicateConstraintError(errorLike) {
	const message =
		errorLike instanceof Error
			? `${errorLike.message}\n${errorLike.stderr ?? ""}\n${errorLike.stdout ?? ""}`
			: String(errorLike);

	return (
		message.includes("UNIQUE constraint failed") ||
		message.includes("SQLITE_CONSTRAINT_PRIMARYKEY") ||
		message.includes("SQLITE_CONSTRAINT_UNIQUE")
	);
}

function splitTopLevelCommaSeparated(input) {
	const parts = [];
	let current = "";
	let depth = 0;
	let inSingleQuote = false;
	let inDoubleQuote = false;

	for (let i = 0; i < input.length; i += 1) {
		const char = input[i];
		const next = input[i + 1];

		current += char;

		if (inSingleQuote) {
			if (char === "'" && next === "'") {
				current += next;
				i += 1;
				continue;
			}
			if (char === "'") inSingleQuote = false;
			continue;
		}

		if (inDoubleQuote) {
			if (char === "\"") inDoubleQuote = false;
			continue;
		}

		if (char === "'") {
			inSingleQuote = true;
			continue;
		}

		if (char === "\"") {
			inDoubleQuote = true;
			continue;
		}

		if (char === "(") {
			depth += 1;
			continue;
		}

		if (char === ")") {
			depth -= 1;
			continue;
		}

		if (char === "," && depth === 0) {
			parts.push(current.slice(0, -1).trim());
			current = "";
		}
	}

	if (current.trim()) {
		parts.push(current.trim());
	}

	return parts;
}

function isColumnDefinition(part) {
	return /^"[^"]+"\s+/u.test(part) || /^[A-Za-z_][A-Za-z0-9_]*\s+/u.test(part);
}

function getColumnNameFromDefinition(part) {
	const quoted = part.match(/^"([^"]+)"/u);
	if (quoted) return quoted[1];
	const bare = part.match(/^([A-Za-z_][A-Za-z0-9_]*)/u);
	return bare ? bare[1] : null;
}

function parseCreateTableSql(createSql) {
	const match = createSql.match(/CREATE TABLE(?: IF NOT EXISTS)?\s+"?([^"( ]+)"?\s*\(([\s\S]+)\)$/u);
	if (!match) return null;
	const [, tableName, body] = match;
	const parts = splitTopLevelCommaSeparated(body);
	const columnDefinitions = parts.filter(isColumnDefinition);
	const columns = new Map();

	for (const definition of columnDefinitions) {
		const name = getColumnNameFromDefinition(definition);
		if (name) columns.set(name, definition);
	}

	return {
		tableName,
		createSql: `${createSql};`,
		columns,
	};
}

export function getAdditiveSchemaSyncPlan(localDbPath, remoteBackupSql) {
	const localDb = new Database(localDbPath, { readonly: true });
	try {
		const localRows = getUserTableRows(localDb);
		const localTables = new Map();

		for (const row of localRows) {
			const parsed = parseCreateTableSql(row.sql);
			if (parsed) {
				localTables.set(parsed.tableName, parsed);
			}
		}

		const remoteTables = new Map();
		for (const statement of splitSqlStatements(remoteBackupSql)) {
			if (!statement.startsWith("CREATE TABLE IF NOT EXISTS")) continue;
			const parsed = parseCreateTableSql(statement.replace(/;$/, ""));
			if (parsed) {
				remoteTables.set(parsed.tableName, parsed);
			}
		}

		const statements = [];

		for (const [tableName, localTable] of localTables) {
			const remoteTable = remoteTables.get(tableName);

			if (!remoteTable) {
				statements.push(localTable.createSql);
				continue;
			}

			for (const [columnName, definition] of localTable.columns) {
				if (!remoteTable.columns.has(columnName)) {
					statements.push(`ALTER TABLE "${tableName}" ADD COLUMN ${definition};`);
				}
			}
		}

		return {
			statements,
			sql: statements.join("\n"),
		};
	} finally {
		localDb.close();
	}
}

export function stripJsonComments(jsonc) {
	let result = "";
	let inString = false;
	let inLineComment = false;
	let inBlockComment = false;
	let escaping = false;

	for (let i = 0; i < jsonc.length; i += 1) {
		const current = jsonc[i];
		const next = jsonc[i + 1];

		if (inLineComment) {
			if (current === "\n") {
				inLineComment = false;
				result += current;
			}
			continue;
		}

		if (inBlockComment) {
			if (current === "*" && next === "/") {
				inBlockComment = false;
				i += 1;
			}
			continue;
		}

		if (inString) {
			result += current;
			if (escaping) {
				escaping = false;
			} else if (current === "\\") {
				escaping = true;
			} else if (current === "\"") {
				inString = false;
			}
			continue;
		}

		if (current === "\"") {
			inString = true;
			result += current;
			continue;
		}

		if (current === "/" && next === "/") {
			inLineComment = true;
			i += 1;
			continue;
		}

		if (current === "/" && next === "*") {
			inBlockComment = true;
			i += 1;
			continue;
		}

		result += current;
	}

	return result.replace(/,\s*([}\]])/g, "$1");
}

export function parseWranglerConfig(jsonc) {
	return JSON.parse(stripJsonComments(jsonc));
}

export function getD1DatabaseNameFromConfig(config) {
	const firstDatabase = config?.d1_databases?.[0];
	if (!firstDatabase?.database_name) {
		throw new Error("No d1_databases[0].database_name found in Wrangler config");
	}
	return firstDatabase.database_name;
}

export async function getD1DatabaseNameFromConfigFile(configPath) {
	const configText = await readFile(configPath, "utf8");
	return getD1DatabaseNameFromConfig(parseWranglerConfig(configText));
}

function getUserTableRows(database) {
	return database
		.prepare(
			`
				SELECT name, sql
				FROM sqlite_master
				WHERE type = 'table'
				ORDER BY name
			`,
		)
		.all()
		.filter((row) => typeof row.name === "string")
		.filter((row) => !row.name.startsWith("sqlite_"))
		.filter((row) => !row.name.startsWith("_emdash_fts_"))
		.filter((row) => !(typeof row.sql === "string" && row.sql.startsWith("CREATE VIRTUAL TABLE")));
}

function topologicallySortTables(tables, dependencyMap) {
	const sorted = [];
	const visited = new Set();
	const visiting = new Set();

	function visit(table) {
		if (visited.has(table)) return;
		if (visiting.has(table)) return;
		visiting.add(table);

		for (const dependency of dependencyMap.get(table) ?? []) {
			if (tables.includes(dependency)) {
				visit(dependency);
			}
		}

		visiting.delete(table);
		visited.add(table);
		sorted.push(table);
	}

	for (const table of tables) {
		visit(table);
	}

	return sorted.reverse();
}

export function buildResetSqlFromSchema(tables, dependencyMap) {
	const orderedTables = topologicallySortTables(tables, dependencyMap);
	return orderedTables
		.map((table) => {
			const rowRule = PRESERVED_REMOTE_ROWS.find((rule) => rule.table === table);
			return rowRule ? `DELETE FROM "${table}" WHERE NOT (${rowRule.where});` : `DELETE FROM "${table}";`;
		})
		.join("\n");
}

export function getResetPlanFromSqliteDatabase(databasePath) {
	const db = new Database(databasePath, { readonly: true });
	try {
		const excludedTables = new Set([
			"_emdash_migrations",
			"_emdash_migrations_lock",
			...PRESERVED_REMOTE_TABLES,
		]);
		const tables = getUserTableRows(db)
			.map((row) => row.name)
			.filter((name) => !excludedTables.has(name));

		const dependencyMap = new Map();
		for (const table of tables) {
			const foreignKeys = db.prepare(`PRAGMA foreign_key_list("${table.replaceAll('"', '""')}")`).all();
			dependencyMap.set(
				table,
				foreignKeys
					.map((row) => row.table)
					.filter((dependency) => typeof dependency === "string" && dependency.length > 0),
			);
		}

		return {
			tables,
			dependencyMap,
			sql: buildResetSqlFromSchema(tables, dependencyMap),
		};
	} finally {
		db.close();
	}
}

export function getBackupTableNamesFromSqliteDatabase(databasePath) {
	const db = new Database(databasePath, { readonly: true });
	try {
		return getUserTableRows(db).map((row) => row.name);
	} finally {
		db.close();
	}
}

export function buildAdminAccessResetSql(existingTables = ADMIN_ACCESS_RESET_TABLES) {
	const existingTableSet = new Set(existingTables);
	const statements = ADMIN_ACCESS_RESET_TABLES.filter((table) => existingTableSet.has(table)).map(
		(table) => `DELETE FROM "${table}";`,
	);

	for (const optionName of ADMIN_ACCESS_RESET_OPTION_NAMES) {
		statements.push(`DELETE FROM "options" WHERE "name" = '${optionName}';`);
	}

	statements.push(
		`INSERT INTO "options" ("name", "value") VALUES ('emdash:setup_complete', 'false') ON CONFLICT("name") DO UPDATE SET "value" = excluded."value";`,
	);

	return statements.join("\n");
}

export function getAdminAccessResetPlanFromSqliteDatabase(databasePath) {
	const db = new Database(databasePath, { readonly: true });
	try {
		const existingTables = new Set(getUserTableRows(db).map((row) => row.name));
		const tables = ADMIN_ACCESS_RESET_TABLES.filter((table) => existingTables.has(table));

		return {
			tables,
			optionNames: [...ADMIN_ACCESS_RESET_OPTION_NAMES],
			sql: buildAdminAccessResetSql(tables),
		};
	} finally {
		db.close();
	}
}
