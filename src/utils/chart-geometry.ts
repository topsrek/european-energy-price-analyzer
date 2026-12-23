/** Geometry of the price chart: axis ticks, line paths and label placement. */

export type Point = readonly [x: number, y: number];

const STEP_FACTORS = [1, 2, 2.5, 5, 10];

/** Round, evenly spaced values within the domain, about `count` of them. */
export const roundTicks = (from: number, to: number, count: number): number[] => {
  const min = Math.min(from, to);
  const max = Math.max(from, to);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];

  const rough = (max - min) / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = magnitude * STEP_FACTORS.find((factor) => factor * magnitude >= rough * 0.999)!;
  const ticks: number[] = [];
  // Counting steps instead of adding them up keeps floating-point errors from accumulating.
  for (let index = Math.ceil(min / step - 1e-9); index * step <= max + step * 1e-9; index += 1) {
    ticks.push(Number((index * step).toPrecision(12)));
  }
  return ticks;
};

const round = (value: number) => Math.round(value * 10) / 10;

const linearPath = (points: Point[]) =>
  points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${round(x)},${round(y)}`).join('');

/**
 * Curve through all points that never overshoots them (monotone cubic interpolation, Steffen 1990;
 * the same curve as d3's curveMonotoneX). A price curve must not suggest prices that never existed.
 */
const monotonePath = (points: Point[]) => {
  if (points.length < 3) return linearPath(points);

  const last = points.length - 1;
  const secant = points.slice(1).map(([x, y], index) => (y - points[index][1]) / (x - points[index][0]));
  const tangent = new Array<number>(points.length);
  for (let index = 1; index < last; index += 1) {
    const before = points[index][0] - points[index - 1][0];
    const after = points[index + 1][0] - points[index][0];
    const [left, right] = [secant[index - 1], secant[index]];
    const mean = (left * after + right * before) / (before + after);
    tangent[index] = (Math.sign(left) + Math.sign(right)) * Math.min(Math.abs(left), Math.abs(right), Math.abs(mean) / 2);
  }
  tangent[0] = (3 * secant[0] - tangent[1]) / 2;
  tangent[last] = (3 * secant[last - 1] - tangent[last - 1]) / 2;

  let path = `M${round(points[0][0])},${round(points[0][1])}`;
  for (let index = 1; index <= last; index += 1) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    const third = (x1 - x0) / 3;
    path += `C${round(x0 + third)},${round(y0 + third * tangent[index - 1])},${round(x1 - third)},${round(y1 - third * tangent[index])},${round(x1)},${round(y1)}`;
  }
  return path;
};

/**
 * SVG path of a line. `null` marks a missing value: the line breaks there, or skips it with
 * `connectGaps`.
 */
export const linePath = (points: Array<Point | null>, { curved, connectGaps }: { curved: boolean; connectGaps: boolean }) => {
  const draw = curved ? monotonePath : linearPath;
  if (connectGaps) return draw(points.filter((point): point is Point => point !== null));

  const parts: string[] = [];
  let part: Point[] = [];
  const finish = () => {
    // A lone value between two gaps gets a dot-sized line instead of disappearing.
    if (part.length === 1) parts.push(`${draw(part)}h0.1`);
    else if (part.length > 1) parts.push(draw(part));
    part = [];
  };
  points.forEach((point) => (point ? part.push(point) : finish()));
  finish();
  return parts.join('');
};

/** Rough text width; exact measuring would force the browser to lay out the page. */
export const estimateTextWidth = (text: string, fontSize: number) => text.length * fontSize * 0.56;

/** Centre for a label at `x` that keeps it between 0 and `width`. */
export const keepInside = (x: number, labelWidth: number, width: number) =>
  Math.max(labelWidth / 2, Math.min(x, width - labelWidth / 2));
