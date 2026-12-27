import { decodeRegions } from './regions.js';
import { count } from './bitmap.js';

let regions;
const input = document.querySelector('#cep');
const colors = {
  SP: '#1545b7', ES: '#00846a', RJ: '#963ca1', MG: '#000000',
  BA: '#6430b5', SE: '#427200', AL: '#0061cc', PB: '#a83800',
  PE: '#87226c', RN: '#006b63', AC: '#163d86', AM: '#e35c00',
  AP: '#582785', CE: '#007880', MA: '#d00028', PA: '#0060a1',
  PI: '#467000', RR: '#757e87', DF: '#ffd000', GO: '#283674',
  MS: '#456300', MT: '#8823d1', RO: '#00628a', TO: '#bd0066',
  PR: '#006639', SC: '#8e4100', RS: '#424655',
};
function regionFor(prefix) {
  let key = prefix;
  while (!regions[key] && key) key = key.slice(0, -1);
  const entry = regions[key];
  if (entry[2] === ':') {
    const name = entry.slice(3).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    return { cities: 1, name, states: [entry.slice(0, 2)] };
  }
  return {
    cities: parseInt(entry, 10),
    states: entry.match(/[A-Z]{2}/g),
  };
}
function stateCode(uf) {
  return `<span data-uf="${uf}" style="color:${colors[uf]}">${uf}</span>`;
}
const summary = document.querySelector('#summary');
const chart = document.querySelector('#chart');
const nav = document.querySelector('nav');
const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 2 });
const nationalPercent = new Intl.NumberFormat('pt-BR', {
  style: 'percent', minimumSignificantDigits: 4, maximumSignificantDigits: 4,
});
const share = ratio => ratio > 0 && ratio < 0.00005 ? '&lt;0,01%' : percent.format(ratio);
const label = prefix => prefix.replace(/^(\d{5})(\d+)/, '$1-$2') || 'Brasil';

function explore(bitmap) {
  document.querySelector('#cities').textContent = number.format(regionFor('').cities) + ' cidades no Brasil';
  const national = count(bitmap, '');
  function render() {
    const hash = location.hash.slice(1);
    const prefix = /^\d{0,8}$/.test(hash) ? hash : '';
    const formatted = prefix ? label(prefix) : '';
    if (input.value !== formatted) input.value = formatted;
    const total = prefix ? count(bitmap, prefix) : national;
    nav.innerHTML = Array.from({length: prefix.length}, (_, i) => {
      const parent = prefix.slice(0, i);
      return `<a href="#${parent}">${label(parent)}</a>`;
    }).join('') + `<span aria-current="page">${label(prefix)}</span>`;
    const cities = total ? regionFor(prefix).cities : 0;
    summary.innerHTML = `<strong>${number.format(total)} ${total === 1 ? 'CEP' : 'CEPs'} <span>· ${number.format(cities)} ${cities === 1 ? 'cidade' : 'cidades'}</span></strong>
      <small>${prefix ? nationalPercent.format(total / national) + ' do Brasil' : 'Todo o Brasil'}</small>`;
    if (!total || prefix.length === 8) {
      chart.innerHTML = `<p>${total ? 'CEP completo · ' + label(prefix) + ' · ' + regionFor(prefix).states.map(stateCode).join(' ') + ' · ' + regionFor(prefix).name : 'Nenhum CEP encontrado.'}</p>`;
      return;
    }
    const last = prefix.length === 7;
    let rows = '';
    for (let digit = 0; digit < 10; digit++) {
      const next = prefix + digit;
      const n = count(bitmap, next);
      if (!n) continue;
      const ratio = n / total;
      const region = regionFor(next);
      const uf = `<span class="states">${region.states.map(stateCode).join('')}</span>`;
      const cities = `<span class="city">${region.name ?? number.format(region.cities)}</span>`;
      const content = `<span class="code"><b>${label(next)}</b>${uf}</span><i style="--share:${100 * ratio}%"></i>
        ${cities}<span>${number.format(n)}</span><span>${share(ratio)}</span>`;
      rows += last
        ? `<div class="row">${content}</div>`
        : `<a class="row" href="#${next}">${content}<em aria-hidden="true">›</em></a>`;
    }
    chart.innerHTML = `<div class="row labels"><span>${last ? 'CEP · UF' : 'Prefixo · UF'}</span><span>Distribuição</span>
      <span>Cidades</span><span>CEPs</span><span>% do total</span></div>` + rows;
  }
  input.disabled = false;
  input.addEventListener('input', event => {
    const raw = input.value;
    let caret = raw.slice(0, input.selectionStart).replace(/\D/g, '').length;
    let digits = raw.replace(/\D/g, '').slice(0, 8);
    // Backspacing over the mask should remove the preceding digit too.
    if (event.inputType === 'deleteContentBackward' && caret === 5 &&
        digits.length > 5 && !raw.includes('-')) {
      digits = digits.slice(0, 4) + digits.slice(5);
      caret--;
    }
    history.replaceState(null, '', digits ? '#' + digits : location.pathname + location.search);
    render();
    const position = caret + (caret > 5 ? 1 : 0);
    input.setSelectionRange(position, position);
  });
  window.addEventListener('hashchange', render);
  render();
}

async function decompress(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(response.statusText);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream);
}

try {
  const [bytes, data] = await Promise.all([
    decompress('./ceps.bin').then(response => response.arrayBuffer()),
    decompress('./regions.bin').then(response => response.text()),
  ]);
  regions = decodeRegions(data);
  const bitmap = new Uint8Array(bytes);
  if (bitmap.length !== 12_500_000) throw Error('Bitmap inválido');
  explore(bitmap);
} catch (error) {
  console.error(error);
  summary.textContent = 'Erro ao carregar os dados. Recarregue a página em um navegador atualizado.';
}
