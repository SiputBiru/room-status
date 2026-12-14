// Single source of truth for rooms. The register UI renders this list and the
// register action validates against it, so the two cannot drift apart.
export const ROOMS = [
	{ id: "lpy-4", label: "LPY - 4" },
	{ id: "lkj-3", label: "LKJ - 3" },
	{ id: "lerp-1", label: "LERP - 1" },
	{ id: "lig-1", label: "LIG - 1" },
] as const;

export type Room = (typeof ROOMS)[number];
export type RoomId = Room["id"];

export function isKnownRoom(value: unknown): value is RoomId {
	return (
		typeof value === "string" && ROOMS.some((room) => room.id === value)
	);
}
