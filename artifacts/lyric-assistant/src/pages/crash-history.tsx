import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "wouter";
import {
  AlertTriangle,
  Loader2,
  ShieldAlert,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Filter,
  Zap,
} from "lucide-react";

interface CrashEntry {
  timestamp: string;
  command: string;
  reason: string;
  uptimeSeconds: number;
  backoffSeconds: number;
  crashCount: number;
  outputLines?: string[];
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

function shortCommand(cmd: string): string {
  const parts = cmd.split(" ");
  const filterIdx = parts.indexOf("--filter");
  if (filterIdx !== -1 && parts[filterIdx + 1]) {
    return parts[filterIdx + 1].replace(/^@workspace\//, "");
  }
  return parts[parts.length - 1] ?? cmd;
}

const STORM_COLORS = [
  "hsl(210 80% 50%)",
  "hsl(280 70% 55%)",
  "hsl(160 60% 45%)",
  "hsl(340 70% 55%)",
];

function buildAiReport(entry: CrashEntry): string {
  const lines = [
    "Crash report — paste into your AI assistant",
    "",
    `Timestamp:   ${entry.timestamp}`,
    `Command:     ${entry.command}`,
    `Reason:      ${entry.reason}`,
    `Uptime:      ${formatUptime(entry.uptimeSeconds)}`,
    `Crash count: ${entry.crashCount}`,
    `Backoff:     ${entry.backoffSeconds}s`,
    "",
    "--- Process output ---",
  ];
  if (entry.outputLines && entry.outputLines.length > 0) {
    lines.push(...entry.outputLines);
  } else {
    lines.push("(output not captured — predates this feature)");
  }
  return lines.join("\n");
}

interface DayBar {
  label: string;
  date: string;
  total: number;
  byCommand: Record<string, number>;
}

function buildChartData(entries: CrashEntry[]): DayBar[] {
  const now = new Date();
  const bars: DayBar[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dateStr = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { weekday: "short" });
    const dayEntries = entries.filter((e) => e.timestamp.startsWith(dateStr));
    const byCommand: Record<string, number> = {};
    for (const e of dayEntries) {
      byCommand[e.command] = (byCommand[e.command] ?? 0) + 1;
    }
    bars.push({ label, date: dateStr, total: dayEntries.length, byCommand });
  }
  return bars;
}

function computeStormGroups(entries: CrashEntry[]): number[] {
  const groups = new Array<number>(entries.length).fill(-1);
  let stormIdx = 0;
  let i = 0;
  while (i < entries.length) {
    let j = i + 1;
    while (j < entries.length) {
      const a = new Date(entries[j - 1].timestamp).getTime();
      const b = new Date(entries[j].timestamp).getTime();
      if (Math.abs(a - b) <= 60_000) {
        j++;
      } else {
        break;
      }
    }
    if (j - i >= 2) {
      for (let k = i; k < j; k++) {
        groups[k] = stormIdx;
      }
      stormIdx++;
    }
    i = j;
  }
  return groups;
}

export default function CrashHistoryPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<CrashLogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<"forbidden" | "server" | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [commandFilter, setCommandFilter] = useState<string>("");
  const [reasonFilter, setReasonFilter] = useState<string>("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorKind(null);
      setExpandedIdx(null);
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

  const copyForAi = useCallback(async (entry: CrashEntry, idx: number) => {
    try {
      await navigator.clipboard.writeText(buildAiReport(entry));
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((prev) => (prev === idx ? null : prev)), 2000);
    } catch {}
  }, []);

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

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekAgoStr = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const crashesToday = entries.filter((e) => e.timestamp.startsWith(todayStr)).length;
  const crashesThisWeek = entries.filter((e) => e.timestamp >= weekAgoStr).length;
  const commandCounts: Record<string, number> = {};
  for (const e of entries) {
    commandCounts[e.command] = (commandCounts[e.command] ?? 0) + 1;
  }
  const topCommand = Object.entries(commandCounts).sort((a, b) => b[1] - a[1])[0];
  const mostCrashedLabel = topCommand ? shortCommand(topCommand[0]) : "—";

  const distinctCommands = [...new Set(entries.map((e) => e.command))];
  const commandColors: Record<string, string> = {};
  distinctCommands.forEach((cmd, i) => {
    const hues = [250, 160, 340, 210, 50];
    commandColors[cmd] = `hsl(${hues[i % hues.length]} 70% 55%)`;
  });

  const chartData = buildChartData(entries);
  const chartMax = Math.max(1, ...chartData.map((d) => d.total));

  const filtered = entries.filter((e) => {
    if (commandFilter && e.command !== commandFilter) return false;
    if (reasonFilter && !e.reason.toLowerCase().includes(reasonFilter.toLowerCase())) return false;
    return true;
  });

  const stormGroups = computeStormGroups(filtered);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-[50vh]" style={{ color: "hsl(0 0% 92%)" }}>
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link
            href="/admin"
            style={{ color: "hsl(240 5% 50%)", fontSize: "0.75rem" }}
            className="inline-block hover:opacity-80 transition-opacity mb-2"
          >
            ← Admin Dashboard
          </Link>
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

      <div
        className="grid grid-cols-3 gap-3 mb-6 rounded-lg p-4"
        style={{ background: "hsl(240 10% 10%)", border: "1px solid hsl(240 10% 18%)" }}
      >
        <div className="text-center">
          <div className="text-2xl font-bold tabular-nums" style={{ color: "hsl(38 95% 65%)" }}>
            {crashesToday}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "hsl(240 5% 50%)" }}>
            Today
          </div>
        </div>
        <div
          className="text-center"
          style={{
            borderLeft: "1px solid hsl(240 10% 18%)",
            borderRight: "1px solid hsl(240 10% 18%)",
          }}
        >
          <div className="text-2xl font-bold tabular-nums" style={{ color: "hsl(38 95% 65%)" }}>
            {crashesThisWeek}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "hsl(240 5% 50%)" }}>
            This week
          </div>
        </div>
        <div className="text-center">
          <div
            className="text-sm font-semibold font-mono truncate px-2"
            style={{ color: "hsl(250 100% 72%)" }}
            title={topCommand?.[0] ?? "—"}
          >
            {mostCrashedLabel}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "hsl(240 5% 50%)" }}>
            Most crashed
          </div>
        </div>
      </div>

      {entries.length > 0 && (
        <div
          className="rounded-lg p-4 mb-6"
          style={{ background: "hsl(240 10% 10%)", border: "1px solid hsl(240 10% 18%)" }}
        >
          <div className="text-xs font-medium mb-4" style={{ color: "hsl(240 5% 50%)" }}>
            Crashes per day — last 7 days
          </div>
          <div className="flex items-end gap-2" style={{ height: "88px" }}>
            {chartData.map((day) => {
              const pct = day.total === 0 ? 0 : Math.max(5, (day.total / chartMax) * 100);
              return (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-1">
                  <div
                    className="w-full relative flex flex-col justify-end"
                    style={{ height: "64px" }}
                  >
                    {day.total === 0 ? (
                      <div
                        className="w-full rounded-sm"
                        style={{ height: "3px", background: "hsl(240 10% 18%)" }}
                      />
                    ) : distinctCommands.length <= 1 ? (
                      <div
                        className="w-full rounded-sm"
                        style={{
                          height: `${pct}%`,
                          background: "hsl(38 95% 55%)",
                          minHeight: "4px",
                        }}
                        title={`${day.total} crash${day.total === 1 ? "" : "es"}`}
                      />
                    ) : (
                      <div
                        className="w-full rounded-sm overflow-hidden flex flex-col-reverse"
                        style={{ height: `${pct}%`, minHeight: "4px" }}
                        title={`${day.total} crash${day.total === 1 ? "" : "es"}`}
                      >
                        {Object.entries(day.byCommand).map(([cmd, count]) => (
                          <div
                            key={cmd}
                            style={{
                              flex: count,
                              background: commandColors[cmd] ?? "hsl(38 95% 55%)",
                            }}
                          />
                        ))}
                      </div>
                    )}
                    {day.total > 0 && (
                      <div
                        className="absolute w-full text-center font-mono"
                        style={{
                          color: "hsl(240 5% 60%)",
                          fontSize: "10px",
                          top: "-14px",
                        }}
                      >
                        {day.total}
                      </div>
                    )}
                  </div>
                  <div
                    className="text-center"
                    style={{ color: "hsl(240 5% 45%)", fontSize: "10px" }}
                  >
                    {day.label}
                  </div>
                </div>
              );
            })}
          </div>
          {distinctCommands.length > 1 && (
            <div className="flex flex-wrap gap-3 mt-3">
              {distinctCommands.map((cmd) => (
                <div key={cmd} className="flex items-center gap-1.5">
                  <div
                    className="rounded-full flex-shrink-0"
                    style={{
                      width: "8px",
                      height: "8px",
                      background: commandColors[cmd] ?? "hsl(38 95% 55%)",
                    }}
                  />
                  <span style={{ color: "hsl(240 5% 55%)", fontSize: "11px" }}>
                    {shortCommand(cmd)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {entries.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-3 mb-4 p-3 rounded-lg"
          style={{ background: "hsl(240 10% 10%)", border: "1px solid hsl(240 10% 18%)" }}
        >
          <Filter size={13} style={{ color: "hsl(240 5% 45%)" }} />
          <select
            value={commandFilter}
            onChange={(e) => {
              setCommandFilter(e.target.value);
              setExpandedIdx(null);
            }}
            className="text-sm rounded-md px-2 py-1"
            style={{
              background: "hsl(240 10% 14%)",
              color: "hsl(0 0% 80%)",
              border: "1px solid hsl(240 10% 22%)",
            }}
          >
            <option value="">All commands</option>
            {distinctCommands.map((cmd) => (
              <option key={cmd} value={cmd}>
                {shortCommand(cmd)}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Filter by reason…"
            value={reasonFilter}
            onChange={(e) => {
              setReasonFilter(e.target.value);
              setExpandedIdx(null);
            }}
            className="text-sm rounded-md px-2 py-1 flex-1 min-w-0"
            style={{
              background: "hsl(240 10% 14%)",
              color: "hsl(0 0% 80%)",
              border: "1px solid hsl(240 10% 22%)",
            }}
          />
          {(commandFilter || reasonFilter) && (
            <button
              onClick={() => {
                setCommandFilter("");
                setReasonFilter("");
                setExpandedIdx(null);
              }}
              className="text-xs px-2 py-1 rounded"
              style={{ color: "hsl(240 5% 50%)", background: "hsl(240 10% 16%)" }}
            >
              Clear
            </button>
          )}
          {(commandFilter || reasonFilter) && (
            <span className="text-xs" style={{ color: "hsl(240 5% 45%)" }}>
              {filtered.length} result{filtered.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
      )}

      {entries.length === 0 ? (
        <div
          className="rounded-lg border p-12 text-center"
          style={{ borderColor: "hsl(240 10% 18%)", background: "hsl(240 10% 10%)" }}
        >
          <AlertTriangle size={36} className="mx-auto mb-3" style={{ color: "hsl(240 5% 40%)" }} />
          <p style={{ color: "hsl(240 5% 55%)" }}>No crash events have been logged yet.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-lg border p-8 text-center"
          style={{ borderColor: "hsl(240 10% 18%)", background: "hsl(240 10% 10%)" }}
        >
          <p style={{ color: "hsl(240 5% 55%)" }}>No crashes match the current filters.</p>
        </div>
      ) : (
        <div
          className="rounded-lg border overflow-hidden"
          style={{ borderColor: "hsl(240 10% 18%)" }}
        >
          {filtered.map((entry, idx) => {
            const isExpanded = expandedIdx === idx;
            const isCB = entry.reason.startsWith("circuit-breaker-trip:");
            const stormGroup = stormGroups[idx];
            const inStorm = stormGroup >= 0;
            const stormColor = inStorm ? STORM_COLORS[stormGroup % STORM_COLORS.length] : null;
            const isFirstInStorm = inStorm && (idx === 0 || stormGroups[idx - 1] !== stormGroup);
            const isLastInStorm =
              inStorm && (idx === filtered.length - 1 || stormGroups[idx + 1] !== stormGroup);

            return (
              <div key={`${entry.timestamp}-${idx}`}>
                {isFirstInStorm && (
                  <div
                    className="px-4 py-1 text-xs font-medium flex items-center gap-1.5"
                    style={{
                      background: `${stormColor}18`,
                      borderTop: `1px solid ${stormColor}40`,
                      color: stormColor ?? undefined,
                    }}
                  >
                    <Zap size={11} />
                    Crash storm
                  </div>
                )}
                <div
                  style={{
                    borderTop:
                      idx === 0 && !isFirstInStorm ? undefined : "1px solid hsl(240 10% 16%)",
                    background: isCB
                      ? "hsl(38 60% 9%)"
                      : inStorm
                        ? `${stormColor}08`
                        : idx % 2 === 0
                          ? "hsl(240 10% 9%)"
                          : "hsl(240 10% 10.5%)",
                    borderLeft: inStorm ? `3px solid ${stormColor}60` : "3px solid transparent",
                  }}
                >
                  <button
                    className="w-full text-left"
                    onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                    aria-expanded={isExpanded}
                  >
                    <div className="flex items-center gap-1 px-3 py-2.5 text-sm">
                      <span style={{ color: "hsl(240 5% 40%)", flexShrink: 0, width: "16px" }}>
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </span>

                      <span
                        className="font-mono tabular-nums w-7 text-right flex-shrink-0"
                        style={{ color: "hsl(240 5% 45%)" }}
                      >
                        {entry.crashCount}
                      </span>

                      <span
                        className="whitespace-nowrap ml-2 flex-shrink-0"
                        style={{ color: "hsl(0 0% 80%)", minWidth: "130px" }}
                      >
                        {formatTs(entry.timestamp)}
                      </span>

                      <span className="ml-2 flex-1 min-w-0 flex items-center gap-2">
                        {isCB && (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded flex-shrink-0"
                            style={{
                              background: "hsl(38 80% 22%)",
                              color: "hsl(38 95% 70%)",
                              border: "1px solid hsl(38 60% 35%)",
                            }}
                          >
                            <Zap size={10} />
                            CB trip
                          </span>
                        )}
                        <span
                          className="truncate"
                          style={{ color: isCB ? "hsl(38 95% 65%)" : "hsl(38 80% 65%)" }}
                        >
                          {entry.reason}
                        </span>
                      </span>

                      <span
                        className="font-mono tabular-nums text-xs ml-2 flex-shrink-0 hidden md:inline"
                        style={{ color: "hsl(240 5% 50%)" }}
                      >
                        {formatUptime(entry.uptimeSeconds)}
                      </span>

                      <span
                        className="font-mono tabular-nums text-xs ml-2 flex-shrink-0 hidden md:inline"
                        style={{ color: "hsl(240 5% 45%)" }}
                      >
                        {entry.backoffSeconds}s↩
                      </span>

                      <span
                        className="font-mono text-xs ml-2 flex-shrink-0 hidden lg:inline truncate max-w-[140px]"
                        style={{ color: "hsl(240 5% 40%)" }}
                        title={entry.command}
                      >
                        {shortCommand(entry.command)}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      className="mx-3 mb-3 rounded-md overflow-hidden"
                      style={{ border: "1px solid hsl(240 10% 20%)" }}
                    >
                      <div
                        className="flex items-center justify-between px-3 py-2"
                        style={{
                          background: "hsl(240 10% 12%)",
                          borderBottom: "1px solid hsl(240 10% 20%)",
                        }}
                      >
                        <div className="text-xs" style={{ color: "hsl(240 5% 50%)" }}>
                          {entry.outputLines && entry.outputLines.length > 0
                            ? `Process output — ${entry.outputLines.length} line${entry.outputLines.length === 1 ? "" : "s"}`
                            : "Process output"}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void copyForAi(entry, idx);
                          }}
                          className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md font-medium transition-colors"
                          style={{
                            background: copiedIdx === idx ? "hsl(160 60% 18%)" : "hsl(240 10% 18%)",
                            color: copiedIdx === idx ? "hsl(160 60% 60%)" : "hsl(0 0% 75%)",
                            border:
                              copiedIdx === idx
                                ? "1px solid hsl(160 60% 30%)"
                                : "1px solid hsl(240 10% 26%)",
                          }}
                        >
                          {copiedIdx === idx ? (
                            <>
                              <Check size={11} />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy size={11} />
                              Copy for AI
                            </>
                          )}
                        </button>
                      </div>
                      {entry.outputLines && entry.outputLines.length > 0 ? (
                        <pre
                          className="text-xs p-3 overflow-auto font-mono leading-relaxed"
                          style={{
                            background: "hsl(240 12% 7%)",
                            color: "hsl(120 20% 70%)",
                            maxHeight: "300px",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-all",
                          }}
                        >
                          {entry.outputLines.join("\n")}
                        </pre>
                      ) : (
                        <div
                          className="px-3 py-4 text-xs font-mono italic"
                          style={{ background: "hsl(240 12% 7%)", color: "hsl(240 5% 40%)" }}
                        >
                          Output not captured — predates this feature
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {isLastInStorm && (
                  <div
                    style={{
                      height: "2px",
                      background: `${stormColor}30`,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
