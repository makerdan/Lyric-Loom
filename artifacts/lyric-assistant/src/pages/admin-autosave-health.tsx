import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import {
  Database,
  Loader2,
  ShieldAlert,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
} from "lucide-react";

const DEFAULT_THRESHOLD = 100;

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

export default function AdminAutosaveHealthPage() {
  const { getToken } = useAuth();
  const [orphanCount, setOrphanCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<"forbidden" | "server" | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [thresholdInput, setThresholdInput] = useState(String(DEFAULT_THRESHOLD));
  const threshold = Math.max(1, parseInt(thresholdInput, 10) || DEFAULT_THRESHOLD);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorKind(null);

    (async () => {
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/autosave-orphan-count", {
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
        const json = (await res.json()) as { orphanCount: number };
        if (cancelled) return;
        setOrphanCount(json.orphanCount);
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

  const isOverThreshold = orphanCount !== null && orphanCount > threshold;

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
            <Database className="w-6 h-6 text-[hsl(250_100%_65%)]" />
            Autosave Orphan Health
          </h1>
          <p className="mt-1 text-sm text-[hsl(240_5%_55%)]">
            Orphaned rows in{" "}
            <code className="text-[hsl(250_100%_70%)] bg-[hsl(240_10%_12%)] px-1 py-0.5 rounded text-xs">
              studio_autosave
            </code>{" "}
            whose user has no matching entry in{" "}
            <code className="text-[hsl(250_100%_70%)] bg-[hsl(240_10%_12%)] px-1 py-0.5 rounded text-xs">
              saved_songs
            </code>
            . The cleanup scheduler removes these automatically every 24 hours.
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
          <span className="text-sm">Failed to load autosave health data. Try refreshing.</span>
        </div>
      )}

      {loading && orphanCount === null && (
        <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading stats…
        </div>
      )}

      {orphanCount !== null && !errorKind && (
        <>
          {isOverThreshold && (
            <div className="flex items-start gap-3 rounded-xl border border-[hsl(38_92%_30%)] bg-[hsl(38_92%_8%)] px-5 py-4 text-[hsl(38_92%_70%)]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-sm space-y-1">
                <p className="font-semibold">Orphan count exceeds threshold</p>
                <p className="text-[hsl(38_92%_55%)]">
                  {orphanCount.toLocaleString()} orphaned rows detected — above the configured
                  threshold of {threshold.toLocaleString()}. This may indicate a bug creating
                  autosave rows faster than the daily cleanup can remove them. Check the autosave
                  scheduler logs or trigger a manual cleanup via{" "}
                  <code className="text-[hsl(38_92%_70%)] bg-[hsl(38_92%_12%)] px-1 py-0.5 rounded text-xs">
                    POST /api/autosave/admin/cleanup-orphaned
                  </code>
                  .
                </p>
              </div>
            </div>
          )}

          {!isOverThreshold && (
            <div className="flex items-center gap-3 rounded-xl border border-[hsl(142_60%_20%)] bg-[hsl(142_60%_5%)] px-5 py-4 text-[hsl(142_71%_45%)]">
              <CheckCircle className="w-5 h-5 shrink-0" />
              <span className="text-sm font-medium">
                Orphan count is within the acceptable threshold.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard
              icon={Database}
              label="Orphaned autosave rows"
              value={orphanCount.toLocaleString()}
              sub="rows with no matching saved_songs entry"
              accent={isOverThreshold ? "text-[hsl(38_92%_60%)]" : "text-[hsl(142_71%_45%)]"}
            />
            <StatCard
              icon={isOverThreshold ? AlertTriangle : CheckCircle}
              label="Status"
              value={isOverThreshold ? "Warning" : "OK"}
              sub={
                isOverThreshold
                  ? `${orphanCount.toLocaleString()} > threshold of ${threshold.toLocaleString()}`
                  : `${orphanCount.toLocaleString()} ≤ threshold of ${threshold.toLocaleString()}`
              }
              accent={isOverThreshold ? "text-[hsl(38_92%_60%)]" : "text-[hsl(142_71%_45%)]"}
            />
          </div>

          <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] p-5 space-y-3">
            <label className="block text-sm font-medium text-[hsl(240_5%_55%)]">
              Warning threshold
            </label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={1}
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="w-32 rounded-lg border border-[hsl(240_10%_20%)] bg-[hsl(240_10%_5%)] px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[hsl(250_100%_65%)] focus:border-transparent"
              />
              <span className="text-xs text-[hsl(240_5%_45%)]">
                A warning is shown when the orphan count exceeds this value. Default:{" "}
                {DEFAULT_THRESHOLD}.
              </span>
            </div>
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
