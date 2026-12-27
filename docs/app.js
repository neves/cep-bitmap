import { regions, totalCities } from './regions.js';
import { count } from './bitmap.js';

const input = document.querySelector('#cep');
// Alternate dark and light badges within each prefix.
const colors = {
  SP: '#2346a0', ES: '#ffc653', RJ: '#00685a', MG: '#913366',
  BA: '#5834a4', SE: '#88dfa8', AL: '#933009', PB: '#87ceff',
  PE: '#842080', RN: '#dedf65', AC: '#004c76', AM: '#ffad70',
  AP: '#572360', CE: '#63e0d1', MA: '#9f163d', PA: '#c2d8ff',
  PI: '#365b09', RR: '#ff94c5', DF: '#ffdd77', GO: '#323079',
  MS: '#c3ea86', MT: '#723914', RO: '#68d6fa', TO: '#a70f12',
  PR: '#006639', SC: '#dcb2ff', RS: '#394655',
};
function badge(uf) {
  const background = colors[uf];
  const light = ['ES', 'SE', 'PB', 'RN', 'AM', 'CE', 'PA', 'RR', 'DF', 'MS', 'RO', 'SC'].includes(uf);
  return `<span class="badge" style="background:${background};color:${light ? '#102031' : 'white'}">${uf}</span>`;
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
    chart.classList.toggle('national', !prefix);
    chart.classList.toggle('regional', prefix.length === 1);
    const last = prefix.length === 7;
    chart.style.setProperty('--prefix', prefix.length >= 5 ? '78px' : '56px');
    let rows = '';
    for (let digit = 0; digit < 10; digit++) {
      const next = prefix + digit;
      const n = count(bitmap, next);
      if (!n) continue;
      const ratio = n / total;
      const region = regions[next];
      const uf = region ? `<span class="badges">${region.states.map(badge).join('')}</span>` : '';
      const cities = prefix ? '' : `<span>${number.format(region.cities)}</span>`;
      const content = `<span class="code"><b>${label(next)}</b>${uf}</span><i style="--share:${100 * ratio}%"></i>
        ${cities}<span>${number.format(n)}</span><span>${share(ratio)}</span>`;
      rows += last
        ? `<div class="row">${content}</div>`
        : `<a class="row" href="#${next}">${content}<em aria-hidden="true">›</em></a>`;
    }
    chart.innerHTML = `<div class="row labels"><span>${last ? 'CEP' : prefix.length > 1 ? 'Prefixo' : 'Prefixo · UF'}</span><span>Distribuição</span>
      ${prefix ? '' : '<span>Cidades</span>'}<span>CEPs</span><span>% do total</span></div>` + rows;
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
