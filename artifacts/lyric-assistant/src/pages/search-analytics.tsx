import { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import { BarChart3, Loader2, ShieldAlert, TrendingUp, AlertTriangle } from "lucide-react";

// ── API types ─────────────────────────────────────────────────────────────

interface DayPoint {
  date: string;
  search: number | null;
  morelikethis: number | null;
}

interface ReformPoint {
  date: string;
  rate: number | null;
}

interface LatencyRow {
  layers: string;
  count: number;
  p50: number;
  p95: number;
  p99: number;
}

interface AnalyticsData {
  windowDays: number;
  from: string;
  to: string;
  summary: {
    totalSearches: number;
    avgMrr: number;
    avgZeroClickPct: number;
    avgReformulationPct: number;
    dataSpanDays: number;
    precision1: number;
    feedbackCoverage: number;
  };
  mrrByDay: DayPoint[];
  zeroClickByDay: DayPoint[];
  reformulationByDay: ReformPoint[];
  latencyByLayer: LatencyRow[];
}

// ── Date range helpers ────────────────────────────────────────────────────
//
// The backend caps the window at 90 days; mirroring that here lets us show
// a friendly message before issuing a request that would 400 anyway.

const MAX_WINDOW_DAYS = 90;
const DEFAULT_WINDOW_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function formatYmd(d: Date): string {
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  return utc.toISOString().slice(0, 10);
}

function defaultRange(): { from: string; to: string } {
  const today = new Date();
  const from = new Date(today.getTime() - (DEFAULT_WINDOW_DAYS - 1) * MS_PER_DAY);
  return { from: formatYmd(from), to: formatYmd(today) };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealCalendarDate(ymd: string): boolean {
  if (!ISO_DATE_RE.test(ymd)) return false;
  // Reject things like "2026-02-30" that parse but normalise away.
  const d = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === ymd;
}

function diffDaysInclusive(fromYmd: string, toYmd: string): number {
  const f = Date.parse(`${fromYmd}T00:00:00Z`);
  const t = Date.parse(`${toYmd}T00:00:00Z`);
  if (Number.isNaN(f) || Number.isNaN(t)) return 0;
  return Math.round((t - f) / MS_PER_DAY) + 1;
}

function validateRange(from: string, to: string): string | null {
  if (!from || !to) return "Pick both a start and end date.";
  if (!isRealCalendarDate(from) || !isRealCalendarDate(to)) return "Pick valid calendar dates.";
  const days = diffDaysInclusive(from, to);
  if (days <= 0) return "Start date must be on or before end date.";
  if (days > MAX_WINDOW_DAYS) return `Range too large (max ${MAX_WINDOW_DAYS} days).`;
  if (Date.parse(`${to}T00:00:00Z`) > Date.now()) return "End date must not be in the future.";
  return null;
}

// ── Quick range presets ───────────────────────────────────────────────────

const RANGE_PRESETS = [
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
] as const;

function presetRange(days: number, todayYmd: string): { from: string; to: string } {
  const today = new Date(`${todayYmd}T00:00:00Z`);
  const from = new Date(today.getTime() - (days - 1) * MS_PER_DAY);
  return { from: formatYmd(from), to: todayYmd };
}

// ── SVG mini line chart ───────────────────────────────────────────────────

const SVG_W = 360;
const SVG_H = 90;
const PAD_L = 28;
const PAD_R = 6;
const PAD_T = 8;
const PAD_B = 18;
const CHART_W = SVG_W - PAD_L - PAD_R;
const CHART_H = SVG_H - PAD_T - PAD_B;

function toPath(values: (number | null)[], yMax: number): string {
  const n = values.length;
  if (n === 0) return "";
  const xStep = n > 1 ? CHART_W / (n - 1) : 0;
  const cmds: string[] = [];
  let pen = false;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v == null) {
      pen = false;
      continue;
    }
    const x = (PAD_L + i * xStep).toFixed(1);
    const y = (PAD_T + CHART_H * (1 - Math.min(v / yMax, 1))).toFixed(1);
    cmds.push(pen ? `L${x},${y}` : `M${x},${y}`);
    pen = true;
  }
  return cmds.join(" ");
}

interface TwoSeriesChartProps {
  data: DayPoint[];
  yMax: number;
  yUnit?: string;
  colorA?: string;
  colorB?: string;
  labelA?: string;
  labelB?: string;
}

function TwoSeriesChart({
  data,
  yMax,
  yUnit = "",
  colorA = "#818cf8",
  colorB = "#34d399",
  labelA = "search",
  labelB = "more like this",
}: TwoSeriesChartProps) {
  const pathA = toPath(
    data.map((d) => d.search),
    yMax,
  );
  const pathB = toPath(
    data.map((d) => d.morelikethis),
    yMax,
  );

  const yTicks = [0, 0.5, 1].map((t) => {
    const v = t * yMax;
    return {
      label: yMax >= 10 ? v.toFixed(0) + yUnit : v.toFixed(2),
      y: PAD_T + CHART_H * (1 - t),
    };
  });

  const xLabels =
    data.length > 1
      ? [
          { label: data[0]?.date?.slice(5) ?? "", x: PAD_L },
          {
            label: data[data.length - 1]?.date?.slice(5) ?? "",
            x: SVG_W - PAD_R,
            anchor: "end" as const,
          },
        ]
      : [];

  return (
    <div>
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="w-full"
        style={{ height: SVG_H }}
        aria-hidden
      >
        {yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={PAD_L}
              x2={SVG_W - PAD_R}
              y1={t.y}
              y2={t.y}
              stroke="hsl(240 10% 18%)"
              strokeWidth={0.5}
            />
            <text
              x={PAD_L - 3}
              y={t.y + 3.5}
              textAnchor="end"
              fontSize={7.5}
              fill="hsl(240 5% 50%)"
            >
              {t.label}
            </text>
          </g>
        ))}
        {xLabels.map((l, i) => (
          <text
            key={i}
            x={l.x}
            y={SVG_H - 3}
            textAnchor={l.anchor ?? "start"}
            fontSize={7}
            fill="hsl(240 5% 45%)"
          >
            {l.label}
          </text>
        ))}
        {pathA && (
          <path d={pathA} fill="none" stroke={colorA} strokeWidth={1.5} strokeLinecap="round" />
        )}
        {pathB && (
          <path
            d={pathB}
            fill="none"
            stroke={colorB}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeDasharray="4 2.5"
          />
        )}
        {!pathA && !pathB && (
          <text x={SVG_W / 2} y={SVG_H / 2} textAnchor="middle" fontSize={9} fill="hsl(240 5% 40%)">
            no data yet
          </text>
        )}
      </svg>
      <div className="flex gap-4 mt-1 text-xs" style={{ color: "hsl(240 5% 50%)" }}>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-px" style={{ backgroundColor: colorA }} />
          {labelA}
        </span>
        <span className="flex items-center gap-1.5">
          <svg width={16} height={1} aria-hidden>
            <line
              x1={0}
              y1={0.5}
              x2={16}
              y2={0.5}
              stroke={colorB}
              strokeWidth={1.5}
              strokeDasharray="4 2.5"
            />
          </svg>
          {labelB}
        </span>
      </div>
    </div>
  );
}

interface SingleSeriesChartProps {
  data: ReformPoint[];
  yMax: number;
  yUnit?: string;
  color?: string;
}

function SingleSeriesChart({ data, yMax, yUnit = "", color = "#fb923c" }: SingleSeriesChartProps) {
  const path = toPath(
    data.map((d) => d.rate),
    yMax,
  );
  const yTicks = [0, 0.5, 1].map((t) => {
    const v = t * yMax;
    return {
      label: yMax >= 10 ? v.toFixed(0) + yUnit : v.toFixed(2),
      y: PAD_T + CHART_H * (1 - t),
    };
  });
  const xLabels =
    data.length > 1
      ? [
          { label: data[0]?.date?.slice(5) ?? "", x: PAD_L },
          {
            label: data[data.length - 1]?.date?.slice(5) ?? "",
            x: SVG_W - PAD_R,
            anchor: "end" as const,
          },
        ]
      : [];

  return (
    <svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} className="w-full" style={{ height: SVG_H }} aria-hidden>
      {yTicks.map((t, i) => (
        <g key={i}>
          <line
            x1={PAD_L}
            x2={SVG_W - PAD_R}
            y1={t.y}
            y2={t.y}
            stroke="hsl(240 10% 18%)"
            strokeWidth={0.5}
          />
          <text x={PAD_L - 3} y={t.y + 3.5} textAnchor="end" fontSize={7.5} fill="hsl(240 5% 50%)">
            {t.label}
          </text>
        </g>
      ))}
      {xLabels.map((l, i) => (
        <text
          key={i}
          x={l.x}
          y={SVG_H - 3}
          textAnchor={l.anchor ?? "start"}
          fontSize={7}
          fill="hsl(240 5% 45%)"
        >
          {l.label}
        </text>
      ))}
      {path ? (
        <path d={path} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
      ) : (
        <text x={SVG_W / 2} y={SVG_H / 2} textAnchor="middle" fontSize={9} fill="hsl(240 5% 40%)">
          no data yet
        </text>
      )}
    </svg>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────

interface StatCardProps {
  label: string;
  value: string;
  target?: string;
  warn?: boolean;
}

function StatCard({ label, value, target, warn }: StatCardProps) {
  return (
    <div
      className="rounded-lg p-4 flex flex-col gap-1"
      style={{
        background: "hsl(240 10% 9%)",
        border: `1px solid ${warn ? "hsl(38 92% 50% / 0.4)" : "hsl(240 10% 16%)"}`,
      }}
    >
      <div className="text-xs font-medium" style={{ color: "hsl(240 5% 55%)" }}>
        {label}
      </div>
      <div
        className="text-2xl font-bold font-mono tabular-nums"
        style={{ color: warn ? "hsl(38 92% 60%)" : "hsl(0 0% 96%)" }}
      >
        {value}
      </div>
      {target && (
        <div className="text-xs" style={{ color: "hsl(240 5% 45%)" }}>
          target: {target}
        </div>
      )}
    </div>
  );
}

// ── Chart card ────────────────────────────────────────────────────────────

function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="rounded-lg p-4 flex flex-col gap-3"
      style={{
        background: "hsl(240 10% 9%)",
        border: "1px solid hsl(240 10% 16%)",
      }}
    >
      <div>
        <div className="text-sm font-semibold" style={{ color: "hsl(0 0% 92%)" }}>
          {title}
        </div>
        <div className="text-xs mt-0.5" style={{ color: "hsl(240 5% 50%)" }}>
          {description}
        </div>
      </div>
      {children}
    </div>
  );
}

// ── Latency table ─────────────────────────────────────────────────────────

function LatencyTable({ rows }: { rows: LatencyRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-center py-4" style={{ color: "hsl(240 5% 45%)" }}>
        no data yet
      </p>
    );
  }

  const maxP99 = Math.max(...rows.map((r) => r.p99), 1);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "hsl(240 5% 50%)" }}>
            <th className="text-left py-1.5 pr-3 font-medium">layers</th>
            <th className="text-right py-1.5 pr-3 font-medium">searches</th>
            <th className="text-right py-1.5 pr-3 font-medium">p50 ms</th>
            <th className="text-right py-1.5 pr-3 font-medium">p95 ms</th>
            <th className="text-right py-1.5 font-medium">p99 ms</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const isWarn = r.p99 > 2000;
            return (
              <tr key={i} style={{ borderTop: "1px solid hsl(240 10% 14%)" }}>
                <td className="py-2 pr-3 font-mono" style={{ color: "hsl(250 100% 75%)" }}>
                  {r.layers}
                </td>
                <td
                  className="py-2 pr-3 text-right tabular-nums"
                  style={{ color: "hsl(240 5% 70%)" }}
                >
                  {r.count.toLocaleString()}
                </td>
                <td
                  className="py-2 pr-3 text-right tabular-nums"
                  style={{ color: "hsl(240 5% 70%)" }}
                >
                  {r.p50}
                </td>
                <td
                  className="py-2 pr-3 text-right tabular-nums"
                  style={{ color: "hsl(240 5% 70%)" }}
                >
                  {r.p95}
                </td>
                <td className="py-2 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div
                      className="h-1.5 rounded-full"
                      style={{
                        width: `${Math.round((r.p99 / maxP99) * 64)}px`,
                        background: isWarn ? "hsl(38 92% 50%)" : "hsl(250 100% 65% / 0.6)",
                      }}
                    />
                    <span
                      className="tabular-nums font-medium"
                      style={{ color: isWarn ? "hsl(38 92% 60%)" : "hsl(0 0% 85%)" }}
                    >
                      {r.p99}
                      {isWarn && " ⚠"}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function SearchAnalyticsPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<"forbidden" | "server" | null>(null);

  // Date-range state. `applied` is what the latest fetch used; `draft` is
  // what the inputs currently show. We only refetch when the user commits
  // a valid range, so per-keystroke typing doesn't fire a request.
  const initial = defaultRange();
  const [appliedFrom, setAppliedFrom] = useState<string>(initial.from);
  const [appliedTo, setAppliedTo] = useState<string>(initial.to);
  const [draftFrom, setDraftFrom] = useState<string>(initial.from);
  const [draftTo, setDraftTo] = useState<string>(initial.to);

  const draftError = validateRange(draftFrom, draftTo);
  const draftDirty = draftFrom !== appliedFrom || draftTo !== appliedTo;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const token = await getToken();
        const params = new URLSearchParams({ from: appliedFrom, to: appliedTo });
        const res = await fetch(`/api/admin/search-analytics?${params.toString()}`, {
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
        const json = (await res.json()) as AnalyticsData;
        if (!cancelled) {
          setData(json);
          setErrorKind(null);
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
  }, [getToken, appliedFrom, appliedTo]);

  function applyDraftRange(): void {
    if (draftError) return;
    setAppliedFrom(draftFrom);
    setAppliedTo(draftTo);
  }

  function applyPreset(days: number): void {
    const { from, to } = presetRange(days, today);
    setDraftFrom(from);
    setDraftTo(to);
    setAppliedFrom(from);
    setAppliedTo(to);
  }

  // Reusable header so it renders even on loading/error states — admins
  // need to be able to change the range to escape an empty-window error.
  const today = formatYmd(new Date());
  const rangeControls = (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        applyDraftRange();
      }}
      data-testid="search-analytics-range-form"
    >
      <div className="flex flex-col gap-1">
        <span className="text-xs" style={{ color: "hsl(240 5% 55%)" }}>
          Quick
        </span>
        <div className="flex gap-1">
          {RANGE_PRESETS.map((p) => {
            const { from: pFrom, to: pTo } = presetRange(p.days, today);
            const isActive = appliedFrom === pFrom && appliedTo === pTo;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.days)}
                data-testid={`search-analytics-preset-${p.label}`}
                aria-pressed={isActive}
                className="rounded px-2 py-1 text-xs font-medium tabular-nums transition-colors"
                style={{
                  background: isActive ? "hsl(250 100% 65% / 0.2)" : "hsl(240 10% 14%)",
                  border: `1px solid ${isActive ? "hsl(250 100% 65% / 0.6)" : "hsl(240 10% 22%)"}`,
                  color: isActive ? "hsl(250 100% 78%)" : "hsl(240 5% 60%)",
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex flex-col gap-1 text-xs" style={{ color: "hsl(240 5% 55%)" }}>
        <span>From</span>
        <input
          type="date"
          value={draftFrom}
          max={draftTo || today}
          onChange={(e) => setDraftFrom(e.target.value)}
          className="rounded-md px-2 py-1 text-sm font-mono"
          style={{
            background: "hsl(240 10% 12%)",
            border: "1px solid hsl(240 10% 20%)",
            color: "hsl(0 0% 92%)",
          }}
          data-testid="search-analytics-from"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs" style={{ color: "hsl(240 5% 55%)" }}>
        <span>To</span>
        <input
          type="date"
          value={draftTo}
          min={draftFrom}
          max={today}
          onChange={(e) => setDraftTo(e.target.value)}
          className="rounded-md px-2 py-1 text-sm font-mono"
          style={{
            background: "hsl(240 10% 12%)",
            border: "1px solid hsl(240 10% 20%)",
            color: "hsl(0 0% 92%)",
          }}
          data-testid="search-analytics-to"
        />
      </label>
      <button
        type="submit"
        disabled={!!draftError || !draftDirty || loading}
        className="rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
        style={{
          background: "hsl(250 100% 65%)",
          color: "hsl(240 10% 6%)",
        }}
        data-testid="search-analytics-apply"
      >
        Apply
      </button>
      {draftError && (
        <span
          className="text-xs self-center"
          style={{ color: "hsl(38 92% 60%)" }}
          data-testid="search-analytics-range-error"
        >
          {draftError}
        </span>
      )}
    </form>
  );

  // ── Loading ──────────────────────────────────────────────────────────────
  // Only show the full-page spinner on the very first load. Subsequent
  // refetches keep the previous data visible behind a subtle dim so the
  // dashboard doesn't blink to white whenever the range changes.
  if (loading && data === null && errorKind === null) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin" style={{ color: "hsl(250 100% 65%)" }} size={28} />
      </div>
    );
  }

  // ── Forbidden ────────────────────────────────────────────────────────────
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

  // ── Server error ─────────────────────────────────────────────────────────
  if (errorKind === "server" || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <AlertTriangle size={40} style={{ color: "hsl(38 92% 50%)" }} />
        <h2 className="text-xl font-bold" style={{ color: "hsl(0 0% 92%)" }}>
          Failed to load analytics
        </h2>
        <p className="text-sm" style={{ color: "hsl(240 5% 55%)" }}>
          Check the API server logs for details.
        </p>
      </div>
    );
  }

  // ── Dashboard ─────────────────────────────────────────────────────────────
  const { summary, mrrByDay, zeroClickByDay, reformulationByDay, latencyByLayer } = data;
  const noData = summary.totalSearches === 0;

  const mrrWarn = summary.avgMrr > 0 && summary.avgMrr < 0.3;
  const zeroClickWarn = summary.avgZeroClickPct > 40;
  const reformWarn = summary.avgReformulationPct > 15;
  const precision1Warn = summary.precision1 > 0 && summary.precision1 < 0.3;
  const feedbackCoverageWarn = summary.totalSearches > 0 && summary.feedbackCoverage < 0.3;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-[50vh] space-y-8">
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap">
        <BarChart3 size={22} style={{ color: "hsl(250 100% 65%)" }} />
        <div>
          <Link
            href="/admin"
            style={{ color: "hsl(240 5% 50%)", fontSize: "0.75rem" }}
            className="inline-block hover:opacity-80 transition-opacity mb-1"
          >
            ← Admin Dashboard
          </Link>
          <h1 className="text-xl font-bold" style={{ color: "hsl(0 0% 96%)" }}>
            Search Analytics
          </h1>
          <p className="text-sm mt-0.5" style={{ color: "hsl(240 5% 55%)" }}>
            {data.from} → {data.to} · {data.windowDays} days
            {summary.dataSpanDays > 0 && ` · ${summary.dataSpanDays.toFixed(1)} days of data`}
          </p>
        </div>
        <div className="ml-auto">{rangeControls}</div>
        {summary.dataSpanDays < 14 && summary.totalSearches > 0 && (
          <div
            className="ml-auto flex items-center gap-2 text-xs px-3 py-1.5 rounded-md"
            style={{
              background: "hsl(38 92% 50% / 0.12)",
              color: "hsl(38 92% 60%)",
              border: "1px solid hsl(38 92% 50% / 0.3)",
            }}
          >
            <AlertTriangle size={12} />
            &lt; 14 days of data — weights may not be calibration-ready
          </div>
        )}
        {noData && (
          <div
            className="ml-auto flex items-center gap-2 text-xs px-3 py-1.5 rounded-md"
            style={{
              background: "hsl(240 10% 12%)",
              color: "hsl(240 5% 55%)",
              border: "1px solid hsl(240 10% 18%)",
            }}
          >
            <TrendingUp size={12} />
            No search events recorded yet
          </div>
        )}
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <StatCard label="Total searches" value={summary.totalSearches.toLocaleString()} />
        <StatCard
          label="Avg MRR"
          value={summary.avgMrr.toFixed(3)}
          target="≥ 0.300"
          warn={mrrWarn}
        />
        <StatCard
          label="Zero-click rate"
          value={`${summary.avgZeroClickPct.toFixed(1)}%`}
          target="≤ 40%"
          warn={zeroClickWarn}
        />
        <StatCard
          label="Reformulation rate"
          value={`${summary.avgReformulationPct.toFixed(1)}%`}
          target="≤ 15%"
          warn={reformWarn}
        />
        <StatCard
          label="Precision@1"
          value={summary.precision1.toFixed(3)}
          target="≥ 0.300"
          warn={precision1Warn}
        />
        <StatCard
          label="Feedback coverage"
          value={`${(summary.feedbackCoverage * 100).toFixed(1)}%`}
          target="≥ 30%"
          warn={feedbackCoverageWarn}
        />
      </div>

      {/* Line charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ChartCard
          title="Mean Reciprocal Rank (MRR)"
          description="Average 1/rank of first open click per search. Range 0–1; higher is better."
        >
          <TwoSeriesChart data={mrrByDay} yMax={1} labelA="search" labelB="more like this" />
        </ChartCard>

        <ChartCard
          title="Zero-click Rate"
          description="% of searches with no open click. Lower is better. Target ≤ 40%."
        >
          <TwoSeriesChart
            data={zeroClickByDay}
            yMax={100}
            yUnit="%"
            colorA="#818cf8"
            colorB="#34d399"
            labelA="search"
            labelB="more like this"
          />
        </ChartCard>

        <ChartCard
          title="Reformulation Rate"
          description="% of searches followed by a different query within 60 s. Target ≤ 15%."
        >
          <SingleSeriesChart data={reformulationByDay} yMax={100} yUnit="%" color="#fb923c" />
        </ChartCard>

        <ChartCard
          title="Latency by Layer Combination"
          description="p50 / p95 / p99 latency (ms) per unique layers_hit. p99 > 2000 ms flagged ⚠."
        >
          <LatencyTable rows={latencyByLayer} />
        </ChartCard>
      </div>

      {/* Calibration reminder */}
      <div
        className="rounded-lg p-4 text-sm"
        style={{
          background: "hsl(250 100% 65% / 0.06)",
          border: "1px solid hsl(250 100% 65% / 0.2)",
          color: "hsl(240 5% 65%)",
        }}
      >
        <span className="font-semibold" style={{ color: "hsl(250 100% 75%)" }}>
          Stage-9 calibration:
        </span>{" "}
        After ≥ 14 days of data, run{" "}
        <code
          className="font-mono text-xs px-1 py-0.5 rounded"
          style={{ background: "hsl(240 10% 14%)", color: "hsl(250 100% 80%)" }}
        >
          analyze_search_quality.ts
        </code>{" "}
        against the production database, review results with product, then adjust weights in{" "}
        <code
          className="font-mono text-xs px-1 py-0.5 rounded"
          style={{ background: "hsl(240 10% 14%)", color: "hsl(250 100% 80%)" }}
        >
          merge.ts
        </code>{" "}
        per the process in{" "}
        <code
          className="font-mono text-xs px-1 py-0.5 rounded"
          style={{ background: "hsl(240 10% 14%)", color: "hsl(250 100% 80%)" }}
        >
          STAGE_9_REPORT.md
        </code>
        .
      </div>
    </div>
  );
}
