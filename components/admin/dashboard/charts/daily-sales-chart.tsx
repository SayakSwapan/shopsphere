"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import ChartCard from "./chart-card";

interface Props {
  data: { day: string; online: number; offline: number; total: number }[];
}

export default function DailySalesChart({ data }: Props) {
  return (
    <ChartCard title="Daily Sales · Last 14 Days">
      <ResponsiveContainer width="100%" height={350}>
        <LineChart data={data}>
          <CartesianGrid stroke="#374151" />
          <XAxis dataKey="day" stroke="#94A3B8" />
          <Tooltip />
          <Legend />
          <Line
            type="monotone"
            dataKey="online"
            name="Online"
            stroke="#34D399"
            strokeWidth={2}
          />
          <Line
            type="monotone"
            dataKey="offline"
            name="Offline"
            stroke="#E879F9"
            strokeWidth={2}
          />
          <Line
            type="monotone"
            dataKey="total"
            name="Combined"
            stroke="#F59E0B"
            strokeWidth={3}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
