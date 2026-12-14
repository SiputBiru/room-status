import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getDb: vi.fn(),
	notifyRoomStatusSafely: vi.fn(),
	notifyRoomStatus: vi.fn(),
	notifyBroadcast: vi.fn(),
	startInterview: vi.fn(),
	markInterviewerBreak: vi.fn(),
	resetInterviewer: vi.fn(),
	removeInterviewer: vi.fn(),
}));

vi.mock("~/lib/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("~/lib/server/notify.server", () => ({
	notifyRoomStatusSafely: mocks.notifyRoomStatusSafely,
	notifyRoomStatus: mocks.notifyRoomStatus,
	notifyBroadcast: mocks.notifyBroadcast,
}));
vi.mock("~/lib/server/util.server", () => ({
	startInterview: mocks.startInterview,
	markInterviewerBreak: mocks.markInterviewerBreak,
	resetInterviewer: mocks.resetInterviewer,
	removeInterviewer: mocks.removeInterviewer,
}));

import { TIME, computeTimeLeft } from "~/routes/room.$id";

const ANCHOR = 1_700_000_000_000;

function elapsedSeconds(seconds: number): number {
	return ANCHOR + seconds * 1_000;
}

describe("interview countdown derived from the start anchor", () => {
	it("shows the full window when no interview has started", () => {
		// Arrange + Act + Assert
		expect(computeTimeLeft(null)).toBe(TIME);
	});

	it("shows the full window at the anchor", () => {
		// Arrange + Act + Assert
		expect(computeTimeLeft(ANCHOR, ANCHOR)).toBe(TIME);
	});

	it("recomputes from the anchor rather than counting ticks", () => {
		// Arrange: ten minutes have elapsed, but a throttled tab delivered far
		// fewer interval ticks than that.
		// Act
		const remaining = computeTimeLeft(ANCHOR, elapsedSeconds(600));

		// Assert: the value is a function of elapsed time, not tick count.
		expect(remaining).toBe(TIME - 600);
		expect(computeTimeLeft(ANCHOR, elapsedSeconds(600))).toBe(remaining);
	});

	it("matches the monitoring board for the same anchor", () => {
		// Arrange: the board renders Math.floor(elapsed/60)/seconds from the row.
		const now = elapsedSeconds(247);

		// Act
		const elapsed = Math.floor((now - ANCHOR) / 1000);

		// Assert
		expect(computeTimeLeft(ANCHOR, now)).toBe(TIME - elapsed);
		expect(elapsed).toBe(247);
	});

	it("goes negative past the window so overtime stays visible", () => {
		// Arrange + Act
		const remaining = computeTimeLeft(ANCHOR, elapsedSeconds(TIME + 60));

		// Assert
		expect(remaining).toBe(-60);
	});
});

describe("interview countdown wiring", () => {
	const source = readFileSync(
		fileURLToPath(new URL("../../app/routes/room.$id.tsx", import.meta.url)),
		"utf8",
	);

	it("ticks from the anchor instead of decrementing state", () => {
		// Arrange + Act + Assert
		expect(source).toContain("setTimeLeft(computeTimeLeft(startedAt))");
		expect(source).not.toContain("setTimeLeft((prev) => prev - 1)");
	});

	it("arms the unload guard only while an interview is active", () => {
		// Arrange: the guard effect is the only one keyed on isInterviewActive
		// alone; the ticker also depends on the start anchor.
		// Act + Assert
		expect(source).toContain("window.addEventListener(\"beforeunload\"");
		expect(source).toContain("}, [isInterviewActive]);");
		expect(source).not.toContain("}, []);");
	});
});
