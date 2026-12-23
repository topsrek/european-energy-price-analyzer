import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { ChartBandLabels, ChartBands, type Bands } from '@/components/ChartBands';
import { estimateTextWidth, keepInside, linePath, roundTicks, type Point } from '@/utils/chart-geometry';

/** One row per x position; `timestamp` identifies it. */
export interface PlotRow {
  timestamp: string;
  [key: string]: unknown;
}

export interface PlotSeries {
  /** Property of the rows holding the values. */
  key: string;
  label: string;
  color: string;
  width: number;
  dash?: string;
  /** Id of the axis the values belong to. */
  axis: string;
  /** Mark every value; for series with few points. */
  dots?: boolean;
  /** Listed in the legend but not drawn. */
  hidden?: boolean;
  /** Draw the line across missing values. */
  connectGaps?: boolean;
}

export interface PlotAxis {
  id: string;
  label: string;
  domain: readonly [number, number];
  format: (value: number) => string;
}

/** Horizontal line across the plot, left out when its value is off the axis. */
export interface PlotLevel {
  key: string;
  value: number;
  stroke: string;
  opacity: number;
  dash: string;
}

interface TimeSeriesPlotProps {
  rows: PlotRow[];
  series: PlotSeries[];
  /** The first axis is drawn on the left and carries the levels, further ones on the right. */
  axes: PlotAxis[];
  xTicks: string[];
  formatX: (timestamp: string) => string;
  xLabel: string;
  levels: PlotLevel[];
  bands: Bands;
  curved: boolean;
  /** Smaller side margins for phones. */
  narrow: boolean;
  renderTooltip: (row: PlotRow, series: PlotSeries[]) => ReactNode;
  /** A level that can be dragged; called with its value change per pixel. */
  draggableLevel?: { value: number; dragging: boolean; onDragStart: (event: MouseEvent, valuePerPixel: number) => void } | null;
}

const LEFT_AXIS_WIDTH = 54;
const RIGHT_AXIS_WIDTH = 60;
const TOP = 20;
/** Date labels and the axis title. */
const BOTTOM = 50;
const TICK_LENGTH = 6;
const TICK_FONT_SIZE = 12;
const PIXELS_PER_Y_TICK = 70;
const AXIS_COLOR = 'hsl(var(--muted-foreground))';

interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

const numeric = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const yScale = ([from, to]: readonly [number, number], area: Area) => (value: number) =>
  area.top + area.height * (1 - (value - from) / (to - from || 1));

const xPosition = (index: number, count: number, area: Area) =>
  count > 1 ? area.left + (index / (count - 1)) * area.width : area.left + area.width / 2;

/** Size of an element, measured before the first paint and whenever it changes. */
const useSize = (ref: RefObject<HTMLElement | null>) => {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setSize((current) => {
      const { clientWidth: width, clientHeight: height } = element;
      return current.width === width && current.height === height ? current : { width, height };
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
};

interface HoverLayerProps {
  containerRef: RefObject<HTMLElement | null>;
  area: Area;
  rows: PlotRow[];
  series: PlotSeries[];
  scales: Map<string, (value: number) => number>;
  renderTooltip: TimeSeriesPlotProps['renderTooltip'];
}

const TOOLTIP_GAP = 16;

/** Tooltip, cursor line and highlighted points. Apart from the plot, so moving the mouse redraws only this. */
const HoverLayer = ({ containerRef, area, rows, series, scales, renderTooltip }: HoverLayerProps) => {
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const follow = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const box = container.getBoundingClientRect();
      setPointer({ x: clientX - box.left, y: clientY - box.top });
    };
    const followTouch = (event: TouchEvent) => {
      if (event.touches.length === 1) follow(event.touches[0]);
    };
    const hide = () => setPointer(null);
    container.addEventListener('mousemove', follow);
    container.addEventListener('mouseleave', hide);
    container.addEventListener('touchmove', followTouch, { passive: true });
    return () => {
      container.removeEventListener('mousemove', follow);
      container.removeEventListener('mouseleave', hide);
      container.removeEventListener('touchmove', followTouch);
    };
  }, [containerRef]);

  // Beside the pointer, on the side with enough room, without leaving the chart.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    const container = containerRef.current;
    if (!tooltip || !container || !pointer) return;
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    const right = pointer.x + TOOLTIP_GAP;
    const x = right + width <= container.clientWidth ? right : Math.max(0, pointer.x - TOOLTIP_GAP - width);
    const y = Math.max(0, Math.min(pointer.y - 12, container.clientHeight - height));
    tooltip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  });

  const isInside = pointer !== null && rows.length > 0
    && pointer.x >= area.left && pointer.x <= area.left + area.width
    && pointer.y >= area.top && pointer.y <= area.top + area.height;
  if (!isInside) return null;

  const index = Math.round(((pointer.x - area.left) / area.width) * (rows.length - 1));
  const row = rows[index];
  const x = xPosition(index, rows.length, area);
  const shown = series.filter((item) => !item.hidden && numeric(row[item.key]) !== null);

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <line x1={x} x2={x} y1={area.top} y2={area.top + area.height} stroke="hsl(var(--border))" />
        {shown.map((item) => {
          const y = scales.get(item.axis)?.(row[item.key] as number);
          if (y === undefined || y < area.top || y > area.top + area.height) return null;
          return <circle key={item.key} cx={x} cy={y} r={4} fill={item.color} stroke="#fff" strokeWidth={2} />;
        })}
      </svg>
      <div ref={tooltipRef} data-chart-tooltip className="pointer-events-none absolute left-0 top-0 z-20 max-w-full">
        {renderTooltip(row, shown)}
      </div>
    </>
  );
};

/** Line chart over time with calendar markers, levels, a legend and a tooltip. */
const TimeSeriesPlot = ({
  rows, series, axes, xTicks, formatX, xLabel, levels, bands, curved, narrow, renderTooltip, draggableLevel,
}: TimeSeriesPlotProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { width, height } = useSize(containerRef);
  const clipId = useId();

  const margin = narrow ? 3 : 10;
  const rightAxes = axes.length - 1;
  const area = useMemo<Area>(() => ({
    left: margin + LEFT_AXIS_WIDTH,
    top: TOP,
    width: Math.max(1, width - 2 * margin - LEFT_AXIS_WIDTH - rightAxes * RIGHT_AXIS_WIDTH),
    height: Math.max(1, height - TOP - BOTTOM),
  }), [height, margin, rightAxes, width]);
  const right = area.left + area.width;
  const bottom = area.top + area.height;

  const scales = useMemo(() => new Map(axes.map((axis) => [axis.id, yScale(axis.domain, area)])), [area, axes]);
  const position = useMemo(() => {
    const indices = new Map(rows.map((row, index) => [row.timestamp, index]));
    return (timestamp: string) => {
      const index = indices.get(timestamp);
      return index === undefined ? undefined : xPosition(index, rows.length, area);
    };
  }, [area, rows]);

  const lines = useMemo(() => series.filter((item) => !item.hidden).map((item) => {
    const y = scales.get(item.axis)!;
    const points = rows.map((row, index): Point | null => {
      const value = numeric(row[item.key]);
      return value === null ? null : [xPosition(index, rows.length, area), y(value)];
    });
    return {
      item,
      path: linePath(points, { curved, connectGaps: item.connectGaps ?? false }),
      dots: item.dots ? points.filter((point): point is Point => point !== null) : [],
    };
  }), [area, curved, rows, scales, series]);

  // Labels that would run into the one before are left out.
  const dateLabels: Array<{ timestamp: string; tick: number; x: number; text: string }> = [];
  let occupied = -Infinity;
  xTicks.forEach((timestamp) => {
    const tick = position(timestamp);
    if (tick === undefined) return;
    const text = formatX(timestamp);
    const labelWidth = estimateTextWidth(text, TICK_FONT_SIZE);
    const x = keepInside(tick, labelWidth, width);
    if (x - labelWidth / 2 < occupied + 6) return;
    occupied = x + labelWidth / 2;
    dateLabels.push({ timestamp, tick, x, text });
  });

  const levelY = (value: number) => {
    const y = scales.get(axes[0].id)!(value);
    return y >= area.top && y <= bottom ? y : null;
  };
  const dragY = draggableLevel ? levelY(draggableLevel.value) : null;
  const isMeasured = width > 0 && height > 0;

  return (
    <div data-chart className="flex min-h-[inherit] flex-col bg-card">
      <div ref={containerRef} className="relative h-[364px] w-full md:h-[464px]">
        {isMeasured && (
          <svg className="absolute inset-0 h-full w-full select-none" role="img" aria-label={series.map((item) => item.label).join(', ')}>
            <clipPath id={clipId}>
              <rect x={area.left} y={area.top} width={area.width} height={area.height} />
            </clipPath>

            <ChartBands areas={bands.areas} lines={bands.lines} top={area.top} height={area.height} position={position} />

            {levels.map(({ key, value, stroke, opacity, dash }) => {
              const y = levelY(value);
              return y !== null && (
                <line key={key} data-level={key} x1={area.left} x2={right} y1={y} y2={y} stroke={stroke} strokeOpacity={opacity} strokeDasharray={dash} pointerEvents="none" />
              );
            })}

            <g clipPath={`url(#${clipId})`} pointerEvents="none">
              {lines.map(({ item, path }) => (
                <path key={item.key} data-series={item.key} d={path} fill="none" stroke={item.color} strokeWidth={item.width} strokeDasharray={item.dash} strokeLinejoin="round" />
              ))}
            </g>
            {/* Not clipped, so the first and last dot stay whole. */}
            {lines.flatMap(({ item, dots }) => dots
              .filter(([, y]) => y >= area.top && y <= bottom)
              .map(([x, y]) => (
                <circle key={`${item.key}-${x}`} cx={x} cy={y} r={3} fill="#fff" stroke={item.color} strokeWidth={item.width} pointerEvents="none" />
              )))}

            <g stroke={AXIS_COLOR}>
              <line x1={area.left} x2={right} y1={bottom} y2={bottom} />
              {dateLabels.map(({ timestamp, tick }) => <line key={timestamp} x1={tick} x2={tick} y1={bottom} y2={bottom + TICK_LENGTH} />)}
            </g>
            <g fill={AXIS_COLOR} fontSize={TICK_FONT_SIZE} textAnchor="middle">
              {dateLabels.map(({ timestamp, x, text }) => <text key={timestamp} x={x} y={bottom + 17}>{text}</text>)}
            </g>
            <text x={area.left + area.width / 2} y={bottom + 41} textAnchor="middle" fill={AXIS_COLOR}>{xLabel}</text>

            {axes.map((axis, index) => {
              const isLeft = index === 0;
              const x = isLeft ? area.left : right + (index - 1) * RIGHT_AXIS_WIDTH;
              const outward = isLeft ? -1 : 1;
              const labelX = isLeft ? 8 : x + RIGHT_AXIS_WIDTH - 8;
              const middle = area.top + area.height / 2;
              return (
                <g key={axis.id} fill={AXIS_COLOR}>
                  <line x1={x} x2={x} y1={area.top} y2={bottom} stroke={AXIS_COLOR} />
                  {roundTicks(axis.domain[0], axis.domain[1], area.height / PIXELS_PER_Y_TICK).map((value) => {
                    const y = scales.get(axis.id)!(value);
                    return (
                      <g key={value}>
                        <line x1={x} x2={x + outward * TICK_LENGTH} y1={y} y2={y} stroke={AXIS_COLOR} />
                        <text x={x + outward * (TICK_LENGTH + 2)} y={y} dy="0.355em" fontSize={TICK_FONT_SIZE} textAnchor={isLeft ? 'end' : 'start'}>{axis.format(value)}</text>
                      </g>
                    );
                  })}
                  <text x={labelX} y={middle} dy="0.355em" fontSize={14} textAnchor="middle" transform={`rotate(${outward * 90} ${labelX} ${middle})`} stroke="hsl(var(--card))" strokeWidth={4} paintOrder="stroke">{axis.label}</text>
                </g>
              );
            })}

            <ChartBandLabels labels={bands.labels} top={area.top} width={width} position={position} />

            {draggableLevel && dragY !== null && (
              <line
                data-level-handle
                x1={area.left} x2={right} y1={dragY} y2={dragY}
                stroke="transparent" strokeWidth={18} pointerEvents="stroke"
                style={{ cursor: draggableLevel.dragging ? 'grabbing' : 'grab' }}
                onMouseDown={(event) => draggableLevel.onDragStart(event, (axes[0].domain[1] - axes[0].domain[0]) / area.height)}
              />
            )}
          </svg>
        )}
        {isMeasured && (
          <HoverLayer containerRef={containerRef} area={area} rows={rows} series={series} scales={scales} renderTooltip={renderTooltip} />
        )}
      </div>

      {/* In the normal flow, so a long legend makes the chart taller instead of covering what follows. */}
      <ul className="flex min-h-[36px] flex-wrap items-start justify-center gap-x-3 px-2 pb-2 leading-6">
        {series.map((item) => (
          <li key={item.key} className="flex min-w-0 items-center gap-1" style={{ color: item.hidden ? '#999' : item.color }}>
            <svg width={14} height={14} viewBox="0 0 14 14" className="shrink-0" aria-hidden="true" stroke="currentColor" strokeWidth={1.75} fill="none">
              <path d="M0 7h4.7M9.3 7H14" />
              <circle cx={7} cy={7} r={2.3} />
            </svg>
            <span className="min-w-0">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default memo(TimeSeriesPlot);
