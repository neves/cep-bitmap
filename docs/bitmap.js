const bits = new Uint8Array(256);
for (let i = 1; i < 256; i++) bits[i] = bits[i >> 1] + (i & 1);

export function count(bitmap, prefix) {
  const size = 10 ** (8 - prefix.length);
  let start = Number(prefix) * size;
  const end = start + size;
  let total = 0;
  // Only the shortest ranges need to inspect individual bits at the edges.
  for (; start < end && start % 8; start++) total += (bitmap[start >> 3] >> (start & 7)) & 1;
  for (; start + 8 <= end; start += 8) total += bits[bitmap[start >> 3]];
  for (; start < end; start++) total += (bitmap[start >> 3] >> (start & 7)) & 1;
  return total;
}
