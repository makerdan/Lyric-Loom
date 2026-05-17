import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import { Activity, Clock, SkipForward, Music, Loader2, ShieldAlert, RefreshCw } from "lucide-react";

interface IndexerHealthStats {
  lastPassDurationMs: number | null;
  totalTicksFired: number;
  totalTicksSkipped: number;
  staleSongCount: number | null;
}

interface IndexerPassRecord {
  id: number;
  recordedAt: string;
  durationMs: number;
  staleSongCount: number;
  ticksSkipped: number;
}

interface IndexerHealthResponse {
  live: IndexerHealthStats;
  history: IndexerPassRecord[];
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(0);
  return `${m}m ${rem}s`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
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

function PassDurationChart({ history }: { history: IndexerPassRecord[] }) {
  if (history.length === 0) return null;

  const sorted = [...history].reverse();
  const maxDuration = Math.max(...sorted.map((r) => r.durationMs), 1);
  const chartH = 80;
  const chartW = 100;
  const pts = sorted.map((r, i) => {
    const x = sorted.length === 1 ? chartW / 2 : (i / (sorted.length - 1)) * chartW;
    const y = chartH - (r.durationMs / maxDuration) * chartH;
    return { x, y, r };
  });

  const pathD =
    pts.length === 1
      ? `M ${pts[0].x} ${pts[0].y}`
      : pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  const fillD =
    pts.length === 1
      ? ""
      : `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${chartH} L ${pts[0].x.toFixed(1)} ${chartH} Z`;

  return (
    <svg
      viewBox={`0 0 ${chartW} ${chartH}`}
      preserveAspectRatio="none"
      className="w-full h-full"
      aria-hidden="true"
    >
      {fillD && <path d={fillD} fill="hsl(250 100% 65% / 0.12)" />}
      <path d={pathD} fill="none" stroke="hsl(250 100% 65%)" strokeWidth="1.5" />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="2" fill="hsl(250 100% 65%)" />
      ))}
    </svg>
  );
}

export default function AdminIndexerHealthPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<IndexerHealthResponse | null>(null);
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
        const json = (await res.json()) as IndexerHealthResponse;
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

  const live = data?.live ?? null;
  const history = data?.history ?? [];

  const skipRate =
    live && live.totalTicksFired > 0
      ? ((live.totalTicksSkipped / live.totalTicksFired) * 100).toFixed(1)
      : null;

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
            <Activity className="w-6 h-6 text-[hsl(250_100%_65%)]" />
            Indexer Health
          </h1>
          <p className="mt-1 text-sm text-[hsl(240_5%_55%)]">
            Live stats and historical pass data from the background tag-indexer worker.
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

      {live && !errorKind && (
        <>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-widest text-[hsl(240_5%_45%)] mb-3">
              Live (since last restart)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <StatCard
                icon={Clock}
                label="Last pass duration"
                value={
                  live.lastPassDurationMs !== null ? formatDuration(live.lastPassDurationMs) : "—"
                }
                sub={live.lastPassDurationMs === null ? "No pass has run yet" : undefined}
              />
              <StatCard
                icon={Music}
                label="Stale songs"
                value={live.staleSongCount !== null ? String(live.staleSongCount) : "—"}
                sub={live.staleSongCount === null ? "No pass has run yet" : "as of last pass"}
                accent={
                  live.staleSongCount !== null && live.staleSongCount > 0
                    ? "text-[hsl(38_92%_60%)]"
                    : "text-[hsl(142_71%_45%)]"
                }
              />
              <StatCard
                icon={Activity}
                label="Total ticks fired"
                value={String(live.totalTicksFired)}
                sub="since server start"
              />
              <StatCard
                icon={SkipForward}
                label="Ticks skipped"
                value={String(live.totalTicksSkipped)}
                sub={
                  skipRate !== null
                    ? `${skipRate}% skip rate — pass was already in flight`
                    : "no ticks yet"
                }
                accent={
                  live.totalTicksSkipped > 0 ? "text-[hsl(38_92%_60%)]" : "text-[hsl(142_71%_45%)]"
                }
              />
            </div>
          </div>

          {history.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-[hsl(240_5%_45%)] mb-3">
                Pass History ({history.length} recorded)
              </h2>

              <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] p-4 mb-4">
                <p className="text-xs text-[hsl(240_5%_50%)] mb-2">
                  Pass duration over time (oldest → newest)
                </p>
                <div className="h-20">
                  <PassDurationChart history={history} />
                </div>
                <div className="flex justify-between text-[10px] text-[hsl(240_5%_40%)] mt-1">
                  <span>{formatDate(history[history.length - 1]?.recordedAt ?? "")}</span>
                  <span>{formatDate(history[0]?.recordedAt ?? "")}</span>
                </div>
              </div>

              <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[hsl(240_10%_13%)]">
                        <th className="text-left px-4 py-3 text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wide">
                          Time
                        </th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wide">
                          Duration
                        </th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wide">
                          Stale songs
                        </th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-[hsl(240_5%_45%)] uppercase tracking-wide">
                          Ticks skipped
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((row, i) => {
                        const isSlowPass = row.durationMs > 30_000;
                        return (
                          <tr
                            key={row.id}
                            className={`border-b border-[hsl(240_10%_11%)] last:border-0 ${
                              i % 2 === 0 ? "" : "bg-[hsl(240_10%_6%)]"
                            }`}
                          >
                            <td className="px-4 py-2.5 text-[hsl(240_5%_60%)]">
                              <span className="text-[hsl(240_5%_45%)] text-xs mr-2">
                                {formatDate(row.recordedAt)}
                              </span>
                              {formatTime(row.recordedAt)}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                                isSlowPass ? "text-[hsl(38_92%_60%)]" : "text-[hsl(240_5%_75%)]"
                              }`}
                            >
                              {formatDuration(row.durationMs)}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                                row.staleSongCount > 0
                                  ? "text-[hsl(38_92%_60%)]"
                                  : "text-[hsl(142_71%_45%)]"
                              }`}
                            >
                              {row.staleSongCount}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                                row.ticksSkipped > 0
                                  ? "text-[hsl(38_92%_60%)]"
                                  : "text-[hsl(240_5%_50%)]"
                              }`}
                            >
                              {row.ticksSkipped}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {history.length === 0 && !loading && (
            <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] px-5 py-8 text-center">
              <p className="text-sm text-[hsl(240_5%_50%)]">
                No historical pass data yet — records appear after the first indexer pass completes.
              </p>
            </div>
          )}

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
