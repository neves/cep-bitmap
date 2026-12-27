import { regions, totalCities } from './regions.js';
import { count } from './bitmap.js';

const input = document.querySelector('#cep');
const colors = {
  SP: '#2346a0', ES: '#965000', RJ: '#00685a', MG: '#913366',
  BA: '#5834a4', SE: '#287037', AL: '#933009', PB: '#006399',
  PE: '#842080', RN: '#586200', AC: '#004c76', AM: '#a33d00',
  AP: '#572360', CE: '#007269', MA: '#9f163d', PA: '#3949bc',
  PI: '#365b09', RR: '#aa126f', DF: '#875800', GO: '#323079',
  MS: '#3d6b20', MT: '#723914', RO: '#00677e', TO: '#a70f12',
  PR: '#006639', SC: '#7636ae', RS: '#394655',
};
function stateCode(uf) {
  return `<span style="color:${colors[uf]}">${uf}</span>`;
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
  document.querySelector('#cities').textContent = number.format(totalCities) + ' cidades no Brasil';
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
    summary.innerHTML = `<strong>${number.format(total)} ${total === 1 ? 'CEP' : 'CEPs'}</strong>
      <small>${prefix ? nationalPercent.format(total / national) + ' do Brasil' : 'Todo o Brasil'}</small>`;
    if (!total || prefix.length === 8) {
      chart.innerHTML = `<p>${total ? 'CEP completo · ' + label(prefix) : 'Nenhum CEP encontrado.'}</p>`;
      return;
    }
    const showCities = prefix.length < 2;
    chart.classList.toggle('with-cities', showCities);
    chart.classList.toggle('regional', prefix.length === 2);
    const last = prefix.length === 7;
    chart.style.setProperty('--prefix', prefix.length >= 5 ? '78px' : '56px');
    let rows = '';
    for (let digit = 0; digit < 10; digit++) {
      const next = prefix + digit;
      const n = count(bitmap, next);
      if (!n) continue;
      const ratio = n / total;
      const region = regions[next] ?? (next.length === 3 ? regions[prefix] : null);
      const uf = region ? `<span class="states">${region.states.map(stateCode).join('')}</span>` : '';
      const cities = !showCities ? '' : `<span>${number.format(region.cities)}</span>`;
      const content = `<span class="code"><b>${label(next)}</b>${uf}</span><i style="--share:${100 * ratio}%"></i>
        ${cities}<span>${number.format(n)}</span><span>${share(ratio)}</span>`;
      rows += last
        ? `<div class="row">${content}</div>`
        : `<a class="row" href="#${next}">${content}<em aria-hidden="true">›</em></a>`;
    }
    chart.innerHTML = `<div class="row labels"><span>${last ? 'CEP' : prefix.length > 2 ? 'Prefixo' : 'Prefixo · UF'}</span><span>Distribuição</span>
      ${!showCities ? '' : '<span>Cidades</span>'}<span>CEPs</span><span>% do total</span></div>` + rows;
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

try {
  const response = await fetch('./ceps.bin');
  if (!response.ok) throw Error(response.statusText);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const bitmap = new Uint8Array(await new Response(stream).arrayBuffer());
  if (bitmap.length !== 12_500_000) throw Error('Bitmap inválido');
  explore(bitmap);
} catch (error) {
  console.error(error);
  summary.textContent = 'Erro ao carregar o bitmap. Recarregue a página em um navegador atualizado.';
}
