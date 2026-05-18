import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import {
  ShieldX,
  Clock,
  Trash2,
  BarChart2,
  Loader2,
  ShieldAlert,
  RefreshCw,
  Database,
} from "lucide-react";

interface OffenderCleanupLive {
  lastRunAt: string | null;
  lastDeletedCount: number;
  deletedTotal: number;
}

interface OffenderCleanupPassRecord {
  id: number;
  recordedAt: string;
  deletedCount: number;
  durationMs: number;
}

interface OffenderCleanupStatsResponse {
  live: OffenderCleanupLive;
  history: OffenderCleanupPassRecord[];
}

interface PassLogLive {
  lastRunAt: string | null;
  lastDeletedCount: number;
  deletedTotal: number;
}

interface PassLogStatsResponse {
  live: PassLogLive;
  retentionDays: number;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(0);
  return `${m}m ${rem}s`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] p-5 flex flex-col gap-3">
      <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm font-medium">
        <Icon className={`w-4 h-4 ${accent ?? "text-[hsl(250_100%_65%)]"}`} />
        {label}
      </div>
      <div className="text-2xl font-semibold text-white">{value}</div>
      {sub && <div className="text-xs text-[hsl(240_5%_50%)]">{sub}</div>}
    </div>
  );
}

export default function AdminOffenderCleanupHealthPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<OffenderCleanupStatsResponse | null>(null);
  const [passLogData, setPassLogData] = useState<PassLogStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<"forbidden" | "server" | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorKind(null);

    (async () => {
      try {
        const token = await getToken();
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const [offenderRes, passLogRes] = await Promise.all([
          fetch("/api/admin/offender-cleanup/stats", { headers }),
          fetch("/api/admin/offender-pass-log-cleanup/stats", { headers }),
        ]);

        if (cancelled) return;

        if (offenderRes.status === 403 || offenderRes.status === 401) {
          setErrorKind("forbidden");
          setLoading(false);
          return;
        }
        if (!offenderRes.ok || !passLogRes.ok) {
          setErrorKind("server");
          setLoading(false);
          return;
        }

        const [offenderJson, passLogJson] = await Promise.all([
          offenderRes.json() as Promise<OffenderCleanupStatsResponse>,
          passLogRes.json() as Promise<PassLogStatsResponse>,
        ]);

        if (cancelled) return;
        setData(offenderJson);
        setPassLogData(passLogJson);
        setLastFetched(new Date());
      } catch {
        if (!cancelled) setErrorKind("server");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken, refreshKey]);

  const live = data?.live;
  const history = data?.history ?? [];
  const passLogLive = passLogData?.live;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-block text-xs text-[hsl(240_5%_50%)] hover:text-[hsl(240_5%_70%)] transition-colors mb-2"
          >
            ← Admin Dashboard
          </Link>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ShieldX className="w-6 h-6 text-[hsl(250_100%_65%)]" />
            Offender Cleanup Health
          </h1>
          <p className="mt-1 text-sm text-[hsl(240_5%_55%)]">
            Live and historical stats for the injection-offender cleanup scheduler. Expired offender
            rows are purged automatically on each scheduler tick.
          </p>
        </div>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-[hsl(240_10%_18%)] bg-[hsl(240_10%_10%)] px-3 py-1.5 text-sm text-[hsl(240_5%_70%)] hover:bg-[hsl(240_10%_14%)] disabled:opacity-50 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {errorKind === "forbidden" && (
        <div className="flex items-center gap-3 rounded-xl border border-[hsl(0_60%_25%)] bg-[hsl(0_60%_8%)] px-5 py-4 text-[hsl(0_84%_70%)]">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span className="text-sm">You don't have admin access to view this page.</span>
        </div>
      )}

      {errorKind === "server" && (
        <div className="flex items-center gap-3 rounded-xl border border-[hsl(0_60%_25%)] bg-[hsl(0_60%_8%)] px-5 py-4 text-[hsl(0_84%_70%)]">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span className="text-sm">Failed to load offender cleanup stats. Try refreshing.</span>
        </div>
      )}

      {loading && data === null && (
        <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading stats…
        </div>
      )}

      {live !== undefined && !errorKind && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              icon={Clock}
              label="Last run"
              value={live.lastRunAt ? formatDateTime(live.lastRunAt) : "Not yet run"}
              sub={
                live.lastRunAt ? "most recent scheduler pass" : "server just started or no pass yet"
              }
              accent={live.lastRunAt ? "text-[hsl(250_100%_65%)]" : "text-[hsl(240_5%_45%)]"}
            />
            <StatCard
              icon={Trash2}
              label="Last pass deleted"
              value={live.lastDeletedCount.toLocaleString()}
              sub="rows removed in the most recent pass"
            />
            <StatCard
              icon={BarChart2}
              label="Total deleted (session)"
              value={live.deletedTotal.toLocaleString()}
              sub="cumulative since server last started"
            />
          </div>

          {history.length > 0 && (
            <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] overflow-hidden">
              <div className="px-5 py-3 border-b border-[hsl(240_10%_13%)] text-sm font-medium text-[hsl(240_5%_55%)]">
                Pass history
                <span className="ml-2 text-xs text-[hsl(240_5%_40%)]">
                  (last {history.length} {history.length === 1 ? "entry" : "entries"})
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[hsl(240_10%_13%)]">
                      <th className="px-5 py-2.5 text-left text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wider">
                        Recorded at
                      </th>
                      <th className="px-5 py-2.5 text-right text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wider">
                        Deleted
                      </th>
                      <th className="px-5 py-2.5 text-right text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wider">
                        Duration
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row, i) => (
                      <tr
                        key={row.id}
                        className={i % 2 === 0 ? "bg-[hsl(240_10%_8%)]" : "bg-[hsl(240_10%_6%)]"}
                      >
                        <td className="px-5 py-2.5 text-[hsl(240_5%_70%)]">
                          {formatDateTime(row.recordedAt)}
                        </td>
                        <td className="px-5 py-2.5 text-right text-white font-mono">
                          {row.deletedCount.toLocaleString()}
                        </td>
                        <td className="px-5 py-2.5 text-right text-[hsl(240_5%_55%)] font-mono">
                          {formatDuration(row.durationMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {history.length === 0 && (
            <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] px-5 py-6 text-center text-sm text-[hsl(240_5%_45%)]">
              No pass history recorded yet.
            </div>
          )}
        </>
      )}

      {passLogLive !== undefined && !errorKind && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[hsl(250_100%_65%)]" />
              Pass-log retention
            </h2>
            <p className="mt-1 text-xs text-[hsl(240_5%_50%)]">
              Tracks the scheduler that prunes old rows from{" "}
              <code className="font-mono text-[hsl(240_5%_65%)]">offender_cleanup_log</code> itself
              {passLogData?.retentionDays != null && (
                <> (retains the last {passLogData.retentionDays} days)</>
              )}
              .
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              icon={Clock}
              label="Last run"
              value={passLogLive.lastRunAt ? formatDateTime(passLogLive.lastRunAt) : "Not yet run"}
              sub={
                passLogLive.lastRunAt
                  ? "most recent pass-log cleanup"
                  : "server just started or no pass yet"
              }
              accent={passLogLive.lastRunAt ? "text-[hsl(250_100%_65%)]" : "text-[hsl(240_5%_45%)]"}
            />
            <StatCard
              icon={Trash2}
              label="Last pass deleted"
              value={passLogLive.lastDeletedCount.toLocaleString()}
              sub="log rows removed in the most recent pass"
            />
            <StatCard
              icon={BarChart2}
              label="Total deleted (session)"
              value={passLogLive.deletedTotal.toLocaleString()}
              sub="cumulative since server last started"
            />
          </div>
        </div>
      )}

      {lastFetched && (
        <p className="text-xs text-[hsl(240_5%_40%)] text-right">
          Last fetched at {lastFetched.toLocaleTimeString()}
        </p>
      )}
    </div>
  );
}
