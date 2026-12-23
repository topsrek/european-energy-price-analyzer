import { estimateTextWidth, keepInside } from '@/utils/chart-geometry';

/** Background area from one x value (timestamp of a drawn row) to another. */
export interface BandArea {
  key: string;
  from: string;
  to: string;
  fill: string;
  opacity: number;
}

/** Vertical line over the full height of the plot. */
export interface BandLine {
  key: string;
  at: string;
  stroke: string;
  width: number;
  opacity: number;
  dash?: string;
}

export interface BandLabel {
  key: string;
  at: string;
  text: string;
  fill: string;
  fontSize: number;
  bold?: boolean;
  /** Distance from the top of the plot. */
  offset: number;
}

export interface Bands {
  areas: BandArea[];
  lines: BandLine[];
  labels: BandLabel[];
}

interface Placement {
  top: number;
  height: number;
  /** Pixel position of a timestamp, undefined if it is not drawn. */
  position: (timestamp: string) => number | undefined;
}

/** Calendar markers of a chart (day, week, month and quarter): areas and lines, drawn behind the data. */
export const ChartBands = ({ areas, lines, top, height, position }: Pick<Bands, 'areas' | 'lines'> & Placement) => (
  <g pointerEvents="none">
    {areas.map(({ key, from, to, fill, opacity }) => {
      const start = position(from);
      const end = position(to);
      if (start === undefined || end === undefined) return null;
      return <rect key={key} x={start} y={top} width={Math.max(0, end - start)} height={height} fill={fill} fillOpacity={opacity} />;
    })}
    {lines.map(({ key, at, stroke, width, opacity, dash }) => {
      const x = position(at);
      if (x === undefined) return null;
      return <line key={key} x1={x} x2={x} y1={top} y2={top + height} stroke={stroke} strokeWidth={width} strokeOpacity={opacity} strokeDasharray={dash} />;
    })}
  </g>
);

/** Names of the calendar markers, drawn over the data. */
export const ChartBandLabels = ({ labels, top, width, position }: Pick<Bands, 'labels'> & Pick<Placement, 'top' | 'position'> & { width: number }) => {
  // Right edge of the last label per height; a label that would run into it is left out.
  const occupied = new Map<number, number>();
  return (
    <g pointerEvents="none" textAnchor="middle">
      {labels.map(({ key, at, text, fill, fontSize, bold, offset }) => {
        const anchor = position(at);
        if (anchor === undefined) return null;
        const labelWidth = estimateTextWidth(text, fontSize);
        const x = keepInside(anchor, labelWidth, width);
        if (x - labelWidth / 2 < (occupied.get(offset) ?? -Infinity)) return null;
        occupied.set(offset, x + labelWidth / 2);
        return (
          <text key={key} x={x} y={top + offset} dy="0.71em" fill={fill} fontSize={fontSize} fontWeight={bold ? 'bold' : undefined}>
            {text}
          </text>
        );
      })}
    </g>
  );
};
