"use server";

import { requireAuthUser } from "@/lib/auth/session";
import {
  loadDashboardChartData,
  type ChartDateRange,
  type TimeSeriesPoint,
  type CategoryPoint,
  type OperationalChartData,
  type PersonalChartData,
  type DashboardChartData,
} from "@/lib/dashboard/charts";

export type {
  ChartDateRange,
  TimeSeriesPoint,
  CategoryPoint,
  OperationalChartData,
  PersonalChartData,
  DashboardChartData,
};

export async function getDashboardChartDataAction(
  range: ChartDateRange = "30d"
): Promise<DashboardChartData> {
  const { appUser } = await requireAuthUser();
  return loadDashboardChartData(appUser, range);
}
