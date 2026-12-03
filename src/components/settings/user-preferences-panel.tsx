"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Sun, Moon, Monitor, Sliders, Bell, Eye, UserCheck, Check } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export interface UserUiPreferences {
  theme: "light" | "dark" | "system";
  density: "comfortable" | "compact";
  defaultChartRange: "7d" | "30d" | "3m" | "6m";
  showCharts: boolean;
  notifications: {
    reservations: boolean;
    dueReminders: boolean;
    overdueAlerts: boolean;
    announcements: boolean;
  };
  accessibility: {
    textSize: "standard" | "large";
    highContrast: boolean;
  };
}

const STORAGE_KEY = "edulibrary_preferences_v1";

const DEFAULT_PREFS: UserUiPreferences = {
  theme: "system",
  density: "comfortable",
  defaultChartRange: "30d",
  showCharts: true,
  notifications: {
    reservations: true,
    dueReminders: true,
    overdueAlerts: true,
    announcements: true,
  },
  accessibility: {
    textSize: "standard",
    highContrast: false,
  },
};

function applyThemeChoice(choice: "light" | "dark" | "system") {
  if (typeof window === "undefined") return;
  if (choice === "dark") {
    document.documentElement.classList.add("dark");
    localStorage.setItem("theme", "dark");
  } else if (choice === "light") {
    document.documentElement.classList.remove("dark");
    localStorage.setItem("theme", "light");
  } else {
    localStorage.removeItem("theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", prefersDark);
  }
  window.dispatchEvent(new Event("storage"));
}

function applyInterfacePrefs(prefs: UserUiPreferences) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.density = prefs.density;
  document.documentElement.dataset.textSize = prefs.accessibility.textSize;
  document.documentElement.dataset.contrast = prefs.accessibility.highContrast ? "high" : "normal";
}

export function UserPreferencesPanel() {
  const [prefs, setPrefs] = useState<UserUiPreferences>(() => {
    if (typeof window === "undefined") return DEFAULT_PREFS;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const themeItem = localStorage.getItem("theme");
      const base = saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
      if (themeItem === "light" || themeItem === "dark") {
        base.theme = themeItem;
      }
      return base;
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    applyInterfacePrefs(prefs);
  }, [prefs]);

  const updatePrefs = (next: UserUiPreferences) => {
    setPrefs(next);
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    applyThemeChoice(next.theme);
    applyInterfacePrefs(next);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Personalization & Preferences
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Customize appearance, interface density, notifications, and accessibility.
          </p>
        </div>
        {savedNotice && (
          <span className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
            <Check className="size-3.5" />
            Saved
          </span>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* A. Appearance */}
        <Card className="border-zinc-200 dark:border-zinc-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Sun className="size-4 text-zinc-500" />
              Appearance
            </CardTitle>
            <CardDescription className="text-xs">
              Choose your preferred theme across all pages.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "light", label: "Light", icon: Sun },
                { id: "dark", label: "Dark", icon: Moon },
                { id: "system", label: "System", icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = prefs.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePrefs({ ...prefs, theme: opt.id })}
                  aria-pressed={active}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 text-xs font-medium transition-colors cursor-pointer ${active
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    }`}
                >
                  <Icon className="size-4" />
                  {opt.label}
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* B. Interface Preferences */}
        <Card className="border-zinc-200 dark:border-zinc-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Sliders className="size-4 text-zinc-500" />
              Interface Preferences
            </CardTitle>
            <CardDescription className="text-xs">
              Adjust layout density and dashboard chart defaults.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">Layout Density</span>
              <div className="flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800">
                {(["comfortable", "compact"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => updatePrefs({ ...prefs, density: d })}
                    className={`rounded-md px-2.5 py-1 capitalize transition-colors cursor-pointer ${prefs.density === d
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-600 dark:text-zinc-400"
                      }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">Default Chart Range</span>
              <select
                value={prefs.defaultChartRange}
                onChange={(e) =>
                  updatePrefs({
                    ...prefs,
                    defaultChartRange: e.target.value as UserUiPreferences["defaultChartRange"],
                  })
                }
                aria-label="Default chart date range"
                className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="3m">Last 3 months</option>
                <option value="6m">Last 6 months</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">Show Dashboard Charts</span>
              <input
                type="checkbox"
                checked={prefs.showCharts}
                onChange={(e) => updatePrefs({ ...prefs, showCharts: e.target.checked })}
                className="size-4 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
            </label>
          </CardContent>
        </Card>

        {/* D. Notification Preferences */}
        <Card className="border-zinc-200 dark:border-zinc-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Bell className="size-4 text-zinc-500" />
              Notification Preferences
            </CardTitle>
            <CardDescription className="text-xs">
              Control which library updates are highlighted for you.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {(
              [
                { key: "reservations", label: "Reservation & Ready-for-Pickup updates" },
                { key: "dueReminders", label: "Upcoming due-date reminders" },
                { key: "overdueAlerts", label: "Overdue notices & fine alerts" },
                { key: "announcements", label: "General library announcements" },
              ] as const
            ).map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-zinc-700 dark:text-zinc-300">{item.label}</span>
                <input
                  type="checkbox"
                  checked={prefs.notifications[item.key]}
                  onChange={(e) =>
                    updatePrefs({
                      ...prefs,
                      notifications: {
                        ...prefs.notifications,
                        [item.key]: e.target.checked,
                      },
                    })
                  }
                  className="size-4 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                />
              </label>
            ))}
          </CardContent>
        </Card>

        {/* E. Accessibility & Account Link */}
        <Card className="border-zinc-200 dark:border-zinc-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Eye className="size-4 text-zinc-500" />
              Accessibility & Account
            </CardTitle>
            <CardDescription className="text-xs">
              Readability options and direct profile management.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">Text Size</span>
              <div className="flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800">
                {(["standard", "large"] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() =>
                      updatePrefs({
                        ...prefs,
                        accessibility: { ...prefs.accessibility, textSize: sz },
                      })
                    }
                    className={`rounded-md px-2.5 py-1 capitalize transition-colors cursor-pointer ${prefs.accessibility.textSize === sz
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-600 dark:text-zinc-400"
                      }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">High-Contrast Borders</span>
              <input
                type="checkbox"
                checked={prefs.accessibility.highContrast}
                onChange={(e) =>
                  updatePrefs({
                    ...prefs,
                    accessibility: { ...prefs.accessibility, highContrast: e.target.checked },
                  })
                }
                className="size-4 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
            </label>

            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <Link href="/profile">
                <Button variant="outline" size="sm" className="w-full justify-center gap-2 text-xs">
                  <UserCheck className="size-3.5" />
                  Manage Profile & Password
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
