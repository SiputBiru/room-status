import { eq } from "drizzle-orm";
import { House, Monitor } from "lucide-react";
import { useEffect } from "react";
import {
	type ActionFunctionArgs,
	type MetaFunction,
	redirect,
	useActionData,
	useNavigate,
} from "react-router";
import { NavLinks } from "~/components/nav-links";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "~/components/ui/select";
import { INTERVIEWERS } from "~/lib/data/interviewer";
import { ROOMS, type RoomId, isKnownRoom } from "~/lib/data/rooms";
import { getDb } from "~/lib/db/client";
import { interviewers } from "~/lib/db/schema";
import { notifyRoomStatusSafely } from "~/lib/server/notify.server";
import { registerInterviewer } from "~/lib/server/util.server";
import { getStoredInterviewerId } from "~/lib/utils";

const INTERVIEWER_ID_PATTERN = /^[a-z0-9-]{1,64}$/;
const MAX_NAME_CHARS = 100;
const INVALID_REGISTRATION =
	"Data pendaftaran tidak valid. Pilih nama dan ruangan kembali.";

interface Registration {
	id: string;
	name: string;
	room: RoomId;
}

// Validates the submitted selection instead of trusting the client. The roster
// stays presentation data: ids only have to be well-formed slugs, so the same
// validation still accepts ids that are not in the committed list.
export function readRegistration(form: FormData): Registration | null {
	const raw = form.get("name");
	if (typeof raw !== "string") return null;

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}

	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return null;
	}

	const { id, name } = parsed as Record<string, unknown>;
	if (typeof id !== "string" || !INTERVIEWER_ID_PATTERN.test(id)) return null;
	if (typeof name !== "string") return null;

	const trimmedName = name.trim();
	if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_CHARS) {
		return null;
	}

	const room = form.get("room");
	if (!isKnownRoom(room)) return null;

	return { id, name: trimmedName, room };
}

export const meta: MetaFunction = () => {
	return [
		{ title: "Interviewer" },
		{ name: "description", content: "Interviewer" },
	];
};

export default function RoomPage() {
	const navigate = useNavigate();
	const actionData = useActionData<{ formError?: string }>();

	// Already registered (and not on break/quit)? Go straight back to the room.
	useEffect(() => {
		const id = getStoredInterviewerId();
		if (id) navigate(`/room/${id}`, { replace: true });
	}, [navigate]);

	return (
		<div className="min-h-[90vh] flex justify-center items-center">
			<NavLinks
				className="fixed top-4 left-4 z-20"
				items={[
					{ to: "/", label: "Home", icon: House },
					{ to: "/room", label: "Monitoring", icon: Monitor },
				]}
			/>
			<main className="mx-auto w-[min(60%,360px)] p-6 border rounded-[1rem] bg-white">
				<h1 className="text-center font-semibold text-2xl mt-2 text-slate-800">
					Register
				</h1>
				<form method="POST" className="flex flex-col gap-4 mt-8">
					<Label>
						<span className="block mb-2">Nama Lengkap</span>
						<Select name="name" required>
							<SelectTrigger className="w-full">
								<SelectValue
									className="text-slate-600"
									placeholder="Pilih Nama"
								/>
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									<SelectLabel>Nama Lengkap</SelectLabel>
									{INTERVIEWERS.map((interviewer) => (
										<SelectItem
											key={interviewer.id}
											value={JSON.stringify({
												id: interviewer.id,
												name: interviewer.name,
											})}
										>
											{interviewer.name}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Label>
					<Label>
						<span className="block mb-2">Ruangan</span>
						<Select name="room" required>
							<SelectTrigger className="w-full">
								<SelectValue
									className="text-slate-600"
									placeholder="Pilih Ruangan"
								/>
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									<SelectLabel>Ruangan</SelectLabel>
									{ROOMS.map((room) => (
										<SelectItem key={room.id} value={room.id}>
											{room.label}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Label>

					<hr className="w-[60%] my-2 mx-auto h-[1px] bg-slate-600" />

					{actionData?.formError !== undefined && (
						<p role="alert" className="text-sm font-medium text-red-600">
							{actionData.formError}
						</p>
					)}

					<Button type="submit" className="font-bold">
						SUBMIT
					</Button>
				</form>
			</main>
		</div>
	);
}

export async function action(args: ActionFunctionArgs) {
	const form = await args.request.formData();
	const registration = readRegistration(form);

	// Invalid input is reported in the page, not as a thrown 4xx: a 4xx from a
	// navigation action renders the error boundary and discards the form.
	if (registration === null) {
		return { formError: INVALID_REGISTRATION };
	}

	const db = getDb();
	const { id, name, room } = registration;

	// Already registered: keep the existing session and its revision untouched.
	const interviewer = await db
		.select()
		.from(interviewers)
		.where(eq(interviewers.id, id));

	if (interviewer.length > 0) return redirect(`/room/${id}`);

	// The insert and revision bump commit in one transaction. The redirect is
	// based on that committed write, so a failed fanout cannot undo registration.
	const revision = await registerInterviewer({ id, name, room }, db);

	await notifyRoomStatusSafely({
		route: "register._index:register",
		revision,
		db,
	});

	return redirect(`/room/${id}`);
}
