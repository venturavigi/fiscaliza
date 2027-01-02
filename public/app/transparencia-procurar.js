/* Aba Transparência: a caixa "Procurar em tudo", na Visão geral. Procura em todas as planilhas do portal, na fila de pagamentos e no Diário Oficial dos Municípios.
   A procura é feita no banco (transp_buscar, supabase/transparencia-busca-vigilancia.sql); as expressões são montadas em busca-transp-regras.js. */
import { html, useState, useEffect, S, q, quandoBR, msgErro } from './base.js?v=33191a70';
import { TIPOS, chaveTitulo } from './transparencia-regras.js?v=6abe74c9';
import { consulta, PORTAL } from './consultas-regras.js?v=0b942ad2';
import { termos } from './busca-transp-regras.js?v=8056ad92';
import { n } from './transparencia-pecas.js?v=eaeb61f0';
import { repetidas } from './diario-transp-regras.js?v=64deaa70';
import { Fonte } from './transparencia-origem.js?v=62786fa9';

const PRIMEIRAS = 5, DIARIO = 200, T = (t, tipo = 'texto') => ({ t, tipo });
const FILA = [T('Credor'), T('O que é'), T('Empenho'), T('Liquidação'), T('Liquidado em', 'data'), T('Vencimento', 'data'), T('Pago em', 'data'), T('Pago', 'dinheiro'), T('A receber', 'dinheiro'), T('De onde vem o dinheiro'), T('Categoria'), T('Entidade')];
const todas = async () => { const l = await q(S.sb.from('transp_tabelas').select('*').eq('publicado', true)), fora = repetidas(l); return l.filter((t) => !fora.has(t.id)); }; // sem as cópias
/* O que mais interessa primeiro: o órgão, os códigos e a licitação vão para o fim da tabela. */
const DEPOIS = [/^entidade|^unidade gestora/, /^licitacao|^conta$|^vinculo$|classificacao|lei criacao|^fundamentacao/], peso = (c) => DEPOIS.findIndex((r) => r.test(chaveTitulo(c.t))) + 1;
function arrumar(colunas) { const o = colunas.map((c, i) => [peso(c), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[1]); return { colunas: o.map((i) => colunas[i]), linhas: (x) => ({ ...x, linhas: x.linhas.map((l) => o.map((i) => l[i])) }) }; }
/* Cada arquivo com resultado vira uma fonte da janela "De onde vem": as primeiras linhas já vieram, e "Mostrar mais" busca o resto. */
async function procurar(busca) {
  const p_termos = termos(busca), pedir = (p_so, p_limite) => q(S.sb.rpc('transp_buscar', { p_termos, p_limite, p_so }));
  const frase = busca.replace(/["“”]/g, ' ').trim(), [r, tabelas, diario] = await Promise.all([pedir(null, PRIMEIRAS), todas(), q(S.sb.rpc('listar_dom', { q: frase, limite: DIARIO + 1, tudo: true })).catch(() => null)]);
  const mais = (so, x, pegar) => async (lim) => (lim <= PRIMEIRAS ? x : { ...pegar(await pedir(so, lim)), n: x.n }), l = [];
  for (const x of r?.tabelas || []) { const t = tabelas.find((y) => y.id === x.tabela), c = t && consulta(t.consulta); if (!t) continue; // cópia repetida de outra planilha
    const a = arrumar(t.colunas); l.push({ id: t.id, curto: `${c?.nome || t.consulta} ${t.ano}`, n: x.n, nome: `${c?.nome || t.consulta}, ${t.ano}`, nota: `Portal da Transparência de Indaial, ${t.entidade}. Buscado ${quandoBR(t.criado_em)}.`, link: c?.link, colunas: a.colunas, ano: t.ano, porVez: PRIMEIRAS, pedir: mais(t.id, a.linhas(x), (y) => a.linhas(y.tabelas[0])) }); }
  l.sort((a, b) => b.n - a.n || b.ano - a.ano);
  if (r?.fila.n) l.unshift({ id: 'fila', curto: 'Fila de pagamentos', n: r.fila.n, nome: `Fila de pagamentos (${TIPOS.ordem})`, nota: 'Portal da Transparência de Indaial. Contas pagas e a pagar.', link: PORTAL + 'ordem-cronologica-para-pagamento', colunas: FILA, porVez: PRIMEIRAS, pedir: mais('fila', r.fila, (y) => y.fila) });
  if (diario?.length) { const d = diario.slice(0, DIARIO); l.push({ id: 'dom', curto: 'Diário Oficial', n: d.length, demais: diario.length > DIARIO, nome: 'Diário Oficial dos Municípios', nota: `Publicações com estas palavras juntas, nesta ordem.${diario.length > DIARIO ? ` Só as ${DIARIO} mais novas.` : ''}`, link: 'https://www.diariomunicipal.sc.gov.br/', colunas: [T('Data', 'data'), T('Publicação'), T('Tipo')], porVez: PRIMEIRAS,
    pedir: async (lim) => ({ n: d.length, linhas: d.slice(0, lim).map((x) => [x.data, x.titulo, x.categoria]), links: d.slice(0, lim).map((x) => x.original_url || x.pdf_url) }) }); }
  return l;
}

/* inicial: a busca que veio de outra aba. A caixa e, com uma busca feita, os resultados no lugar dos quadros da Visão geral (children). */
export function Procurar({ inicial = '', children }) {
  const [escrito, setEscrito] = useState(inicial), [busca, setBusca] = useState(termos(inicial).length ? inicial : ''), [l, setL] = useState(null), [erro, setErro] = useState('');
  useEffect(() => { let vivo = true; setL(null); setErro(''); if (busca) procurar(busca).then((x) => vivo && setL(x), (e) => vivo && setErro(/transp_buscar/.test(e.message) ? 'Falta preparar o banco para esta busca (arquivo supabase/transparencia-busca-vigilancia.sql).' : msgErro(e))); return () => { vivo = false; }; }, [busca]);
  const ir = (e) => { e.preventDefault(); const t = escrito.trim(); if (t && !termos(t).length) { setBusca(''); setErro('Escreva pelo menos 3 letras ou números.'); } else setBusca(t); }, limpar = () => { setEscrito(''); setBusca(''); setErro(''); };
  const ate = (id) => document.getElementById('achado-' + id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), total = l?.reduce((s, x) => s + x.n, 0);
  return html`<form class="vs-tr-procura" role="search" onSubmit=${ir}><input type="search" placeholder="Procurar em tudo: empresa, assunto, valor, número ou data" aria-label="Procurar em todos os arquivos da Transparência" value=${escrito} onInput=${(e) => { setEscrito(e.target.value); if (!e.target.value.trim()) limpar(); }} /><button type="submit" class="primary">Procurar</button></form>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    ${!busca ? children : html`<div class="vs-tr-achados"><p class="vs-linha"><button type="button" onClick=${limpar}>← Voltar para a Visão geral</button></p>
      ${erro ? '' : !l ? html`<p class="vs-vazio">Procurando em todos os arquivos…</p>` : !l.length ? html`<p class="vs-vazio">Nada encontrado para "${busca}". Tente menos palavras ou só uma parte do nome.</p>` : html`
        <h3>${n(total)} ${total === 1 ? 'resultado' : 'resultados'} em ${n(l.length)} ${l.length === 1 ? 'lugar' : 'lugares'}</h3><p class="note">De todos os anos e órgãos guardados. O mesmo pagamento pode aparecer em mais de um lugar: não some um com o outro. Clique numa linha para ver tudo o que ela traz.</p>
        <div class="vs-tr-onde" role="group" aria-label="Onde foi encontrado">${l.map((x) => html`<button type="button" onClick=${() => ate(x.id)}>${x.curto} <b>${n(x.n)}${x.demais ? '+' : ''}</b></button>`)}</div>
        ${l.map((x) => html`<div class="vs-fato largo" key=${busca + x.id} id=${'achado-' + x.id}><${Fonte} f=${x} /></div>`)}`}</div>`}`;
}
