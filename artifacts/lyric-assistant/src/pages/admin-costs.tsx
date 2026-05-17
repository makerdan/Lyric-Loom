import { useEffect, useState, useRef } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import {
  DollarSign,
  Loader2,
  ShieldAlert,
  AlertTriangle,
  TrendingUp,
  Bell,
  CheckCircle,
} from "lucide-react";

// ── API types ──────────────────────────────────────────────────────────────

interface CostSummary {
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  platformCalls: number;
  byokCalls: number;
  estimatedCostUsd: number | null;
}

interface ByDayRow {
  date: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
}

interface ByCallTypeRow {
  callType: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
}

interface ByModelRow {
  model: string;
  provider: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
  pricingKnown: boolean;
}

interface UnknownModelEntry {
  model: string;
  calls: number;
}

interface CostData {
  windowDays: number;
  from: string;
  to: string;
  clamped: boolean;
  unknownModels: UnknownModelEntry[];
  summary: CostSummary;
  byDay: ByDayRow[];
  byCallType: ByCallTypeRow[];
  byModel: ByModelRow[];
}

// ── Formatting helpers ─────────────────────────────────────────────────────

function formatUsd(val: number | null): string {
  if (val === null) return "—";
  if (val === 0) return "$0.00";
  if (val < 0.01) return `< $0.01`;
  return `$${val.toFixed(2)}`;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

// ── Date range helpers ─────────────────────────────────────────────────────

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

// ── SVG bar chart with dual y-axes (tokens + cost tooltip) ─────────────────

const SVG_W = 480;
const SVG_H = 100;
const PAD_L = 32;
const PAD_R = 8;
const PAD_T = 8;
const PAD_B = 18;
const CHART_W = SVG_W - PAD_L - PAD_R;
const CHART_H = SVG_H - PAD_T - PAD_B;

interface DayCostChartProps {
  data: ByDayRow[];
  hasCostData: boolean;
}

function DayCostChart({ data, hasCostData }: DayCostChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const n = data.length;
  if (n === 0) {
    return (
      <p className="text-sm text-center py-4" style={{ color: "hsl(240 5% 45%)" }}>
        no data yet
      </p>
    );
  }

  const maxTokens = Math.max(...data.map((d) => d.totalTokens), 1);
  const maxCost = hasCostData ? Math.max(...data.map((d) => d.estimatedCostUsd ?? 0), 0.0001) : 0;

  const barW = Math.max(1, (CHART_W / n) * 0.7);
  const barGap = CHART_W / n;

  const yTicks = [0, 0.5, 1].map((t) => {
    const v = t * maxTokens;
    return {
      label: formatTokens(Math.round(v)),
      y: PAD_T + CHART_H * (1 - t),
    };
  });

  const xLabels: { label: string; x: number; anchor?: "end" }[] =
    n > 1
      ? [
          { label: data[0]?.date?.slice(5) ?? "", x: PAD_L },
          {
            label: data[n - 1]?.date?.slice(5) ?? "",
            x: SVG_W - PAD_R,
            anchor: "end",
          },
        ]
      : [];

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="w-full"
        style={{ height: SVG_H, cursor: "crosshair" }}
        onMouseLeave={() => setHoveredIdx(null)}
        aria-label="Daily token and cost chart"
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
            <text x={PAD_L - 3} y={t.y + 3.5} textAnchor="end" fontSize={7} fill="hsl(240 5% 50%)">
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
            fontSize={6.5}
            fill="hsl(240 5% 45%)"
          >
            {l.label}
          </text>
        ))}

        {data.map((d, i) => {
          const cx = PAD_L + i * barGap + barGap / 2;
          const barH = maxTokens > 0 ? (d.totalTokens / maxTokens) * CHART_H : 0;
          const barY = PAD_T + CHART_H - barH;
          const isHov = hoveredIdx === i;

          const costDotY =
            hasCostData && d.estimatedCostUsd !== null && maxCost > 0
              ? PAD_T + CHART_H * (1 - d.estimatedCostUsd / maxCost)
              : null;

          return (
            <g key={i}>
              <rect
                x={cx - barW / 2}
                y={barY}
                width={barW}
                height={barH}
                rx={1}
                fill={isHov ? "hsl(250 100% 72%)" : "hsl(250 100% 65% / 0.55)"}
              />
              {costDotY !== null && (
                <circle
                  cx={cx}
                  cy={costDotY}
                  r={isHov ? 3 : 2}
                  fill={isHov ? "hsl(142 71% 55%)" : "hsl(142 71% 45%)"}
                />
              )}
              <rect
                x={cx - barGap / 2}
                y={PAD_T}
                width={barGap}
                height={CHART_H}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(i)}
              />
            </g>
          );
        })}

        {hasCostData && maxCost > 0 && (
          <>
            <text
              x={SVG_W - PAD_R}
              y={PAD_T + 5}
              textAnchor="end"
              fontSize={6.5}
              fill="hsl(142 71% 45%)"
            >
              {formatUsd(maxCost)}
            </text>
            <text
              x={SVG_W - PAD_R}
              y={PAD_T + CHART_H}
              textAnchor="end"
              fontSize={6.5}
              fill="hsl(142 71% 45%)"
            >
              $0.00
            </text>
          </>
        )}
      </svg>

      {hovered && (
        <div
          className="absolute top-0 right-0 rounded-md px-2.5 py-1.5 text-xs pointer-events-none"
          style={{
            background: "hsl(240 10% 11%)",
            border: "1px solid hsl(240 10% 20%)",
            color: "hsl(0 0% 88%)",
            minWidth: 140,
          }}
        >
          <div className="font-semibold mb-1" style={{ color: "hsl(240 5% 70%)" }}>
            {hovered.date}
          </div>
          <div className="flex justify-between gap-3">
            <span style={{ color: "hsl(240 5% 55%)" }}>Tokens</span>
            <span className="tabular-nums font-mono">{formatTokens(hovered.totalTokens)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span style={{ color: "hsl(240 5% 55%)" }}>Calls</span>
            <span className="tabular-nums font-mono">{hovered.calls.toLocaleString()}</span>
          </div>
          {hasCostData && (
            <div className="flex justify-between gap-3 mt-0.5">
              <span style={{ color: "hsl(142 71% 50%)" }}>Est. cost</span>
              <span className="tabular-nums font-mono" style={{ color: "hsl(142 71% 60%)" }}>
                {formatUsd(hovered.estimatedCostUsd)}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-4 mt-1 text-xs" style={{ color: "hsl(240 5% 50%)" }}>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block w-3 h-3 rounded-sm"
            style={{ background: "hsl(250 100% 65% / 0.55)" }}
          />
          tokens
        </span>
        {hasCostData && (
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-full"
              style={{ background: "hsl(142 71% 45%)" }}
            />
            est. cost
          </span>
        )}
      </div>
    </div>
  );
}

// ── Unknown models warning banner ──────────────────────────────────────────

function UnknownModelsBanner({ models }: { models: UnknownModelEntry[] }) {
  const [expanded, setExpanded] = useState(false);
  if (models.length === 0) return null;

  const totalCalls = models.reduce((sum, m) => sum + m.calls, 0);

  return (
    <div
      className="rounded-lg px-4 py-3 text-sm"
      style={{
        background: "hsl(38 92% 50% / 0.08)",
        border: "1px solid hsl(38 92% 50% / 0.35)",
        color: "hsl(38 92% 68%)",
      }}
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <button
            type="button"
            className="text-left w-full"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            <span className="font-semibold">
              {models.length} model{models.length > 1 ? "s" : ""} with unrecognized pricing
            </span>
            {totalCalls > 0 && (
              <>
                {" · "}
                {totalCalls.toLocaleString()} call{totalCalls !== 1 ? "s" : ""} uncosted
              </>
            )}
            {" — totals may be understated. "}
            <span
              className="underline underline-offset-2 text-xs"
              style={{ color: "hsl(38 92% 55%)" }}
            >
              {expanded ? "hide details" : "show details"}
            </span>
          </button>

          {expanded && (
            <ul className="mt-2 space-y-1" data-testid="unknown-models-detail">
              {models.map(({ model, calls }) => (
                <li key={model} className="flex items-center gap-2 text-xs">
                  <code
                    className="font-mono px-1 py-0.5 rounded"
                    style={{ background: "hsl(38 92% 50% / 0.12)" }}
                  >
                    {model}
                  </code>
                  <span style={{ color: "hsl(38 92% 50%)" }}>
                    {calls.toLocaleString()} call{calls !== 1 ? "s" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Stat card ──────────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div
      className="rounded-lg p-4 flex flex-col gap-1"
      style={{
        background: "hsl(240 10% 9%)",
        border: "1px solid hsl(240 10% 16%)",
      }}
    >
      <div className="text-xs font-medium" style={{ color: "hsl(240 5% 55%)" }}>
        {label}
      </div>
      <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: "hsl(0 0% 96%)" }}>
        {value}
      </div>
      {sub && (
        <div className="text-xs" style={{ color: "hsl(240 5% 45%)" }}>
          {sub}
        </div>
      )}
    </div>
  );
}

function CostStatCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="rounded-lg p-4 flex flex-col gap-1"
      style={{
        background: "hsl(142 30% 7%)",
        border: "1px solid hsl(142 40% 18%)",
      }}
    >
      <div className="text-xs font-medium" style={{ color: "hsl(142 20% 55%)" }}>
        {label}
      </div>
      <div
        className="text-2xl font-bold font-mono tabular-nums"
        style={{ color: "hsl(142 71% 65%)" }}
      >
        {value}
      </div>
    </div>
  );
}

// ── Tables ─────────────────────────────────────────────────────────────────

function CallTypeTable({ rows }: { rows: ByCallTypeRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-center py-4" style={{ color: "hsl(240 5% 45%)" }}>
        no data yet
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "hsl(240 5% 50%)" }}>
            <th className="text-left py-1.5 pr-3 font-medium">call type</th>
            <th className="text-right py-1.5 pr-3 font-medium">calls</th>
            <th className="text-right py-1.5 pr-3 font-medium">tokens</th>
            <th className="text-right py-1.5 font-medium" style={{ color: "hsl(142 50% 55%)" }}>
              est. cost (USD)
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ borderTop: "1px solid hsl(240 10% 14%)" }}>
              <td className="py-2 pr-3 font-mono" style={{ color: "hsl(250 100% 75%)" }}>
                {r.callType}
              </td>
              <td
                className="py-2 pr-3 text-right tabular-nums"
                style={{ color: "hsl(240 5% 70%)" }}
              >
                {r.calls.toLocaleString()}
              </td>
              <td
                className="py-2 pr-3 text-right tabular-nums"
                style={{ color: "hsl(240 5% 70%)" }}
              >
                {formatTokens(r.totalTokens)}
              </td>
              <td
                className="py-2 text-right tabular-nums font-semibold"
                style={{
                  color: r.estimatedCostUsd !== null ? "hsl(142 71% 60%)" : "hsl(240 5% 40%)",
                }}
              >
                {formatUsd(r.estimatedCostUsd)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModelTable({
  rows,
  unknownModels,
}: {
  rows: ByModelRow[];
  unknownModels: UnknownModelEntry[];
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-center py-4" style={{ color: "hsl(240 5% 45%)" }}>
        no data yet
      </p>
    );
  }

  const unknownSet = new Set(unknownModels.map((m) => m.model));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "hsl(240 5% 50%)" }}>
            <th className="text-left py-1.5 pr-3 font-medium">model</th>
            <th className="text-left py-1.5 pr-3 font-medium">provider</th>
            <th className="text-right py-1.5 pr-3 font-medium">calls</th>
            <th className="text-right py-1.5 pr-3 font-medium">tokens</th>
            <th className="text-right py-1.5 font-medium" style={{ color: "hsl(142 50% 55%)" }}>
              est. cost (USD)
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const isUnknown = unknownSet.has(r.model) || !r.pricingKnown;
            return (
              <tr key={i} style={{ borderTop: "1px solid hsl(240 10% 14%)" }}>
                <td className="py-2 pr-3 font-mono" style={{ color: "hsl(250 100% 75%)" }}>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    {r.model}
                    {isUnknown && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold leading-none"
                        style={{
                          background: "hsl(38 92% 50% / 0.15)",
                          border: "1px solid hsl(38 92% 50% / 0.4)",
                          color: "hsl(38 92% 65%)",
                        }}
                        title="Pricing not in the model pricing table — cost cannot be estimated"
                      >
                        <AlertTriangle size={8} />
                        no pricing
                      </span>
                    )}
                  </span>
                </td>
                <td className="py-2 pr-3" style={{ color: "hsl(240 5% 55%)" }}>
                  {r.provider}
                </td>
                <td
                  className="py-2 pr-3 text-right tabular-nums"
                  style={{ color: "hsl(240 5% 70%)" }}
                >
                  {r.calls.toLocaleString()}
                </td>
                <td
                  className="py-2 pr-3 text-right tabular-nums"
                  style={{ color: "hsl(240 5% 70%)" }}
                >
                  {formatTokens(r.totalTokens)}
                </td>
                <td
                  className="py-2 text-right tabular-nums font-semibold"
                  style={{
                    color: r.estimatedCostUsd !== null ? "hsl(142 71% 60%)" : "hsl(240 5% 40%)",
                  }}
                >
                  {formatUsd(r.estimatedCostUsd)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Section card wrapper ───────────────────────────────────────────────────

function SectionCard({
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

// ── Cost Alert Settings ────────────────────────────────────────────────────

interface AlertSettings {
  multiplier: number;
  recipient: string;
  source: "db" | "env";
}

function CostAlertSettings({ getToken }: { getToken: () => Promise<string | null> }) {
  const [settings, setSettings] = useState<AlertSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState(false);

  const [draftMultiplier, setDraftMultiplier] = useState<string>("");
  const [draftRecipient, setDraftRecipient] = useState<string>("");

  const saveOkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/cost-alert-settings", {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
          setLoadError("Failed to load alert settings");
          return;
        }
        const json = (await res.json()) as AlertSettings;
        if (!cancelled) {
          setSettings(json);
          setDraftMultiplier(String(json.multiplier));
          setDraftRecipient(json.recipient);
        }
      } catch {
        if (!cancelled) setLoadError("Failed to load alert settings");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  function validateDraft(): string | null {
    const m = parseFloat(draftMultiplier);
    if (!Number.isFinite(m) || m <= 0) return "Multiplier must be a positive number";
    return null;
  }

  const draftError = validateDraft();
  const draftDirty =
    settings !== null &&
    (draftMultiplier !== String(settings.multiplier) || draftRecipient !== settings.recipient);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (draftError) return;
    setSaving(true);
    setSaveError(null);
    setSaveOk(false);
    try {
      const token = await getToken();
      const res = await fetch("/api/admin/cost-alert-settings", {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          multiplier: parseFloat(draftMultiplier),
          recipient: draftRecipient,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setSaveError(json.error ?? "Failed to save settings");
      } else {
        const json = (await res.json()) as AlertSettings;
        setSettings(json);
        setDraftMultiplier(String(json.multiplier));
        setDraftRecipient(json.recipient);
        setSaveOk(true);
        if (saveOkTimer.current) clearTimeout(saveOkTimer.current);
        saveOkTimer.current = setTimeout(() => setSaveOk(false), 3000);
      }
    } catch {
      setSaveError("Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    background: "hsl(240 10% 12%)",
    border: "1px solid hsl(240 10% 20%)",
    color: "hsl(0 0% 92%)",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 13,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  };

  return (
    <div
      className="rounded-lg p-4 flex flex-col gap-4"
      style={{ background: "hsl(240 10% 9%)", border: "1px solid hsl(240 10% 16%)" }}
    >
      <div className="flex items-start gap-2.5">
        <Bell size={15} style={{ color: "hsl(250 100% 70%)", marginTop: 2 }} />
        <div>
          <div className="text-sm font-semibold" style={{ color: "hsl(0 0% 92%)" }}>
            Cost Alert Settings
          </div>
          <div className="text-xs mt-0.5" style={{ color: "hsl(240 5% 50%)" }}>
            Alert when today&apos;s estimated spend exceeds the {7}-day rolling average by the
            configured multiplier. Changes take effect on the next scheduled check.
          </div>
        </div>
      </div>

      {loadError && (
        <div className="text-xs" style={{ color: "hsl(0 84% 60%)" }}>
          {loadError}
        </div>
      )}

      {settings === null && !loadError && (
        <Loader2 size={16} className="animate-spin" style={{ color: "hsl(250 100% 65%)" }} />
      )}

      {settings !== null && (
        <>
          {settings.source === "env" && (
            <div
              className="text-xs px-3 py-2 rounded-md flex items-center gap-2"
              style={{
                background: "hsl(240 10% 12%)",
                border: "1px solid hsl(240 10% 20%)",
                color: "hsl(240 5% 55%)",
              }}
            >
              <AlertTriangle size={12} style={{ color: "hsl(38 92% 60%)", flexShrink: 0 }} />
              Using env var defaults — saving will persist values to the database and override them.
            </div>
          )}

          <form className="flex flex-col gap-3" onSubmit={(e) => void handleSave(e)}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium" style={{ color: "hsl(240 5% 55%)" }}>
                  Spike multiplier
                </span>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={draftMultiplier}
                  onChange={(e) => setDraftMultiplier(e.target.value)}
                  style={inputStyle}
                  placeholder="e.g. 3"
                />
                <span className="text-[11px]" style={{ color: "hsl(240 5% 42%)" }}>
                  Alert fires when today &gt; avg × multiplier
                </span>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium" style={{ color: "hsl(240 5% 55%)" }}>
                  Alert recipient email
                </span>
                <input
                  type="email"
                  value={draftRecipient}
                  onChange={(e) => setDraftRecipient(e.target.value)}
                  style={inputStyle}
                  placeholder="ops@example.com"
                />
                <span className="text-[11px]" style={{ color: "hsl(240 5% 42%)" }}>
                  Leave blank to suppress email delivery
                </span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving || !!draftError || !draftDirty}
                className="rounded-md px-4 py-1.5 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                style={{ background: "hsl(250 100% 65%)", color: "hsl(240 10% 6%)" }}
              >
                {saving ? "Saving…" : "Save"}
              </button>

              {draftError && draftDirty && (
                <span className="text-xs" style={{ color: "hsl(38 92% 60%)" }}>
                  {draftError}
                </span>
              )}
              {saveError && (
                <span className="text-xs" style={{ color: "hsl(0 84% 60%)" }}>
                  {saveError}
                </span>
              )}
              {saveOk && (
                <span
                  className="text-xs flex items-center gap-1"
                  style={{ color: "hsl(142 71% 55%)" }}
                >
                  <CheckCircle size={13} />
                  Saved
                </span>
              )}
            </div>
          </form>
        </>
      )}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

export default function AdminCostsPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<CostData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<"forbidden" | "server" | null>(null);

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
        const res = await fetch(`/api/admin/costs?${params.toString()}`, {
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
        const json = (await res.json()) as CostData;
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

  const today = formatYmd(new Date());

  const rangeControls = (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        applyDraftRange();
      }}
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
      >
        Apply
      </button>
      {draftError && (
        <span className="text-xs self-center" style={{ color: "hsl(38 92% 60%)" }}>
          {draftError}
        </span>
      )}
    </form>
  );

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading && data === null && errorKind === null) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin" style={{ color: "hsl(250 100% 65%)" }} size={28} />
      </div>
    );
  }

  // ── Forbidden ──────────────────────────────────────────────────────────────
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

  // ── Server error ───────────────────────────────────────────────────────────
  if (errorKind === "server" || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <AlertTriangle size={40} style={{ color: "hsl(38 92% 50%)" }} />
        <h2 className="text-xl font-bold" style={{ color: "hsl(0 0% 92%)" }}>
          Failed to load cost data
        </h2>
        <p className="text-sm" style={{ color: "hsl(240 5% 55%)" }}>
          Check the API server logs for details.
        </p>
      </div>
    );
  }

  // ── Dashboard ──────────────────────────────────────────────────────────────
  const { summary, byDay, byCallType, byModel, unknownModels } = data;
  const hasUnknown = unknownModels.length > 0;
  // Cost data is available whenever there are calls with known-priced models.
  const hasCostData =
    summary.estimatedCostUsd !== null && (summary.estimatedCostUsd > 0 || summary.totalCalls === 0);
  const noData = summary.totalCalls === 0;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-[50vh] space-y-8">
      {/* Header */}
      <div className="flex items-start gap-3 flex-wrap">
        <DollarSign size={22} style={{ color: "hsl(142 71% 55%)" }} />
        <div>
          <Link
            href="/admin"
            style={{ color: "hsl(240 5% 50%)", fontSize: "0.75rem" }}
            className="inline-block hover:opacity-80 transition-opacity mb-1"
          >
            ← Admin Dashboard
          </Link>
          <h1 className="text-xl font-bold" style={{ color: "hsl(0 0% 96%)" }}>
            AI Cost Dashboard
          </h1>
          <p className="text-sm mt-0.5" style={{ color: "hsl(240 5% 55%)" }}>
            {data.from} → {data.to} · {data.windowDays} days
            {data.clamped && (
              <span style={{ color: "hsl(38 92% 60%)" }}> · window clamped to 90 days</span>
            )}
          </p>
        </div>
        <div className="ml-auto">{rangeControls}</div>
        {noData && (
          <div
            className="w-full flex items-center gap-2 text-xs px-3 py-1.5 rounded-md"
            style={{
              background: "hsl(240 10% 12%)",
              color: "hsl(240 5% 55%)",
              border: "1px solid hsl(240 10% 18%)",
            }}
          >
            <TrendingUp size={12} />
            No cost events recorded in this window
          </div>
        )}
      </div>

      {/* Unknown models warning */}
      <UnknownModelsBanner models={unknownModels} />

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <CostStatCard
          label={`Est. total spend${hasUnknown ? " (partial)" : ""}`}
          value={formatUsd(summary.estimatedCostUsd)}
        />
        <StatCard label="Total calls" value={summary.totalCalls.toLocaleString()} />
        <StatCard
          label="Total tokens"
          value={formatTokens(summary.totalTokens)}
          sub={`${formatTokens(summary.totalInputTokens)} in · ${formatTokens(summary.totalOutputTokens)} out`}
        />
        <StatCard
          label="Platform calls"
          value={summary.platformCalls.toLocaleString()}
          sub="billed to platform"
        />
        <StatCard
          label="BYOK calls"
          value={summary.byokCalls.toLocaleString()}
          sub="user's own API key"
        />
      </div>

      {/* Daily chart */}
      <SectionCard
        title="Daily usage"
        description="Bars show total tokens per day. Hover for call count and estimated cost."
      >
        <DayCostChart data={byDay} hasCostData={hasCostData} />
      </SectionCard>

      {/* By call type */}
      <SectionCard
        title="By call type"
        description="Sorted by total token volume. Cost is the partial sum across models with known pricing in each bucket."
      >
        <CallTypeTable rows={byCallType} />
      </SectionCard>

      {/* By model */}
      <SectionCard
        title="By model (top 20)"
        description='All catalog models have known pricing. A "no pricing" badge appears only for unrecognised third-party model IDs.'
      >
        <ModelTable rows={byModel} unknownModels={unknownModels} />
      </SectionCard>

      {/* Cost alert settings */}
      <CostAlertSettings getToken={getToken} />
    </div>
  );
}
