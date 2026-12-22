import CallerView from "./features/caller/CallerView.jsx";
import SalesView from "./features/sales/SalesView.jsx";

function getPathname() {
  if (typeof window === "undefined") return "/";
  const trimmed = window.location.pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export default function App() {
  const pathname = getPathname();

  if (pathname === "/caller") {
    return <CallerView />;
  }

  if (pathname === "/sales") {
    return <SalesView />;
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-6 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h1 className="text-sm font-semibold tracking-tight">Sales Call System</h1>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Select a route to open in its own page:
        </p>
        <div className="mt-4 flex flex-col gap-2.5">
          <a
            href="/caller"
            className="rounded-lg border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            Customer Caller (<span className="font-mono text-xs">/caller</span>)
          </a>
          <a
            href="/sales"
            className="rounded-lg border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            Salesperson Console (<span className="font-mono text-xs">/sales</span>)
          </a>
        </div>
      </div>
    </main>
  );
}
