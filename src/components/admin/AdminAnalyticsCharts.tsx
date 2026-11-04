"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type TrendDataPoint = {
  label: string;
  created: number;
  resolved: number;
};

export type ResolverDataPoint = {
  name: string;
  resolvedCount: number;
};

export type StatusDataPoint = {
  status: string;
  count: number;
};

export type HourlyTrafficDataPoint = {
  hourLabel: string;
  count: number;
};

export type WeekdayTrafficDataPoint = {
  weekday: string;
  count: number;
};

const statusColors = ["#111827", "#0f766e", "#2563eb", "#d97706", "#16a34a", "#dc2626"];

const statusLabelMap: Record<string, string> = {
  NEW: "New",
  ASSIGNED: "Assigned",
  INPROG: "In Progress",
  CHECKING: "Checking",
  ANSWERED: "Answered",
};

type ChartContainerProps = {
  title: string;
  subtitle: string;
  children: React.ReactNode;
};

function ChartContainer({ title, subtitle, children }: ChartContainerProps) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6">
      <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">Analytics</p>
      <h2 className="mt-2 text-xl font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-zinc-600">{subtitle}</p>
      <div className="mt-5 h-72">{children}</div>
    </div>
  );
}

type TrendChartProps = {
  data: TrendDataPoint[];
  title: string;
  subtitle: string;
};

export const TicketTrendChart = React.memo(function TicketTrendChart({ data, title, subtitle }: TrendChartProps) {
  return (
    <ChartContainer title={title} subtitle={subtitle}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="4 4" stroke="#e4e4e7" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#71717a" }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#71717a" }} />
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e7" }} />
          <Legend />
          <Line
            type="monotone"
            dataKey="created"
            name="Created"
            stroke="#0284c7"
            strokeWidth={3}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="resolved"
            name="Resolved"
            stroke="#16a34a"
            strokeWidth={3}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
});

type ResolverChartProps = {
  data: ResolverDataPoint[];
};

export const TopResolverBarChart = React.memo(function TopResolverBarChart({ data }: ResolverChartProps) {
  return (
    <ChartContainer
      title="Top resolver per week"
      subtitle="Comparison of resolved ticket counts for top agents."
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 28 }}>
          <CartesianGrid strokeDasharray="4 4" stroke="#e4e4e7" />
          <XAxis
            dataKey="name"
            angle={-20}
            textAnchor="end"
            interval={0}
            height={60}
            tick={{ fontSize: 11, fill: "#71717a" }}
          />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#71717a" }} />
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e7" }} />
          <Bar dataKey="resolvedCount" fill="#111827" radius={[8, 8, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
});

type StatusPieChartProps = {
  data: StatusDataPoint[];
};

export const TicketStatusPieChart = React.memo(function TicketStatusPieChart({ data }: StatusPieChartProps) {
  const normalized = data.filter((item) => item.count > 0);

  return (
    <ChartContainer
      title="Status distribution"
      subtitle="Current composition of active and resolved ticket statuses."
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e7" }} />
          <Legend
            formatter={(value) => statusLabelMap[value as string] ?? value}
            wrapperStyle={{ fontSize: 12 }}
          />
          <Pie
            data={normalized}
            dataKey="count"
            nameKey="status"
            cx="50%"
            cy="45%"
            outerRadius={95}
            innerRadius={50}
            paddingAngle={2}
            isAnimationActive={false}
          >
            {normalized.map((entry, index) => (
              <Cell key={`${entry.status}-${index}`} fill={statusColors[index % statusColors.length]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
});

type HourlyTrafficBarChartProps = {
  data: HourlyTrafficDataPoint[];
};

export const HourlyTrafficBarChart = React.memo(function HourlyTrafficBarChart({ data }: HourlyTrafficBarChartProps) {
  return (
    <ChartContainer
      title="Peak hour distribution"
      subtitle="Ticket creation distribution by hour (WIB) across the last 30 days."
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="4 4" stroke="#e4e4e7" />
          <XAxis dataKey="hourLabel" tick={{ fontSize: 10, fill: "#71717a" }} interval={1} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#71717a" }} />
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e7" }} />
          <Bar dataKey="count" name="Tickets" fill="#0f766e" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
});

type WeekdayTrafficBarChartProps = {
  data: WeekdayTrafficDataPoint[];
};

export const WeekdayTrafficBarChart = React.memo(function WeekdayTrafficBarChart({ data }: WeekdayTrafficBarChartProps) {
  return (
    <ChartContainer
      title="Peak day distribution"
      subtitle="Ticket creation distribution by day across the last 30 days."
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="4 4" stroke="#e4e4e7" />
          <XAxis dataKey="weekday" tick={{ fontSize: 12, fill: "#71717a" }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#71717a" }} />
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e7" }} />
          <Bar dataKey="count" name="Tickets" fill="#1d4ed8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
});
