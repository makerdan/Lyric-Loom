import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Activity, Clock, SkipForward, Music, Loader2, ShieldAlert, RefreshCw } from "lucide-react";

interface IndexerHealthStats {
  lastPassDurationMs: number | null;
  totalTicksFired: number;
  totalTicksSkipped: number;
  staleSongCount: number | null;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(0);
  return `${m}m ${rem}s`;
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

export default function AdminIndexerHealthPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<IndexerHealthStats | null>(null);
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
        const res = await fetch("/api/admin/indexer-health", {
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
        const json = (await res.json()) as IndexerHealthStats;
        if (cancelled) return;
        setData(json);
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

  const skipRate =
    data && data.totalTicksFired > 0
      ? ((data.totalTicksSkipped / data.totalTicksFired) * 100).toFixed(1)
      : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Activity className="w-6 h-6 text-[hsl(250_100%_65%)]" />
            Indexer Health
          </h1>
          <p className="mt-1 text-sm text-[hsl(240_5%_55%)]">
            Live in-memory stats from the background tag-indexer worker.
          </p>
        </div>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-[hsl(240_10%_18%)] bg-[hsl(240_10%_10%)] px-3 py-1.5 text-sm text-[hsl(240_5%_70%)] hover:bg-[hsl(240_10%_14%)] disabled:opacity-50 transition-colors"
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
          <span className="text-sm">Failed to load indexer health data. Try refreshing.</span>
        </div>
      )}

      {loading && !data && (
        <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading stats…
        </div>
      )}

      {data && !errorKind && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard
              icon={Clock}
              label="Last pass duration"
              value={
                data.lastPassDurationMs !== null ? formatDuration(data.lastPassDurationMs) : "—"
              }
              sub={data.lastPassDurationMs === null ? "No pass has run yet" : undefined}
            />
            <StatCard
              icon={Music}
              label="Stale songs"
              value={data.staleSongCount !== null ? String(data.staleSongCount) : "—"}
              sub={data.staleSongCount === null ? "No pass has run yet" : "as of last pass"}
              accent={
                data.staleSongCount !== null && data.staleSongCount > 0
                  ? "text-[hsl(38_92%_60%)]"
                  : "text-[hsl(142_71%_45%)]"
              }
            />
            <StatCard
              icon={Activity}
              label="Total ticks fired"
              value={String(data.totalTicksFired)}
              sub="since server start"
            />
            <StatCard
              icon={SkipForward}
              label="Ticks skipped"
              value={String(data.totalTicksSkipped)}
              sub={
                skipRate !== null
                  ? `${skipRate}% skip rate — pass was already in flight`
                  : "no ticks yet"
              }
              accent={
                data.totalTicksSkipped > 0 ? "text-[hsl(38_92%_60%)]" : "text-[hsl(142_71%_45%)]"
              }
            />
          </div>

          {lastFetched && (
            <p className="text-xs text-[hsl(240_5%_40%)] text-right">
              Last fetched at {lastFetched.toLocaleTimeString()}
            </p>
          )}
        </>
      )}
    </div>
  );
}
