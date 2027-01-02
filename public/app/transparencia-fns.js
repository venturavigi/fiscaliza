/* Aba Transparência: os depósitos do Fundo Nacional de Saúde, um por um, contra o que a Prefeitura registrou (partes "Repasses" e "Vigilância Sanitária").
   Vêm do site do Ministério da Saúde pela função do servidor (supabase/functions/fns), sem usar o banco. Contas em fns-regras.js. */
import { html, S, useState, useEffect, msgErro, dataBR, hojeISO, comProgresso } from './base.js?v=33191a70';
import { reais, curto, mesCurto } from './transparencia-regras.js?v=6abe74c9';
import { arrumarDepositos, somaDe, comparar, parcelas, depositoIgual, AREAS, OBRAS } from './fns-regras.js?v=940c54b7';
import { Quadro, Colunas, fonteLista } from './transparencia-pecas.js?v=eaeb61f0';
import { Lista } from './transparencia-novas.js?v=62786fa9';

const GUARDA = 'vs_fns_1', DIA = 864e5, SITE = 'https://consultafns.saude.gov.br/#/detalhada', MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/* O ano corrente vale 1 dia no aparelho; os fechados, 30. Sem resposta, vale o que estava guardado, com o dia da busca. */
async function depositosDe(ano) {
  const ler = () => { try { return JSON.parse(localStorage.getItem(GUARDA)) || {}; } catch { return {}; } }, g = ler()[ano], corre = ano === Number(hojeISO().slice(0, 4));
  if (g && Date.now() - g.em < (corre ? DIA : 30 * DIA)) return g;
  try {
    const { data: j, error } = await S.sb.functions.invoke('fns', { body: { ano } }); if (error || !j?.itens) throw new Error(j?.erro || 'O site do Fundo Nacional de Saúde não respondeu.');
    const novo = { em: Date.now(), l: j.itens }; try { localStorage.setItem(GUARDA, JSON.stringify({ ...ler(), [ano]: novo })); } catch { /* cheio: só não guarda */ }
    return novo;
  } catch (e) { if (g) return { ...g, velho: true }; throw e; }
}
function useDepositos(ano) {
  const [st, setSt] = useState(null), [erro, setErro] = useState(''), [vez, setVez] = useState(0);
  useEffect(() => { let vivo = true; setErro(''); setSt(null); comProgresso(depositosDe(ano), 'Lendo os depósitos no Fundo Nacional de Saúde…').then((g) => vivo && setSt({ ano, ...g, l: arrumarDepositos(g.l) }), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [ano, vez]);
  return [st?.ano === ano ? st : null, erro ? html`<p class="red">${erro}</p><p><button type="button" onClick=${() => setVez(vez + 1)}>Tentar de novo</button> <a href=${SITE} target="_blank" rel="noopener noreferrer">Abrir o site do Ministério</a></p>` : html`<p class="vs-vazio">Lendo no site do Ministério da Saúde…</p>`];
}
const fonte = (l) => fonteLista('Fundo Nacional de Saúde (Ministério da Saúde)', [{ t: 'Data', tipo: 'data' }, { t: 'Para quê', tipo: 'texto' }, { t: 'Parcela', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }], l.map((x) => [x.em, x.nome, x.parcela, x.v]), { link: SITE, soma: somaDe(l), cada: (i) => ficha(l[i]) });
const ficha = (x) => ({ titulo: x.nome, valor: reais(x.v), nota: x.vale ? '' : 'O Ministério cancelou este depósito. Ele não entra nas somas.', campos: [['Data do depósito', dataBR(x.em)], ['Programa, no nome do Ministério', x.programa], ['Área', x.area], ['Parcela', x.parcela], ['Descontado antes de cair na conta', x.desconto ? reais(x.desconto) : 'Nada'], ['Ordem bancária', x.ordem], ['Portaria', x.portaria], ['Processo', x.processo], ...(x.vale ? [] : [['Motivo', x.cancelado]]), ['Conferir na fonte', 'Site do Fundo Nacional de Saúde', SITE]] });
const aviso = (st) => (st.velho ? html`<p class="note red">O site do Ministério não respondeu agora. Estes dados são de ${new Date(st.em).toLocaleDateString('pt-BR')}.</p>` : '');
const explica = (dif, igual) => (Math.abs(dif) < 0.02 ? html`<span class="vs-risco baixo">Bate</span>` : igual ? html`<span class="vs-risco medio">Igual ao depósito de ${dataBR(igual.em)}</span>` : dif > 0 ? 'O Ministério mostra mais' : 'A Prefeitura mostra mais');

/* repasses: o balancete da Prefeitura do ano escolhido (resumirMSC). */
export function DepositosFNS({ repasses }) {
  const { ano, mes } = repasses, [st, espera] = useDepositos(ano), [area, setArea] = useState('');
  if (!st) return html`<${Quadro} num=${411} largo titulo="SUS: o que o Ministério mandou e o que a Prefeitura registrou">${espera}<//>`;
  const l = st.l, itens = comparar(l, repasses), periodo = mes < 12 ? `janeiro a ${MESES[mes - 1]} de ${ano}` : String(ano), desconto = l.reduce((s, x) => s + (x.vale ? x.desconto : 0), 0), obras = somaDe(l.filter((x) => x.grupo === OBRAS)), daArea = area ? l.filter((x) => x.grupo === area) : l;
  return html`<${Quadro} num=${411} largo titulo="SUS: o que o Ministério mandou e o que a Prefeitura registrou" nota=${`Depósitos do Fundo Nacional de Saúde contra o balancete da Prefeitura, ${periodo}.`}>${aviso(st)}
      <${Lista} arquivo=${'sus-conferencia-' + ano} itens=${itens} ver=${(x) => ({ titulo: x.nome, valor: reais(x.mandou), campos: [['O Ministério mandou', reais(x.mandou)], ['A Prefeitura registrou', reais(x.registrou)], ['Diferença', reais(x.dif)]], fontes: [fonte(x.linhas), fonteLista('Balancete entregue ao Tesouro Nacional (Siconfi)', [{ t: 'Conta', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }], x.registros.map((y) => [y.nome, y.v]), { link: 'https://siconfi.tesouro.gov.br/' })] })}
        colunas=${[{ t: 'Área', de: (x) => x.nome }, { t: 'O Ministério mandou', de: (x) => x.mandou, tipo: 'dinheiro' }, { t: 'A Prefeitura registrou', de: (x) => x.registrou, tipo: 'dinheiro' }, { t: 'Diferença', de: (x) => x.dif, tipo: 'dinheiro' }, { t: 'Resultado', de: (x) => (Math.abs(x.dif) < 0.02 ? 'Bate' : x.igual ? `Igual ao depósito de ${dataBR(x.igual.em)}` : x.dif > 0 ? 'O Ministério mostra mais' : 'A Prefeitura mostra mais'), ver: (x) => explica(x.dif, x.igual) }]} />
      <p class="note">Diferença não quer dizer erro: um depósito do fim do mês pode ser registrado só no mês seguinte, e rendimentos ou devoluções mudam o total.${obras > 0 ? ` Mais ${curto(obras)} vieram para obras e equipamentos. Ficam fora da comparação porque o balancete junta as obras de todas as áreas.` : ''}</p><//>
    <${Quadro} num=${412} largo titulo=${`Depósitos do Fundo Nacional de Saúde em ${ano}`} nota=${`${curto(somaDe(l))} no ano${l.length ? `, até ${dataBR(l[0].em)}` : ''}. Este dinheiro já está nos totais lá de cima: não some de novo.${desconto > 0 ? ` O Ministério descontou ${curto(desconto)} antes de depositar.` : ''}`}>
      <${Lista} key=${ano + area} arquivo=${'depositos-sus-' + ano} limite=${10} rotulo="Procurar, por exemplo: enfermagem, SAMU" itens=${daArea} ver=${ficha} filtros=${html`<select aria-label="Área" value=${area} onChange=${(e) => setArea(e.target.value)}><option value="">Todas as áreas</option>${[...AREAS.map(([a]) => a), OBRAS].filter((a) => l.some((x) => x.grupo === a)).map((a) => html`<option value=${a} selected=${a === area}>${a}</option>`)}</select>`}
        colunas=${[{ t: 'Data', de: (x) => x.em, tipo: 'data' }, { t: 'Para quê', de: (x) => x.nome, ver: (x) => html`<span class="vs-tr-corta" title=${x.programa}>${x.nome}</span>` }, { t: 'Área', de: (x) => x.grupo }, { t: 'Parcela', de: (x) => x.parcela }, { t: 'Valor', de: (x) => x.v, tipo: 'dinheiro', ver: (x) => (x.vale ? reais(x.v) : html`<s>${reais(x.v)}</s> <small class="red">cancelado</small>`) }]} /><//>`;
}

/* Só o repasse com o nome da Vigilância Sanitária. registrado: o que o portal da Prefeitura mostra em "Repasse do SUS" no mesmo ano (null: sem a planilha); buscado: o dia da busca no portal. */
export function VisaFNS({ ano, registrado, buscado }) {
  const [st, espera] = useDepositos(ano), titulo = 'Repasse federal só para a Vigilância Sanitária';
  if (!st) return html`<${Quadro} num=${2513} largo titulo=${titulo}>${espera}<//>`;
  const l = st.l.filter((x) => x.visa), total = somaDe(l), p = parcelas(l, ano), outros = somaDe(st.l.filter((x) => x.grupo === AREAS[2][0])) - total, dif = Math.round((total - registrado) * 100) / 100, igual = depositoIgual(l, dif), MM = [...Array(12)].map((_, i) => String(i + 1).padStart(2, '0')), doMes = (m) => l.filter((x) => x.em.slice(5, 7) === m);
  if (!l.length) return html`<${Quadro} num=${2513} largo titulo=${titulo}>${aviso(st)}<p class="vs-vazio">O Ministério não mostra nenhum depósito com o nome da Vigilância Sanitária em ${ano}.</p><//>`;
  return html`<${Quadro} num=${2513} largo titulo=${titulo} nota="Depósitos do Fundo Nacional de Saúde (Ministério da Saúde) na conta do Fundo Municipal de Saúde.">${aviso(st)}
    <p>O Ministério mandou <b>${reais(total)}</b> em ${ano}, em ${l.filter((x) => x.vale).length} depósitos. O último foi em ${dataBR(l[0].em)}.${p.faltam.length ? html` <b class="red">Não ${p.faltam.length > 1 ? 'apareceram as parcelas' : 'apareceu a parcela'} de ${p.faltam.map((m) => MESES[m - 1]).join(', ')}.</b>` : ''}</p>
    ${registrado == null ? '' : html`<p>O portal da Prefeitura mostra <b>${reais(registrado)}</b>${Math.abs(dif) < 0.02 ? ': os dois valores batem.' : igual ? ` na busca de ${dataBR(buscado)}. A diferença, ${reais(dif)}, é igual ao depósito de ${dataBR(igual.em)}.` : ` na busca de ${dataBR(buscado)}. A diferença é de ${reais(Math.abs(dif))} ${dif > 0 ? 'a mais no Ministério' : 'a mais na Prefeitura'}, e pode ser só a data do registro.`}</p>`}
    <${Colunas} aria="Repasse federal para a Vigilância Sanitária" cores=${['var(--s2)']} itens=${MM.map((m) => { const v = somaDe(doMes(m)), nome = mesCurto(`${ano}-${m}`); return { nome: nome.slice(0, 3), v: [v], dica: `${nome}: ${reais(v)}`, ver: { fontes: [fonte(doMes(m))] } }; })} />
    <${Lista} key=${ano} arquivo=${'repasse-vigilancia-' + ano} limite=${6} itens=${l} ver=${ficha} colunas=${[{ t: 'Data', de: (x) => x.em, tipo: 'data' }, { t: 'Parcela', de: (x) => x.parcela }, { t: 'Portaria', de: (x) => x.portaria }, { t: 'Valor', de: (x) => x.v, tipo: 'dinheiro' }]} />
    ${outros > 0 ? html`<p class="note">O Ministério mandou mais ${reais(outros)} para o resto da Vigilância em Saúde, como agentes de combate às endemias e prevenção de doenças.</p>` : ''}<//>`;
}
