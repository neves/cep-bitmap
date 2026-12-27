// Rebuild prefix keys by walking the child digits in the generator's order.
export function decodeRegions(data) {
  const lines = data.split('\n');
  const regions = {};
  let index = 0;
  function read(prefix) {
    const line = lines[index++];
    const separator = line.indexOf(' ');
    if (separator < 0 || prefix.length > 8) throw Error('Prefixo inválido');
    regions[prefix] = line.slice(separator + 1);
    for (const digit of line.slice(0, separator)) read(prefix + digit);
  }
  read('');
  if (index !== lines.length) throw Error('Dados regionais inválidos');
  return regions;
}
