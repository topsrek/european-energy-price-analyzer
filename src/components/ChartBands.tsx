import { DefaultZIndexes, usePlotArea, useXAxisScale, ZIndexLayer } from 'recharts';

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

/**
 * Calendar markers of a chart (day, week, month and quarter), purely visual.
 *
 * One component instead of a ReferenceLine/ReferenceArea per marker: each of those registers in
 * the chart store and notifies everything else on every change, so a hundred of them (months over
 * the whole history) froze the chart while zooming.
 */
const ChartBands = ({ areas, lines, labels }: Bands) => {
  const plot = usePlotArea();
  const scale = useXAxisScale();
  if (!plot || !scale) return null;

  // Undefined for a timestamp that is not drawn.
  const position = (timestamp: string) => scale(timestamp);
  const style = { pointerEvents: 'none' } as const;

  return (
    <>
      <ZIndexLayer zIndex={DefaultZIndexes.area}>
        <g className="eepa-band-areas" style={style}>
          {areas.map(({ key, from, to, fill, opacity }) => {
            const start = position(from);
            const end = position(to);
            if (start === undefined || end === undefined) return null;
            return (
              <rect key={key} x={start} y={plot.y} width={Math.max(0, end - start)} height={plot.height} fill={fill} fillOpacity={opacity} />
            );
          })}
        </g>
      </ZIndexLayer>
      <ZIndexLayer zIndex={DefaultZIndexes.line}>
        <g className="eepa-band-lines" style={style}>
          {lines.map(({ key, at, stroke, width, opacity, dash }) => {
            const x = position(at);
            if (x === undefined) return null;
            return (
              <line key={key} x1={x} x2={x} y1={plot.y} y2={plot.y + plot.height} stroke={stroke} strokeWidth={width} strokeOpacity={opacity} strokeDasharray={dash} />
            );
          })}
        </g>
      </ZIndexLayer>
      <ZIndexLayer zIndex={DefaultZIndexes.label}>
        <g className="eepa-band-labels" style={style} textAnchor="middle">
          {labels.map(({ key, at, text, fill, fontSize, bold, offset }) => {
            const x = position(at);
            if (x === undefined) return null;
            return (
              <text key={key} x={x} y={plot.y + offset} dy="0.71em" fill={fill} fontSize={fontSize} fontWeight={bold ? 'bold' : undefined}>
                {text}
              </text>
            );
          })}
        </g>
      </ZIndexLayer>
    </>
  );
};

export default ChartBands;
