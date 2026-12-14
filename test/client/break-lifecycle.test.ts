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

import { BREAK_TIME, computeBreakTimeLeft } from "~/routes/room.$id";

const ANCHOR = 1_700_000_000_000;

function elapsedSeconds(seconds: number): number {
	return ANCHOR + seconds * 1_000;
}

describe("break countdown derived from the server anchor", () => {
	it("reads zero when the row has no break anchor", () => {
		// Arrange + Act + Assert
		expect(computeBreakTimeLeft(null)).toBe(0);
	});

	it("starts at the full break window", () => {
		// Arrange + Act + Assert
		expect(computeBreakTimeLeft(ANCHOR, ANCHOR)).toBe(BREAK_TIME);
	});

	it("restores the remaining break after a refresh", () => {
		// Arrange: the break started 30 seconds ago and the page was reloaded.
		// Act
		const remaining = computeBreakTimeLeft(ANCHOR, elapsedSeconds(30));

		// Assert: the countdown resumes instead of restarting or being cancelled.
		expect(remaining).toBe(BREAK_TIME - 30);
	});

	it("clamps an expired break to zero so the auto-reset still fires", () => {
		// Arrange: the anchor is older than the whole break window.
		// Act
		const remaining = computeBreakTimeLeft(
			ANCHOR,
			elapsedSeconds(BREAK_TIME + 60),
		);

		// Assert
		expect(remaining).toBe(0);
	});

	it("never reports more than a full break when the anchor is in the future", () => {
		// Arrange: the server clock is slightly ahead of the browser.
		// Act
		const remaining = computeBreakTimeLeft(ANCHOR, elapsedSeconds(-5));

		// Assert
		expect(remaining).toBe(BREAK_TIME);
	});

	it("never reports a negative value", () => {
		// Arrange + Act + Assert
		expect(computeBreakTimeLeft(ANCHOR, elapsedSeconds(10_000))).toBe(0);
	});
});

describe("break wiring on the interviewer console", () => {
	const source = readFileSync(
		fileURLToPath(new URL("../../app/routes/room.$id.tsx", import.meta.url)),
		"utf8",
	);

	it("derives break time from the row anchor instead of a local countdown", () => {
		// Arrange + Act + Assert
		expect(source).toContain("const breakStartedAt =");
		expect(source).toContain("computeBreakTimeLeft(breakStartedAt)");
		expect(source).not.toContain("setBreakTime((prev) =>");
	});

	it("does not gate the break button on a client-side countdown", () => {
		// Arrange + Act + Assert
		expect(source).not.toContain("breakTime === 0");
		expect(source).toContain("disabled={isInterviewActive}");
	});

	it("only auto-resets a break that has a real server anchor", () => {
		// Arrange + Act + Assert
		expect(source).toContain("if (!isBreak || breakStartedAt === null) return;");
	});
});
