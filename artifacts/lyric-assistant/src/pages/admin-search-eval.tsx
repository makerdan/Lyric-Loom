import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import {
  FlaskConical,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldAlert,
  RefreshCw,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

// ── API types ──────────────────────────────────────────────────────────────────

interface EvalResult {
  songId: number;
  score: number;
}

interface EvalCaseResult {
  id: number;
  description: string;
  scenario: string;
  rationale: string;
  pass: boolean;
  expectedTopId: number;
  actualTopId: number;
  results: EvalResult[];
}

interface WeightSnapshot {
  ftsWithoutVector: number;
  tagWeight: number;
  ftsWithVector: number;
  vectorWeight: number;
  starBonus: number;
}

interface SearchEvalResponse {
  summary: { passed: number; failed: number; total: number };
  weights: WeightSnapshot;
  cases: EvalCaseResult[];
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function WeightChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-lg border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_7%)] px-3 py-2 min-w-[80px]">
      <span className="text-[hsl(250_100%_65%)] text-base font-semibold font-mono leading-tight">
        {value.toFixed(2)}
      </span>
      <span className="text-[hsl(240_5%_45%)] text-[10px] text-center leading-tight">{label}</span>
    </div>
  );
}

function CaseRow({ tc }: { tc: EvalCaseResult }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`border-b border-[hsl(240_10%_12%)] last:border-0 ${tc.pass ? "" : "bg-[hsl(0_40%_6%)]"}`}
    >
      <button
        type="button"
        className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-[hsl(240_10%_10%)] transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="shrink-0 mt-0.5">
          {tc.pass ? (
            <CheckCircle2 className="w-4 h-4 text-[hsl(142_71%_50%)]" />
          ) : (
            <XCircle className="w-4 h-4 text-[hsl(0_84%_60%)]" />
          )}
        </span>
        <span className="flex-1 min-w-0">
          <span className="text-sm font-medium text-white">
            Case {tc.id}: {tc.description}
          </span>
          {!tc.pass && (
            <span className="ml-2 text-xs text-[hsl(0_84%_60%)]">
              expected #{tc.expectedTopId}, got #{tc.actualTopId}
            </span>
          )}
        </span>
        <span className="shrink-0 text-[hsl(240_5%_40%)]">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-11 pb-4 space-y-3">
          <p className="text-xs text-[hsl(240_5%_55%)]">{tc.scenario}</p>

          {tc.results.length === 0 ? (
            <p className="text-xs text-[hsl(240_5%_40%)] italic">
              No results — all candidates below threshold.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[hsl(240_10%_13%)]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[hsl(240_10%_13%)]">
                    <th className="px-3 py-1.5 text-left text-[hsl(240_5%_40%)] uppercase tracking-wider font-medium">
                      Rank
                    </th>
                    <th className="px-3 py-1.5 text-left text-[hsl(240_5%_40%)] uppercase tracking-wider font-medium">
                      Song ID
                    </th>
                    <th className="px-3 py-1.5 text-right text-[hsl(240_5%_40%)] uppercase tracking-wider font-medium">
                      Score
                    </th>
                    <th className="px-3 py-1.5 text-left text-[hsl(240_5%_40%)] uppercase tracking-wider font-medium">
                      Bar
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tc.results.map((r, i) => {
                    const isExpected = r.songId === tc.expectedTopId;
                    const barWidth = Math.round(r.score * 100);
                    return (
                      <tr
                        key={r.songId}
                        className={i % 2 === 0 ? "bg-[hsl(240_10%_8%)]" : "bg-[hsl(240_10%_6%)]"}
                      >
                        <td
                          className={`px-3 py-1.5 font-mono ${isExpected ? "text-[hsl(142_71%_55%)] font-bold" : "text-[hsl(240_5%_50%)]"}`}
                        >
                          #{i + 1}
                          {i === 0 ? " ►" : ""}
                        </td>
                        <td
                          className={`px-3 py-1.5 font-mono ${isExpected ? "text-[hsl(142_71%_55%)] font-bold" : "text-white"}`}
                        >
                          {r.songId}
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right font-mono ${isExpected ? "text-[hsl(142_71%_55%)] font-bold" : "text-[hsl(240_5%_60%)]"}`}
                        >
                          {r.score.toFixed(4)}
                        </td>
                        <td className="px-3 py-1.5">
                          <div
                            className="h-1.5 rounded-full bg-[hsl(250_100%_65%)] opacity-70"
                            style={{ width: `${Math.max(barWidth, 2)}%` }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-xs text-[hsl(240_5%_40%)] italic">Rationale: {tc.rationale}</p>
        </div>
      )}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AdminSearchEvalPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<SearchEvalResponse | null>(null);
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
        const res = await fetch("/api/admin/search-eval", {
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
        const json = (await res.json()) as SearchEvalResponse;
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

  const allPass = data && data.summary.failed === 0;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-block text-xs text-[hsl(240_5%_50%)] hover:text-[hsl(240_5%_70%)] transition-colors mb-2"
          >
            ← Admin Dashboard
          </Link>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <FlaskConical className="w-6 h-6 text-[hsl(250_100%_65%)]" />
            Search Quality
          </h1>
          <p className="mt-1 text-sm text-[hsl(240_5%_55%)]">
            Runs every eval case through the merge() ranking function. No database or network needed
            — all inputs are synthetic.
          </p>
        </div>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-[hsl(240_10%_18%)] bg-[hsl(240_10%_10%)] px-3 py-1.5 text-sm text-[hsl(240_5%_70%)] hover:bg-[hsl(240_10%_14%)] disabled:opacity-50 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Re-run
        </button>
      </div>

      {/* Errors */}
      {errorKind === "forbidden" && (
        <div className="flex items-center gap-3 rounded-xl border border-[hsl(0_60%_25%)] bg-[hsl(0_60%_8%)] px-5 py-4 text-[hsl(0_84%_70%)]">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span className="text-sm">You don't have admin access to view this page.</span>
        </div>
      )}
      {errorKind === "server" && (
        <div className="flex items-center gap-3 rounded-xl border border-[hsl(0_60%_25%)] bg-[hsl(0_60%_8%)] px-5 py-4 text-[hsl(0_84%_70%)]">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span className="text-sm">Failed to run eval harness. Try refreshing.</span>
        </div>
      )}

      {/* Loading */}
      {loading && data === null && (
        <div className="flex items-center gap-2 text-[hsl(240_5%_55%)] text-sm py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" />
          Running eval harness…
        </div>
      )}

      {data && !errorKind && (
        <>
          {/* Summary banner */}
          <div
            className={`rounded-xl border px-5 py-4 flex items-center gap-4 ${
              allPass
                ? "border-[hsl(142_60%_20%)] bg-[hsl(142_60%_6%)]"
                : "border-[hsl(0_60%_22%)] bg-[hsl(0_60%_6%)]"
            }`}
          >
            {allPass ? (
              <CheckCircle2 className="w-6 h-6 text-[hsl(142_71%_50%)] shrink-0" />
            ) : (
              <XCircle className="w-6 h-6 text-[hsl(0_84%_60%)] shrink-0" />
            )}
            <div>
              <p className="text-sm font-semibold text-white">
                {data.summary.passed}/{data.summary.total} cases pass
                {data.summary.failed > 0 && (
                  <span className="ml-2 text-[hsl(0_84%_65%)]">
                    ({data.summary.failed} failing)
                  </span>
                )}
              </p>
              <p className="text-xs text-[hsl(240_5%_50%)] mt-0.5">
                {allPass
                  ? "All ranking cases produce the expected top result."
                  : "One or more weight changes have broken expected ranking."}
              </p>
            </div>
          </div>

          {/* Weight snapshot */}
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[hsl(240_5%_40%)]">
              Derived weight snapshot
            </p>
            <div className="flex flex-wrap gap-2">
              <WeightChip label="FTS (no vec)" value={data.weights.ftsWithoutVector} />
              <WeightChip label="FTS (+ vec)" value={data.weights.ftsWithVector} />
              <WeightChip label="Vector" value={data.weights.vectorWeight} />
              <WeightChip label="Tag" value={data.weights.tagWeight} />
              <WeightChip label="Star bonus" value={data.weights.starBonus} />
            </div>
            <p className="text-xs text-[hsl(240_5%_40%)]">
              Sourced from live merge() probes — updates automatically when merge.ts changes.
            </p>
          </div>

          {/* Case list */}
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[hsl(240_5%_40%)]">
              Eval cases
            </p>
            <div className="rounded-xl border border-[hsl(240_10%_15%)] bg-[hsl(240_10%_8%)] overflow-hidden">
              {data.cases.map((tc) => (
                <CaseRow key={tc.id} tc={tc} />
              ))}
            </div>
          </div>
        </>
      )}

      {lastFetched && (
        <p className="text-xs text-[hsl(240_5%_40%)] text-right">
          Last run at {lastFetched.toLocaleTimeString()}
        </p>
      )}
    </div>
  );
}
