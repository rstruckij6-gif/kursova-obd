function lattice(x: number, y: number, seed: number) {
  let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}
const ease = (value: number) => value * value * (3 - 2 * value);
function noise(x: number, y: number, seed: number) {
  const left = Math.floor(x), top = Math.floor(y), u = ease(x - left), v = ease(y - top);
  const a = lattice(left, top, seed), b = lattice(left + 1, top, seed), c = lattice(left, top + 1, seed), d = lattice(left + 1, top + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function elevation(x: number, y: number, seed: number) {
  const warp = noise(x * 0.7 + 9, y * 0.7, seed + 7) * 1.4;
  return noise(x + warp, y + warp, seed) * 0.68 + noise(x * 2.1, y * 2.1 + warp, seed + 1) * 0.24 + noise(x * 4.3, y * 4.3, seed + 2) * 0.08;
}
export interface TerrainFrame {
  width: number;
  height: number;
  seed: number;
  nextSeed?: number;
  mix?: number;
  drift?: number;
  pointer?: { x: number; y: number; strength: number };
}
const levels = 11;
export function drawTerrain(context: CanvasRenderingContext2D, frame: TerrainFrame) {
  const { width, height, seed } = frame;
  const cell = Math.max(7, width / 78), columns = Math.ceil(width / cell) + 1, rows = Math.ceil(height / cell) + 1;
  const scale = 4.4 / Math.max(width, height), drift = frame.drift ?? 0, mix = frame.mix ?? 0;
  const field = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const x = column * cell, y = row * cell, u = x * scale + drift, v = y * scale + drift * 0.6;
      let value = elevation(u, v, seed);
      if (mix > 0 && frame.nextSeed !== undefined) value += (elevation(u, v, frame.nextSeed) - value) * mix;
      if (frame.pointer) {
        const distance = Math.hypot(x - frame.pointer.x, y - frame.pointer.y) / (Math.max(width, height) * 0.16);
        value += Math.exp(-distance * distance) * 0.16 * frame.pointer.strength;
      }
      field[row * columns + column] = value;
    }
  context.fillStyle = "#131c17";
  context.fillRect(0, 0, width, height);
  const points = new Float32Array(8), values = new Float32Array(4);
  for (let level = 0; level < levels; level += 1) {
    const threshold = 0.2 + level * 0.06, ratio = level / (levels - 1);
    context.beginPath();
    for (let row = 0; row < rows - 1; row += 1)
      for (let column = 0; column < columns - 1; column += 1) {
        const index = row * columns + column;
        values[0] = field[index] ?? 0; values[1] = field[index + 1] ?? 0;
        values[2] = field[index + columns + 1] ?? 0; values[3] = field[index + columns] ?? 0;
        if (values[0] < threshold && values[1] < threshold && values[2] < threshold && values[3] < threshold) continue;
        const x = column * cell, y = row * cell;
        points[0] = x; points[1] = y; points[2] = x + cell; points[3] = y;
        points[4] = x + cell; points[5] = y + cell; points[6] = x; points[7] = y + cell;
        let open = false;
        const push = (px: number, py: number) => {
          if (open) context.lineTo(px, py);
          else context.moveTo(px, py);
          open = true;
        };
        for (let corner = 0; corner < 4; corner += 1) {
          const next = (corner + 1) % 4, a = values[corner] ?? 0, b = values[next] ?? 0;
          const ax = points[corner * 2] ?? 0, ay = points[corner * 2 + 1] ?? 0, bx = points[next * 2] ?? 0, by = points[next * 2 + 1] ?? 0;
          if (a >= threshold) push(ax, ay);
          if (a >= threshold !== b >= threshold) {
            const t = (threshold - a) / (b - a);
            push(ax + (bx - ax) * t, ay + (by - ay) * t);
          }
        }
        context.closePath();
      }
    const color = `oklch(${0.23 + ratio * 0.6} ${0.02 + ratio * 0.035} ${164 - ratio * 10})`;
    context.fillStyle = color;
    context.strokeStyle = color;
    context.lineWidth = 1;
    context.fill();
    context.stroke();
  }
}
