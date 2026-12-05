"use client";

import React, { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesPrimitive,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type SeriesAttachedParameter,
  type SeriesMarker,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";

/**
 * TradingView Lightweight Charts, themed for Wickless: candles or lines on a real time axis,
 * horizontal price lines (entry, liquidation), a shaded price band, markers and extra panes.
 * Times are unix seconds.
 */

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface LineSpec {
  data: { time: number; value: number }[];
  color: string;
  title?: string;
  pane?: number;
  area?: boolean;
  lineWidth?: 1 | 2 | 3;
  /** Decimal places on the axis. */
  precision?: number;
  dashed?: boolean;
  points?: boolean;
}

export interface PriceLineSpec {
  price: number;
  color: string;
  title: string;
  style?: "solid" | "dashed" | "dotted";
}

export interface MarkerSpec {
  time: number;
  position: "aboveBar" | "belowBar" | "inBar";
  color: string;
  shape: "arrowUp" | "arrowDown" | "circle" | "square";
  text?: string;
}

export interface TradingChartProps {
  height: number;
  candles?: Candle[];
  lines?: LineSpec[];
  priceLines?: PriceLineSpec[];
  band?: { low: number; high: number };
  markers?: MarkerSpec[];
  /** Relative pane heights, e.g. [3, 1]. */
  panes?: number[];
  /** Show seconds-resolution clock times (true) or dates. */
  intraday?: boolean;
  precision?: number;
  /** Use 0..n-1 as the x axis and label each step with these names instead of clock times. */
  stepLabels?: string[];
  className?: string;
}

const THEME = {
  text: "#586276",
  grid: "#11151e",
  border: "#252c3a",
  up: "#25d695",
  down: "#ff5a5f",
  band: "#ffb224",
};

const STYLE = { solid: LineStyle.Solid, dashed: LineStyle.Dashed, dotted: LineStyle.Dotted } as const;

/** Shades the band between two prices across the whole pane. */
class BandPrimitive implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<SeriesType> | null = null;
  private chart: IChartApi | null = null;
  constructor(
    private low: number,
    private high: number
  ) {}
  attached(param: SeriesAttachedParameter<Time>) {
    this.series = param.series;
    this.chart = param.chart as IChartApi;
  }
  detached() {
    this.series = null;
  }
  paneViews(): readonly IPrimitivePaneView[] {
    const getSeries = () => this.series;
    const { low, high } = this;
    const renderer: IPrimitivePaneRenderer = {
      draw() {},
      drawBackground(target) {
        const s = getSeries();
        if (!s) return;
        const y1 = s.priceToCoordinate(high);
        const y2 = s.priceToCoordinate(low);
        if (y1 === null || y2 === null) return;
        target.useBitmapCoordinateSpace(({ context, bitmapSize, verticalPixelRatio }) => {
          const top = Math.min(y1, y2) * verticalPixelRatio;
          const h = Math.abs(y2 - y1) * verticalPixelRatio;
          context.fillStyle = "rgba(255,178,36,0.1)";
          context.fillRect(0, top, bitmapSize.width, h);
        });
      },
    };
    return [{ renderer: () => renderer, zOrder: () => "bottom" }];
  }
}

export function TradingChart({ height, candles, lines = [], priceLines = [], band, markers = [], panes, intraday = true, precision = 2, stepLabels, className }: TradingChartProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";
    const chart = createChart(el, {
      height,
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: THEME.text,
        fontFamily: mono,
        fontSize: 11,
        attributionLogo: false,
        panes: { separatorColor: THEME.border, separatorHoverColor: "rgba(255,178,36,0.25)" },
      },
      grid: { vertLines: { color: THEME.grid }, horzLines: { color: THEME.grid } },
      rightPriceScale: { borderColor: THEME.border, scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: {
        borderColor: THEME.border,
        timeVisible: intraday,
        secondsVisible: false,
        rightOffset: stepLabels ? 0.5 : 2,
        ...(stepLabels ? { tickMarkFormatter: (t: Time) => stepLabels[Number(t)] ?? "", fixLeftEdge: true, fixRightEdge: true } : {}),
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#586276", style: LineStyle.Dashed, labelBackgroundColor: "#252c3a" },
        horzLine: { color: "#586276", style: LineStyle.Dashed, labelBackgroundColor: "#252c3a" },
      },
      localization: { priceFormatter: (p: number) => p.toFixed(precision), ...(stepLabels ? { timeFormatter: (t: Time) => stepLabels[Number(t)] ?? "" } : {}) },
    });

    const priceFormat = { type: "price" as const, precision, minMove: 1 / 10 ** precision };
    let main: ISeriesApi<SeriesType> | null = null;
    if (candles?.length) {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: THEME.up,
        downColor: THEME.down,
        borderUpColor: THEME.up,
        borderDownColor: THEME.down,
        wickUpColor: THEME.up,
        wickDownColor: THEME.down,
        priceFormat,
        priceLineColor: THEME.band,
      });
      s.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
      main = s;
    }
    for (const l of lines) {
      const fmt = { type: "price" as const, precision: l.precision ?? precision, minMove: 1 / 10 ** (l.precision ?? precision) };
      const s = l.area
        ? chart.addSeries(
            AreaSeries,
            { lineColor: l.color, topColor: `${l.color}33`, bottomColor: `${l.color}00`, lineWidth: l.lineWidth ?? 2, title: l.title, priceFormat: fmt, lastValueVisible: true, priceLineVisible: false },
            l.pane ?? 0
          )
        : chart.addSeries(
            LineSeries,
            { color: l.color, lineWidth: l.lineWidth ?? 2, title: l.title, priceFormat: fmt, lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, pointMarkersVisible: l.points, pointMarkersRadius: 3 },
            l.pane ?? 0
          );
      s.setData(l.data.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
      if (!main && (l.pane ?? 0) === 0) main = s;
    }
    if (main) {
      for (const p of priceLines) {
        main.createPriceLine({ price: p.price, color: p.color, lineWidth: 1, lineStyle: STYLE[p.style ?? "dashed"], axisLabelVisible: true, title: p.title });
      }
      if (band) main.attachPrimitive(new BandPrimitive(band.low, band.high));
      if (markers.length) {
        createSeriesMarkers(
          main,
          markers.map((m) => ({ ...m, time: m.time as UTCTimestamp }) as SeriesMarker<Time>)
        );
      }
    }
    if (panes && panes.length > 1) {
      const all = chart.panes();
      const total = panes.reduce((a, b) => a + b, 0);
      all.forEach((pane, i) => pane.setHeight(Math.round((height * (panes[i] ?? 1)) / total)));
    }
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [height, candles, lines, priceLines, band, markers, panes, intraday, precision, stepLabels]);

  return <div ref={ref} className={className} style={{ height }} />;
}
