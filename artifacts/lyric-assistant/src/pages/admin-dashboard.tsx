import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { useLocation } from "wouter";
import {
  ShieldX,
  Clock,
  Trash2,
  BarChart2,
  Loader2,
  ShieldAlert,
  RefreshCw,
  Activity,
  Database,
  DollarSign,
  Search,
  AlertOctagon,
  ChevronRight,
  Zap,
  FlaskConical,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { ROUTES } from "@/lib/app-routes";

// ── Offender cleanup types ───────────────────────────────────────────────────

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

// ── Search eval types ─────────────────────────────────────────────────────────

interface SearchEvalSummary {
  passed: number;
  failed: number;
  total: number;
}

interface SearchEvalResponse {
  summary: SearchEvalSummary;
  weights: {
    ftsWithoutVector: number;
    tagWeight: number;
    ftsWithVector: number;
    vectorWeight: number;
    starBonus: number;
  };
}

// ── Hits cleanup types ────────────────────────────────────────────────────────

interface HitsCleanupLive {
  lastRunAt: string | null;
  lastDeletedCount: number;
  deletedTotal: number;
}

interface HitsCleanupPassRecord {
  id: number;
  recordedAt: string;
  deletedCount: number;
  durationMs: number;
}

interface HitsCleanupStatsResponse {
  live: HitsCleanupLive;
  history: HitsCleanupPassRecord[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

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

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(0);
  return `${m}m ${rem}s`;
}

// ── Shared sub-components ────────────────────────────────────────────────────

function StatCell({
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
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-[hsl(240_5%_55%)] text-xs font-medium">
        <Icon className={`w-3.5 h-3.5 ${accent ?? "text-[hsl(250_100%_65%)]"}`} />
        {label}
      </div>
      <div className="text-lg font-semibold text-white leading-tight">{value}</div>
      {sub && <div className="text-xs text-[hsl(240_5%_45%)]">{sub}</div>}
    </div>
  );
}

function AdminToolLink({
  icon: Icon,
  label,
  description,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  description: string;
  href: string;
}) {
  const [, navigate] = useLocation();
  return (
    <button
      type="button"
      onClick={() => navigate(href)}
      className="flex items-center gap-3 rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] px-4 py-3 text-left hover:bg-[hsl(240_10%_11%)] transition-colors w-full group"
    >
      <Icon className="w-4 h-4 text-[hsl(250_100%_65%)] shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-[hsl(240_5%_50%)] truncate">{description}</div>
      </div>
      <ChevronRight className="w-4 h-4 text-[hsl(240_5%_40%)] group-hover:text-[hsl(240_5%_60%)] transition-colors shrink-0" />
    </button>
  );
}

// ── Offender cleanup card ─────────────────────────────────────────────────────

function OffenderCleanupCard({
  getToken,
  refreshKey,
}: {
  getToken: () => Promise<string | null>;
  refreshKey: number;
}) {
  const [, navigate] = useLocation();
  const [live, setLive] = useState<OffenderCleanupLive | null>(null);
  const [history, setHistory] = useState<OffenderCleanupPassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);

    (async () => {
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/offender-cleanup/stats", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (cancelled) return;
        if (!res.ok) {
          setError(true);
          setLoading(false);
          return;
        }
        const json = (await res.json()) as OffenderCleanupStatsResponse;
        if (cancelled) return;
        setLive(json.live);
        setHistory(json.history ?? []);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken, refreshKey]);

  return (
    <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[hsl(240_10%_13%)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <ShieldX className="w-4 h-4 text-[hsl(250_100%_65%)]" />
          Offender Cleanup
        </div>
        <button
          type="button"
          onClick={() => navigate(ROUTES.ADMIN_OFFENDER_CLEANUP_HEALTH)}
          className="text-xs text-[hsl(250_100%_65%)] hover:text-[hsl(250_100%_75%)] transition-colors"
        >
          View details →
        </button>
      </div>

      <div className="px-5 py-4 space-y-5">
        {loading && (
          <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Loading…
          </div>
        )}

        {error && !loading && (
          <div className="flex items-center gap-2 text-[hsl(0_84%_65%)] text-sm py-2">
            <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
            Failed to load stats.
          </div>
        )}

        {live && !error && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <StatCell
              icon={Clock}
              label="Last run"
              value={live.lastRunAt ? formatDateTime(live.lastRunAt) : "Not yet run"}
              sub={live.lastRunAt ? "most recent pass" : "no pass since server start"}
              accent={live.lastRunAt ? "text-[hsl(250_100%_65%)]" : "text-[hsl(240_5%_45%)]"}
            />
            <StatCell
              icon={Trash2}
              label="Last pass deleted"
              value={live.lastDeletedCount.toLocaleString()}
              sub="rows removed in last pass"
            />
            <StatCell
              icon={BarChart2}
              label="Total deleted"
              value={live.deletedTotal.toLocaleString()}
              sub="cumulative this session"
            />
          </div>
        )}

        {!loading && !error && history.length > 0 && (
          <div className="rounded-lg border border-[hsl(240_10%_13%)] overflow-hidden">
            <div className="px-4 py-2 border-b border-[hsl(240_10%_13%)] flex items-center justify-between">
              <span className="text-xs font-medium text-[hsl(240_5%_50%)] uppercase tracking-wider">
                Pass history
              </span>
              <span className="text-xs text-[hsl(240_5%_40%)]">
                {history.length} {history.length === 1 ? "entry" : "entries"}, newest first
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[hsl(240_10%_13%)]">
                    <th className="px-4 py-2 text-left text-xs font-medium text-[hsl(240_5%_40%)] uppercase tracking-wider">
                      Recorded at
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-[hsl(240_5%_40%)] uppercase tracking-wider">
                      Deleted
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-[hsl(240_5%_40%)] uppercase tracking-wider">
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
                      <td className="px-4 py-2 text-[hsl(240_5%_65%)] text-xs">
                        {formatDateTime(row.recordedAt)}
                      </td>
                      <td className="px-4 py-2 text-right text-white font-mono text-xs">
                        {row.deletedCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right text-[hsl(240_5%_50%)] font-mono text-xs">
                        {formatDuration(row.durationMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && !error && live && history.length === 0 && (
          <p className="text-xs text-[hsl(240_5%_40%)] text-center py-1">
            No pass history recorded yet.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Hits cleanup card ─────────────────────────────────────────────────────────

function HitsCleanupCard({
  getToken,
  refreshKey,
}: {
  getToken: () => Promise<string | null>;
  refreshKey: number;
}) {
  const [, navigate] = useLocation();
  const [live, setLive] = useState<HitsCleanupLive | null>(null);
  const [history, setHistory] = useState<HitsCleanupPassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);

    (async () => {
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/hits-cleanup/stats", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (cancelled) return;
        if (!res.ok) {
          setError(true);
          setLoading(false);
          return;
        }
        const json = (await res.json()) as HitsCleanupStatsResponse;
        if (cancelled) return;
        setLive(json.live);
        setHistory(json.history ?? []);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken, refreshKey]);

  return (
    <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[hsl(240_10%_13%)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <Zap className="w-4 h-4 text-[hsl(250_100%_65%)]" />
          Hits Cleanup
        </div>
        <button
          type="button"
          onClick={() => navigate(ROUTES.ADMIN_HITS_CLEANUP_HEALTH)}
          className="text-xs text-[hsl(250_100%_65%)] hover:text-[hsl(250_100%_75%)] transition-colors"
        >
          View details →
        </button>
      </div>

      <div className="px-5 py-4 space-y-5">
        {loading && (
          <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Loading…
          </div>
        )}

        {error && !loading && (
          <div className="flex items-center gap-2 text-[hsl(0_84%_65%)] text-sm py-2">
            <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
            Failed to load stats.
          </div>
        )}

        {live && !error && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <StatCell
              icon={Clock}
              label="Last run"
              value={live.lastRunAt ? formatDateTime(live.lastRunAt) : "Not yet run"}
              sub={live.lastRunAt ? "most recent pass" : "no pass since server start"}
              accent={live.lastRunAt ? "text-[hsl(250_100%_65%)]" : "text-[hsl(240_5%_45%)]"}
            />
            <StatCell
              icon={Trash2}
              label="Last pass deleted"
              value={live.lastDeletedCount.toLocaleString()}
              sub="rows removed in last pass"
            />
            <StatCell
              icon={BarChart2}
              label="Total deleted"
              value={live.deletedTotal.toLocaleString()}
              sub="cumulative this session"
            />
          </div>
        )}

        {!loading && !error && history.length > 0 && (
          <div className="rounded-lg border border-[hsl(240_10%_13%)] overflow-hidden">
            <div className="px-4 py-2 border-b border-[hsl(240_10%_13%)] flex items-center justify-between">
              <span className="text-xs font-medium text-[hsl(240_5%_50%)] uppercase tracking-wider">
                Pass history
              </span>
              <span className="text-xs text-[hsl(240_5%_40%)]">
                {history.length} {history.length === 1 ? "entry" : "entries"}, newest first
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[hsl(240_10%_13%)]">
                    <th className="px-4 py-2 text-left text-xs font-medium text-[hsl(240_5%_40%)] uppercase tracking-wider">
                      Recorded at
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-[hsl(240_5%_40%)] uppercase tracking-wider">
                      Deleted
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-[hsl(240_5%_40%)] uppercase tracking-wider">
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
                      <td className="px-4 py-2 text-[hsl(240_5%_65%)] text-xs">
                        {formatDateTime(row.recordedAt)}
                      </td>
                      <td className="px-4 py-2 text-right text-white font-mono text-xs">
                        {row.deletedCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right text-[hsl(240_5%_50%)] font-mono text-xs">
                        {formatDuration(row.durationMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && !error && live && history.length === 0 && (
          <p className="text-xs text-[hsl(240_5%_40%)] text-center py-1">
            No pass history recorded yet.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Search quality card ───────────────────────────────────────────────────────

function SearchQualityCard({
  getToken,
  refreshKey,
}: {
  getToken: () => Promise<string | null>;
  refreshKey: number;
}) {
  const [, navigate] = useLocation();
  const [summary, setSummary] = useState<SearchEvalSummary | null>(null);
  const [weights, setWeights] = useState<SearchEvalResponse["weights"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);

    (async () => {
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/search-eval", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (cancelled) return;
        if (!res.ok) {
          setError(true);
          setLoading(false);
          return;
        }
        const json = (await res.json()) as SearchEvalResponse;
        if (cancelled) return;
        setSummary(json.summary);
        setWeights(json.weights);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken, refreshKey]);

  const allPass = summary && summary.failed === 0;

  return (
    <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[hsl(240_10%_13%)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <FlaskConical className="w-4 h-4 text-[hsl(250_100%_65%)]" />
          Search Quality
        </div>
        <button
          type="button"
          onClick={() => navigate(ROUTES.ADMIN_SEARCH_EVAL)}
          className="text-xs text-[hsl(250_100%_65%)] hover:text-[hsl(250_100%_75%)] transition-colors"
        >
          View details →
        </button>
      </div>

      <div className="px-5 py-4 space-y-4">
        {loading && (
          <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Running eval…
          </div>
        )}

        {error && !loading && (
          <div className="flex items-center gap-2 text-[hsl(0_84%_65%)] text-sm py-2">
            <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
            Failed to run eval harness.
          </div>
        )}

        {summary && !error && (
          <div className="flex items-center gap-3">
            {allPass ? (
              <CheckCircle2 className="w-5 h-5 text-[hsl(142_71%_50%)] shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 text-[hsl(0_84%_60%)] shrink-0" />
            )}
            <div>
              <span className="text-lg font-semibold text-white">
                {summary.passed}/{summary.total}
              </span>
              <span className="ml-1.5 text-sm text-[hsl(240_5%_50%)]">cases pass</span>
              {summary.failed > 0 && (
                <span className="ml-2 text-xs text-[hsl(0_84%_60%)]">
                  ({summary.failed} failing)
                </span>
              )}
            </div>
          </div>
        )}

        {weights && !error && (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span className="text-xs text-[hsl(240_5%_40%)]">
              FTS{" "}
              <span className="text-[hsl(240_5%_60%)] font-mono">
                {weights.ftsWithoutVector.toFixed(2)}
              </span>
              {" / "}
              <span className="text-[hsl(240_5%_60%)] font-mono">
                {weights.ftsWithVector.toFixed(2)}
              </span>
              <span className="ml-1 text-[hsl(240_5%_35%)]">(w/o · w/ vec)</span>
            </span>
            <span className="text-xs text-[hsl(240_5%_40%)]">
              Vec{" "}
              <span className="text-[hsl(240_5%_60%)] font-mono">
                {weights.vectorWeight.toFixed(2)}
              </span>
            </span>
            <span className="text-xs text-[hsl(240_5%_40%)]">
              Tag{" "}
              <span className="text-[hsl(240_5%_60%)] font-mono">
                {weights.tagWeight.toFixed(2)}
              </span>
            </span>
            <span className="text-xs text-[hsl(240_5%_40%)]">
              ★{" "}
              <span className="text-[hsl(240_5%_60%)] font-mono">
                {weights.starBonus.toFixed(2)}
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AdminDashboardPage() {
  const { getToken } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-[hsl(250_100%_65%)]" />
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-[hsl(240_5%_55%)]">
            Live health stats and operational tooling for Lyric Loom.
          </p>
        </div>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          className="flex items-center gap-1.5 rounded-lg border border-[hsl(240_10%_18%)] bg-[hsl(240_10%_10%)] px-3 py-1.5 text-sm text-[hsl(240_5%_70%)] hover:bg-[hsl(240_10%_14%)] transition-colors shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh all
        </button>
      </div>

      {/* ── Live stat cards ── */}
      <OffenderCleanupCard getToken={getToken} refreshKey={refreshKey} />
      <HitsCleanupCard getToken={getToken} refreshKey={refreshKey} />
      <SearchQualityCard getToken={getToken} refreshKey={refreshKey} />

      {/* ── Admin tool links ── */}
      <div className="space-y-2">
        <p className="text-xs font-mono uppercase tracking-wider text-[hsl(240_5%_40%)]">
          Admin tools
        </p>
        <div className="space-y-2">
          <AdminToolLink
            icon={Activity}
            label="Indexer Health"
            description="Background tag-indexer pass durations and stale song counts"
            href={ROUTES.ADMIN_INDEXER_HEALTH}
          />
          <AdminToolLink
            icon={Database}
            label="Autosave Orphan Health"
            description="Orphaned studio_autosave rows with no matching saved_songs entry"
            href={ROUTES.ADMIN_AUTOSAVE_HEALTH}
          />
          <AdminToolLink
            icon={ShieldX}
            label="Offender Cleanup Health"
            description="Injection-offender cleanup pass history and cumulative stats"
            href={ROUTES.ADMIN_OFFENDER_CLEANUP_HEALTH}
          />
          <AdminToolLink
            icon={Zap}
            label="Hits Cleanup Health"
            description="Injection-hits cleanup pass history and cumulative stats"
            href={ROUTES.ADMIN_HITS_CLEANUP_HEALTH}
          />
          <AdminToolLink
            icon={DollarSign}
            label="AI Costs"
            description="Token usage, estimated spend, and spend-spike alert settings"
            href={ROUTES.ADMIN_COSTS}
          />
          <AdminToolLink
            icon={FlaskConical}
            label="Search Quality"
            description="Eval harness pass/fail results and derived weight snapshot"
            href={ROUTES.ADMIN_SEARCH_EVAL}
          />
          <AdminToolLink
            icon={Search}
            label="Search Analytics"
            description="MRR, zero-click rate, reformulation rate, and layer latencies"
            href={ROUTES.ADMIN_SEARCH_ANALYTICS}
          />
          <AdminToolLink
            icon={AlertOctagon}
            label="Crash History"
            description="Recent client-side crash reports"
            href={ROUTES.ADMIN_CRASH_HISTORY}
          />
        </div>
      </div>
    </div>
  );
}
