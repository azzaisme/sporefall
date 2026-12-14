// Project each canopy into the planet's landing-zone texture. G stores the
// penumbra, B stores warm bounce. R remains the small contact footprint.
export function canopy(data: Uint8Array, x: number, z: number, height: number) {
  const radius = height * 0.43,
    reach = radius * 2.2;
  const pixel = 24 / 256;
  const dx = (-0.541 / 0.32) * height * 0.86,
    dz = (height * 0.86) / 0.32;
  const left = Math.max(0, Math.floor(128 + (x + dx - reach) / pixel));
  const right = Math.min(256, Math.ceil(128 + (x + reach) / pixel));
  const bottom = Math.max(0, Math.floor(128 + (z - reach) / pixel));
  const top = Math.min(256, Math.ceil(128 + (z + dz + reach) / pixel));
  for (let j = bottom; j < top; j++)
    for (let i = left; i < right; i++) {
      const a = (i - 127.5) * pixel - x,
        b = (j - 127.5) * pixel - z;
      const index = 4 * (j * 256 + i);
      const distance = Math.sqrt((a - dx) ** 2 + (b - dz) ** 2) / radius;
      const penumbra = Math.max(0, Math.min(1, (1.38 - distance) / 0.69));
      data[index + 1] = Math.max(
        data[index + 1],
        penumbra * penumbra * (3 - 2 * penumbra) * 221,
      );
      const spill = Math.max(0, 1 - (a * a + b * b) / (reach * reach));
      data[index + 2] = Math.min(255, data[index + 2] + spill * spill * 235);
    }
}
