import type { LinksFunction } from "react-router";
import {
	Link,
	Links,
	Meta,
	Outlet,
	Scripts,
	ScrollRestoration,
	isRouteErrorResponse,
	useRouteError,
} from "react-router";
import "@fontsource/inter/300.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";

import "./tailwind.css";

export const links: LinksFunction = () => [
	{ rel: "preconnect", href: "https://fonts.googleapis.com" },
	{
		rel: "preconnect",
		href: "https://fonts.gstatic.com",
		crossOrigin: "anonymous",
	},
];

export function Layout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<Meta />
				<Links />
			</head>
			<body className="bg-slate-200/40 h-screen">
				{children}
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

export default function App() {
	return <Outlet />;
}

// Route-level failure surface. Without this, a thrown loader/action error fell
// through to React Router's framework default page.
export function ErrorBoundary() {
	const error = useRouteError();
	const isNotFound = isRouteErrorResponse(error) && error.status === 404;

	return (
		<main className="flex min-h-screen items-center justify-center bg-slate-200/40 px-6">
			<div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
				<p className="text-sm font-semibold text-slate-500">
					{isRouteErrorResponse(error) ? error.status : "Error"}
				</p>
				<h1 className="mt-2 text-2xl font-bold text-slate-800">
					{isNotFound ? "Halaman tidak ditemukan" : "Terjadi kesalahan"}
				</h1>
				<p className="mt-3 text-slate-600">
					Coba muat ulang halaman, atau kembali ke beranda.
				</p>
				<Link
					to="/"
					className="mt-6 inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
				>
					Kembali ke beranda
				</Link>
			</div>
		</main>
	);
}
