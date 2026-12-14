import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { ActionFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_INTERVIEWEE_CHARS } from "~/routes/room.$id";
import { fetchRevisionedSnapshot } from "~/lib/server/util.server";

const mocks = vi.hoisted(() => {
	const sseBroadcast =
		vi.fn<(roomId: string, payload: string) => Promise<void>>();
	const dbRef: { current: unknown } = { current: null };
	return { sseBroadcast, dbRef };
});

vi.mock("~/lib/db/client", () => ({
	getDb: () => mocks.dbRef.current,
}));
vi.mock("~/lib/platform", () => ({ env: {} }));
vi.mock("~/lib/server/sse.server", () => ({
	broadcastToRoom: mocks.sseBroadcast,
}));

import { action as register } from "~/routes/register._index";
import { action as room } from "~/routes/room.$id";

const MIGRATIONS_FOLDER = fileURLToPath(
	new URL("../../app/lib/db/drizzle", import.meta.url),
);

const ROOM = "lpy-4";
const INTERVIEWER_ID = "alpha";

type SqliteDb = BetterSQLite3Database;

function createDatabase() {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite);
	migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	return { sqlite, db };
}

function registrationForm(
	payload: { id?: unknown; name?: unknown } | string,
	room: unknown = ROOM,
): FormData {
	const form = new FormData();
	form.set(
		"name",
		typeof payload === "string" ? payload : JSON.stringify(payload),
	);
	if (room !== null) form.set("room", room as string);
	return form;
}

function callRegister(form: FormData): Promise<unknown> {
	return register({
		request: new Request("http://localhost/register", {
			method: "POST",
			body: form,
		}),
		params: {},
	} as unknown as ActionFunctionArgs);
}

function roomForm(action: string, interviewee?: string): FormData {
	const form = new FormData();
	form.set("_action", action);
	if (interviewee !== undefined) form.set("interviewee", interviewee);
	return form;
}

function callRoom(form: FormData, id = INTERVIEWER_ID): Promise<unknown> {
	return room({
		request: new Request(`http://localhost/room/${id}`, {
			method: "POST",
			body: form,
		}),
		params: { id },
	} as unknown as ActionFunctionArgs);
}

describe("register action validation", () => {
	let sqlite: Database.Database;
	let db: SqliteDb;

	beforeEach(() => {
		const created = createDatabase();
		sqlite = created.sqlite;
		db = created.db;
		mocks.dbRef.current = db;
		mocks.sseBroadcast.mockReset();
	});

	afterEach(() => {
		sqlite.close();
	});

	const invalidPayloads: Array<{ label: string; form: () => FormData }> = [
		{ label: "malformed JSON", form: () => registrationForm("not-json") },
		{
			label: "a non-object payload",
			form: () => registrationForm(JSON.stringify(["alpha", "Alpha"])),
		},
		{
			label: "an id that is not a slug",
			form: () => registrationForm({ id: "../admin", name: "Alpha" }),
		},
		{
			label: "a missing name",
			form: () => registrationForm({ id: INTERVIEWER_ID }),
		},
		{
			label: "a whitespace-only name",
			form: () => registrationForm({ id: INTERVIEWER_ID, name: "   " }),
		},
		{
			label: "an unknown room",
			form: () => registrationForm({ id: INTERVIEWER_ID, name: "Alpha" }, "attic-9"),
		},
		{
			label: "a missing room",
			form: () =>
				registrationForm({ id: INTERVIEWER_ID, name: "Alpha" }, null),
		},
	];

	for (const subject of invalidPayloads) {
		it(`reports a form error for ${subject.label} instead of throwing`, async () => {
			// Arrange
			const before = await fetchRevisionedSnapshot("0", db);

			// Act
			const result = await callRegister(subject.form());

			// Assert: the page gets a message, no row is written, no revision moves.
			expect(result).toEqual({
				formError:
					"Data pendaftaran tidak valid. Pilih nama dan ruangan kembali.",
			});
			const after = await fetchRevisionedSnapshot("0", db);
			expect(after.revision).toBe(before.revision);
			expect(after.interviewersByRoom).toEqual({});
			expect(mocks.sseBroadcast).not.toHaveBeenCalled();
		});
	}

	it("accepts a well-formed registration and trims the name", async () => {
		// Arrange
		const form = registrationForm({
			id: INTERVIEWER_ID,
			name: "  Alpha  ",
		});

		// Act
		const result = await callRegister(form);

		// Assert
		expect(result).toBeInstanceOf(Response);
		expect((result as Response).status).toBe(302);
		const snapshot = await fetchRevisionedSnapshot("0", db);
		expect(snapshot.revision).toBe(1);
		expect(snapshot.interviewersByRoom[ROOM]?.[0]).toMatchObject({
			id: INTERVIEWER_ID,
			name: "Alpha",
			room: ROOM,
			status: "idle",
		});
	});
});

describe("interview start validation", () => {
	let sqlite: Database.Database;
	let db: SqliteDb;

	beforeEach(async () => {
		const created = createDatabase();
		sqlite = created.sqlite;
		db = created.db;
		mocks.dbRef.current = db;
		mocks.sseBroadcast.mockReset();
		await callRegister(
			registrationForm({ id: INTERVIEWER_ID, name: "Alpha" }),
		);
		mocks.sseBroadcast.mockClear();
	});

	afterEach(() => {
		sqlite.close();
	});

	const invalidInputs: Array<{ label: string; form: () => FormData }> = [
		{ label: "a blank name", form: () => roomForm("update", "") },
		{ label: "a whitespace-only name", form: () => roomForm("update", "   ") },
		{
			label: "an oversized name",
			form: () => roomForm("update", "a".repeat(MAX_INTERVIEWEE_CHARS + 1)),
		},
	];

	for (const subject of invalidInputs) {
		it(`rejects ${subject.label} without touching the session`, async () => {
			// Arrange
			const before = await fetchRevisionedSnapshot("0", db);

			// Act
			const result = await callRoom(subject.form());

			// Assert
			expect(result).toEqual({ error: expect.any(String) });
			const after = await fetchRevisionedSnapshot("0", db);
			expect(after.revision).toBe(before.revision);
			expect(after.interviewersByRoom[ROOM]?.[0]).toMatchObject({
				status: "idle",
				interviewee: null,
				interview_started_at: null,
			});
			expect(mocks.sseBroadcast).not.toHaveBeenCalled();
		});
	}

	it("rejects a submission with no interviewee field at all", async () => {
		// Arrange: the previous client cast only looked correct for well-formed forms.
		const form = new FormData();
		form.set("_action", "update");

		// Act
		const result = await callRoom(form);

		// Assert
		expect(result).toEqual({ error: expect.any(String) });
		const snapshot = await fetchRevisionedSnapshot("0", db);
		expect(snapshot.interviewersByRoom[ROOM]?.[0]?.status).toBe("idle");
	});

	it("stores a trimmed participant name and starts the session", async () => {
		// Act
		const result = await callRoom(roomForm("update", "  Participant  "));

		// Assert
		expect(result).toEqual({ id: INTERVIEWER_ID });
		const snapshot = await fetchRevisionedSnapshot("0", db);
		expect(snapshot.interviewersByRoom[ROOM]?.[0]).toMatchObject({
			status: "interviewing",
			interviewee: "Participant",
			interview_started_at: expect.any(Number),
			break_started_at: null,
		});
	});
});
