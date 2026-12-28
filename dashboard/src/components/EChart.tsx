import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

export function chartTokens(isDark: boolean) {
  return {
    colors: isDark
      ? ["#818cf8", "#2dd4bf", "#fbbf24", "#fb7185", "#60a5fa", "#c084fc", "#f472b6", "#94a3b8"]
      : ["#4f46e5", "#0d9488", "#d97706", "#e11d48", "#0284c7", "#7c3aed", "#db2777", "#64748b"],
    text: isDark ? "#9aa3b8" : "#5b6178",
    strongText: isDark ? "#eef0f8" : "#1b1f33",
    split: isDark ? "rgba(255,255,255,0.07)" : "rgba(20,24,60,0.08)",
    axisLine: isDark ? "rgba(255,255,255,0.10)" : "rgba(20,24,60,0.14)",
    tooltipBg: isDark ? "rgba(17,20,32,0.96)" : "rgba(255,255,255,0.97)",
    tooltipBorder: isDark ? "rgba(255,255,255,0.12)" : "rgba(20,24,60,0.12)",
    tooltipText: isDark ? "#eef0f8" : "#1b1f33",
    pieBorder: isDark ? "rgba(17,20,32,0.9)" : "rgba(255,255,255,0.95)",
    success: isDark ? "#2dd4bf" : "#0d9488",
    info: isDark ? "#818cf8" : "#4f46e5",
    warning: isDark ? "#fbbf24" : "#d97706",
    danger: isDark ? "#fb7185" : "#e11d48",
    muted: isDark ? "#3a4258" : "#d7dbea",
  };
}

export function baseTooltip(isDark: boolean) {
  const t = chartTokens(isDark);
  return {
    backgroundColor: t.tooltipBg,
    borderColor: t.tooltipBorder,
    borderWidth: 1,
    padding: [10, 12],
    textStyle: { color: t.tooltipText, fontSize: 12 },
    extraCssText: "backdrop-filter: blur(10px); border-radius: 12px; box-shadow: 0 12px 32px -12px rgba(0,0,0,0.35);",
  };
}

export default function EChart({
  option,
  height = 280,
  className = "",
}: {
  option: EChartsOption;
  height?: number;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const instance = echarts.init(container.current);
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option as echarts.EChartsCoreOption, true);
  }, [option]);

  return <div ref={container} className={className} style={{ width: "100%", height }} />;
}
