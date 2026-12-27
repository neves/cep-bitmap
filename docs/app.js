import { count } from './bitmap.js';

const summary = document.querySelector('#summary');
const chart = document.querySelector('#chart');
const nav = document.querySelector('nav');
const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 2 });
const share = ratio => ratio > 0 && ratio < 0.00005 ? '&lt;0,01%' : percent.format(ratio);
const label = prefix => prefix.replace(/^(\d{5})(\d+)/, '$1-$2') || 'Brasil';

function explore(bitmap) {
  const national = count(bitmap, '');
  function render() {
    const hash = location.hash.slice(1);
    const prefix = /^\d{0,8}$/.test(hash) ? hash : '';
    const total = prefix ? count(bitmap, prefix) : national;
    nav.innerHTML = Array.from({length: prefix.length}, (_, i) => {
      const parent = prefix.slice(0, i);
      return `<a href="#${parent}">${label(parent)}</a>`;
    }).join('') + `<span aria-current="page">${label(prefix)}</span>`;
    summary.innerHTML = `<strong>${number.format(total)} ${total === 1 ? 'CEP' : 'CEPs'}</strong>
      <small>${prefix ? share(total / national) + ' do Brasil' : 'Todo o Brasil'}</small>`;
    if (!total || prefix.length === 8) {
      chart.innerHTML = `<p>${total ? 'CEP completo · ' + label(prefix) : 'Nenhum CEP encontrado.'}</p>`;
      return;
    }
    chart.style.setProperty('--prefix', prefix.length >= 5 ? '78px' : '56px');
    let rows = '';
    for (let digit = 0; digit < 10; digit++) {
      const next = prefix + digit;
      const n = count(bitmap, next);
      if (!n) continue;
      const ratio = n / total;
      rows += `<a class="row" href="#${next}">
        <b>${label(next)}</b><i style="--share:${100 * ratio}%"></i>
        <span>${number.format(n)}</span><span>${share(ratio)}</span><em aria-hidden="true">›</em>
      </a>`;
    }
    chart.innerHTML = `<div class="row labels"><span>Prefixo</span><span>Distribuição</span>
      <span>CEPs</span><span>% do total</span></div>` + rows;
  }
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
