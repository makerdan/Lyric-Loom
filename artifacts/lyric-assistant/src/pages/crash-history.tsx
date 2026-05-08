import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { AlertTriangle, Loader2, ShieldAlert, RefreshCw } from "lucide-react";

interface CrashEntry {
  timestamp: string;
  command: string;
  reason: string;
  uptimeSeconds: number;
  backoffSeconds: number;
  crashCount: number;
}

interface CrashLogResponse {
  entries: CrashEntry[];
  total: number;
}

function formatTs(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}

export default function CrashHistoryPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<CrashLogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<"forbidden" | "server" | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorKind(null);
      try {
        const token = await getToken();
        const res = await fetch("/api/crash-log", {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        if (cancelled) return;

        if (res.status === 403 || res.status === 401) {
          setErrorKind("forbidden");
          setLoading(false);
          return;
        }
        if (!res.ok) {
          setErrorKind("server");
          setLoading(false);
          return;
        }
        const json = (await res.json()) as CrashLogResponse;
        if (!cancelled) {
          setData(json);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setErrorKind("server");
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [getToken, refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin" style={{ color: "hsl(250 100% 65%)" }} size={28} />
      </div>
    );
  }

  if (errorKind === "forbidden") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <ShieldAlert size={40} style={{ color: "hsl(0 84% 60%)" }} />
        <h2 className="text-xl font-bold" style={{ color: "hsl(0 0% 92%)" }}>
          Admin access required
        </h2>
        <p className="text-sm max-w-sm" style={{ color: "hsl(240 5% 55%)" }}>
          This page is restricted to users listed in{" "}
          <code
            className="font-mono text-xs px-1 py-0.5 rounded"
            style={{ background: "hsl(240 10% 14%)" }}
          >
            ADMIN_USER_IDS
          </code>
          .
        </p>
      </div>
    );
  }

  if (errorKind === "server") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <AlertTriangle size={40} style={{ color: "hsl(38 95% 55%)" }} />
        <h2 className="text-xl font-bold" style={{ color: "hsl(0 0% 92%)" }}>
          Failed to load crash log
        </h2>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors"
          style={{ background: "hsl(240 10% 14%)", color: "hsl(0 0% 85%)" }}
        >
          <RefreshCw size={14} />
          Retry
        </button>
      </div>
    );
  }

  const entries = data?.entries ?? [];
  const total = data?.total ?? 0;

  return (
    <div
      className="max-w-5xl mx-auto px-4 py-8"
      style={{ color: "hsl(0 0% 92%)" }}
    >
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <AlertTriangle size={22} style={{ color: "hsl(38 95% 55%)" }} />
            Crash History
          </h1>
          <p className="text-sm mt-1" style={{ color: "hsl(240 5% 55%)" }}>
            {entries.length === 0
              ? "No crashes recorded."
              : `Showing ${entries.length} of ${total} total crash${total === 1 ? "" : "es"} (newest first)`}
          </p>
        </div>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors"
          style={{ background: "hsl(240 10% 14%)", color: "hsl(0 0% 75%)" }}
          title="Refresh"
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      {entries.length === 0 ? (
        <div
          className="rounded-lg border p-12 text-center"
          style={{ borderColor: "hsl(240 10% 18%)", background: "hsl(240 10% 10%)" }}
        >
          <AlertTriangle size={36} className="mx-auto mb-3" style={{ color: "hsl(240 5% 40%)" }} />
          <p style={{ color: "hsl(240 5% 55%)" }}>No crash events have been logged yet.</p>
        </div>
      ) : (
        <div
          className="rounded-lg border overflow-hidden"
          style={{ borderColor: "hsl(240 10% 18%)" }}
        >
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr style={{ background: "hsl(240 10% 12%)", color: "hsl(240 5% 55%)" }}>
                <th className="px-4 py-2.5 text-left font-medium">#</th>
                <th className="px-4 py-2.5 text-left font-medium">Time</th>
                <th className="px-4 py-2.5 text-left font-medium">Reason</th>
                <th className="px-4 py-2.5 text-left font-medium hidden md:table-cell">Uptime</th>
                <th className="px-4 py-2.5 text-left font-medium hidden md:table-cell">Backoff</th>
                <th className="px-4 py-2.5 text-left font-medium hidden lg:table-cell">Command</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => (
                <tr
                  key={`${entry.timestamp}-${idx}`}
                  style={{
                    borderTop: "1px solid hsl(240 10% 16%)",
                    background: idx % 2 === 0 ? "hsl(240 10% 9%)" : "hsl(240 10% 10.5%)",
                  }}
                >
                  <td
                    className="px-4 py-2.5 font-mono tabular-nums"
                    style={{ color: "hsl(240 5% 45%)" }}
                  >
                    {entry.crashCount}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap" style={{ color: "hsl(0 0% 80%)" }}>
                    {formatTs(entry.timestamp)}
                  </td>
                  <td className="px-4 py-2.5" style={{ color: "hsl(38 95% 65%)" }}>
                    {entry.reason}
                  </td>
                  <td
                    className="px-4 py-2.5 hidden md:table-cell font-mono tabular-nums"
                    style={{ color: "hsl(240 5% 60%)" }}
                  >
                    {formatUptime(entry.uptimeSeconds)}
                  </td>
                  <td
                    className="px-4 py-2.5 hidden md:table-cell font-mono tabular-nums"
                    style={{ color: "hsl(240 5% 60%)" }}
                  >
                    {entry.backoffSeconds}s
                  </td>
                  <td
                    className="px-4 py-2.5 hidden lg:table-cell font-mono text-xs max-w-xs truncate"
                    style={{ color: "hsl(240 5% 50%)" }}
                    title={entry.command}
                  >
                    {entry.command}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
