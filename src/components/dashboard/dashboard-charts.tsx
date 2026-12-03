"use client";

import React, { useState, useTransition } from "react";
import { BarChart3, Loader2 } from "lucide-react";
import {
  getDashboardChartDataAction,
  type ChartDateRange,
  type DashboardChartData,
} from "@/app/actions/dashboard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

interface DashboardChartsProps {
  initialData: DashboardChartData;
}

const RANGE_OPTIONS: Array<{ value: ChartDateRange; label: string }> = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "3m", label: "3M" },
  { value: "6m", label: "6M" },
];

export function DashboardCharts({ initialData }: DashboardChartsProps) {
  const [data, setData] = useState<DashboardChartData>(initialData);
  const [range, setRange] = useState<ChartDateRange>(initialData.range);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleRangeChange = (nextRange: ChartDateRange) => {
    if (nextRange === range) return;
    setRange(nextRange);
    setError(null);
    startTransition(async () => {
      try {
        const res = await getDashboardChartDataAction(nextRange);
        setData(res);
      } catch {
        setError("Unable to load chart data for the selected period.");
      }
    });
  };

  const maxVal = Math.max(
    1,
    ...data.series.flatMap((p) => [p.issued, p.returned])
  );
  const hasSeriesActivity = data.series.some((p) => p.issued > 0 || p.returned > 0);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Main Activity Bar Chart */}
      <Card className="lg:col-span-2 border border-zinc-200 dark:border-zinc-800">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <BarChart3 className="size-4 text-zinc-500" />
              {data.kind === "operational"
                ? "Circulation Activity"
                : "My Borrowing Activity"}
            </CardTitle>
            <CardDescription className="text-xs">
              {data.kind === "operational"
                ? "Books issued vs. returned over time"
                : "Your personal checkouts and returns"}
            </CardDescription>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            {isPending && <Loader2 className="size-3.5 animate-spin text-zinc-400 mx-1.5" />}
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleRangeChange(opt.value)}
                aria-pressed={range === opt.value}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  range === opt.value
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          {error ? (
            <div className="py-10 text-center text-xs text-zinc-700 dark:text-zinc-300">
              {error}
            </div>
          ) : !hasSeriesActivity ? (
            <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No borrowing or return activity recorded for this period.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Legend */}
              <div className="flex items-center gap-4 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-zinc-900 dark:bg-zinc-100" />
                  Issued
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-zinc-400 dark:bg-zinc-600" />
                  Returned
                </span>
              </div>

              {/* Responsive Bar Grid with Monochromatic Hover Tooltips */}
              <div
                className="grid items-end gap-2 h-40 pt-6 border-b border-zinc-200 dark:border-zinc-800"
                style={{ gridTemplateColumns: `repeat(${data.series.length}, minmax(0, 1fr))` }}
                role="img"
                aria-label="Borrowing and return activity bar chart"
              >
                {data.series.map((point) => {
                  const issuedPct = Math.round((point.issued / maxVal) * 100);
                  const returnedPct = Math.round((point.returned / maxVal) * 100);
                  return (
                    <div
                      key={point.label}
                      className="group relative flex flex-col items-center h-full justify-end gap-1"
                    >
                      {/* Hover Tooltip */}
                      <div className="pointer-events-none absolute -top-2 z-20 hidden group-hover:flex flex-col items-center rounded-md border border-zinc-200 bg-zinc-900 px-2 py-1 text-[10px] text-white shadow-md whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
                        <span className="font-semibold">{point.label}</span>
                        <span>Issued: {point.issued} · Returned: {point.returned}</span>
                      </div>

                      <div className="flex items-end justify-center gap-1 w-full h-32 rounded-t-sm transition-colors group-hover:bg-zinc-100/60 dark:group-hover:bg-zinc-800/40">
                        <div
                          className="w-3 sm:w-4 rounded-t-sm bg-zinc-900 dark:bg-zinc-100 transition-all duration-200"
                          style={{ height: `${point.issued > 0 ? Math.max(8, issuedPct) : 0}%` }}
                        />
                        <div
                          className="w-3 sm:w-4 rounded-t-sm bg-zinc-400 dark:bg-zinc-600 transition-all duration-200"
                          style={{ height: `${point.returned > 0 ? Math.max(8, returnedPct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                className="grid gap-2 text-center"
                style={{ gridTemplateColumns: `repeat(${data.series.length}, minmax(0, 1fr))` }}
              >
                {data.series.map((point) => (
                  <div key={point.label} className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    <div>{point.label}</div>
                    <div className="text-[10px] font-mono text-zinc-400">
                      {point.issued}/{point.returned}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Secondary Monochromatic Breakdown Card */}
      <Card className="border border-zinc-200 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            {data.kind === "operational" ? "Inventory & Top Categories" : "Loan Status Summary"}
          </CardTitle>
          <CardDescription className="text-xs">
            {data.kind === "operational"
              ? "Physical copy distribution"
              : "Your lifetime borrowing breakdown"}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {data.kind === "operational" ? (
            <>
              {(() => {
                const { available, borrowed, reserved, other } = data.copyBreakdown;
                const total = Math.max(1, available + borrowed + reserved + other);
                const items = [
                  { label: "Available", value: available, pct: Math.round((available / total) * 100), bar: "bg-zinc-900 dark:bg-zinc-100" },
                  { label: "Borrowed", value: borrowed, pct: Math.round((borrowed / total) * 100), bar: "bg-zinc-600 dark:bg-zinc-400" },
                  { label: "Reserved", value: reserved, pct: Math.round((reserved / total) * 100), bar: "bg-zinc-400 dark:bg-zinc-600" },
                ];
                return (
                  <div className="space-y-2.5">
                    {items.map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-zinc-600 dark:text-zinc-400">{item.label}</span>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {item.value} ({item.pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <div className={`h-full rounded-full ${item.bar}`} style={{ width: `${item.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Top Categories
                </p>
                {data.topCategories.length === 0 ? (
                  <p className="text-xs text-zinc-500">No category circulation yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.topCategories.map((cat) => (
                      <div key={cat.name} className="flex items-center justify-between text-xs">
                        <span className="truncate text-zinc-700 dark:text-zinc-300">{cat.name}</span>
                        <span className="font-mono text-zinc-500">{cat.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            (() => {
              const { active, returned, overdue } = data.totals;
              const total = Math.max(1, active + returned + overdue);
              const rows = [
                { label: "Active Loans", value: active, pct: Math.round((active / total) * 100), bar: "bg-zinc-900 dark:bg-zinc-100" },
                { label: "Returned", value: returned, pct: Math.round((returned / total) * 100), bar: "bg-zinc-500 dark:bg-zinc-400" },
                { label: "Overdue", value: overdue, pct: Math.round((overdue / total) * 100), bar: "bg-zinc-700 dark:bg-zinc-300" },
              ];
              return (
                <div className="space-y-3">
                  {rows.map((r) => (
                    <div key={r.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-600 dark:text-zinc-400">{r.label}</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {r.value}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div className={`h-full rounded-full ${r.bar}`} style={{ width: `${r.pct}%` }} />
                      </div>
                    </div>
                  ))}
                  <p className="pt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Total recorded loans:{" "}
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {active + returned + overdue}
                    </span>
                  </p>
                </div>
              );
            })()
          )}
        </CardContent>
      </Card>
    </div>
  );
}
