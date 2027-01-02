/* O favorito "Enviar ao Fiscaliza" na aba Transparência: como instalar e usar, e a conferência do que ele entrega. O favorito roda no portal (public/ipm/transparencia.js),
   a pessoa marca a verificação contra robôs e os arquivos chegam aqui por postMessage. Nada é salvo sem o clique em "Salvar". */
import { html, useState, useEffect, useRef, toast, msgErro, quandoBR, Janela, comProgresso } from './base.js?v=4dce7c72';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { TIPOS, CATEGORIAS, lerTabela, interpretar, reais } from './transparencia-regras.js?v=1bb4eb46';
import { PORTAL, consulta, lerConsulta, reconhecer } from './consultas-regras.js?v=f61e8db6';
import { envioRepetido } from './diario-transp-regras.js?v=77fa1da4';
import { gravarEnvio, gravarTabela, chaveEnvio, chaveTabela } from './transparencia-gravar.js?v=0c2488ab';
import { n, mb, marcaDe } from './transparencia-pecas.js?v=fdb92b4b';

const DO_PORTAL = /^https:\/\/([a-z0-9-]+\.)*atende\.net$/;
export const veioDoPortal = () => !!window.opener && window.name === 'fiscaliza_transparencia';

/* O quadro principal de "Buscar no portal". jaUsou: já há algo guardado, então a instalação fica fechada. */
export function ComoBuscar({ jaUsou, resumo }) {
  const endereco = window.APP_FAVORITO?.() || '';
  const copiar = async () => { try { await navigator.clipboard.writeText(endereco); toast('Endereço do botão copiado.'); } catch (e) { prompt('Copie o endereço do botão:', endereco); } };
  const instalar = html`<p>Arraste este botão para a barra de favoritos (Ctrl+Shift+B mostra a barra): <a class="vs-tr-favorito" href=${endereco} draggable="true" onClick=${(e) => { e.preventDefault(); toast('Arraste este botão para a barra de favoritos. Ele funciona no portal da Prefeitura.'); }}>Enviar ao Fiscaliza</a> <button type="button" class="link-btn" onClick=${copiar}>Copiar o endereço</button></p><p class="note">É o mesmo da Folha de Pagamento: se você já tem, não precisa de outro. Só funciona no computador.</p>`;
  return html`<section class="vs-tr-busca"><div class="topo"><div><h3>Busca automática</h3>${resumo}</div><a class="vs-tr-abrir" href=${PORTAL + 'ordem-cronologica-para-pagamento'} target="_blank" rel="noopener noreferrer">Abrir o portal</a></div>
    ${jaUsou ? '' : html`<div class="instalar"><b>Primeiro, só uma vez</b>${instalar}</div>`}
    <ol class="passos"><li><b>Abra o portal e clique no favorito</b><span>O favorito "Enviar ao Fiscaliza" fica na barra do navegador.</span></li>
      <li><b>Escolha os anos e clique em Buscar</b><span>Ele abre cada consulta e pega o arquivo. O que você já enviou fica de fora.</span></li>
      <li class="sua"><b>Faixa amarela: marque a caixa</b><span>A verificação "Confirme que é humano" é sempre sua. Pular passa para o próximo.</span></li>
      <li><b>Envie ao Fiscaliza e salve</b><span>Dá para parar no meio e continuar outro dia.</span></li></ol>
    ${jaUsou ? html`<details><summary>Não achei o favorito na barra</summary>${instalar}</details>` : ''}</section>`;
}

/* Um arquivo entregue → a linha da conferência. O favorito diz a consulta, a entidade e o ano; o PDF dos pagamentos diz ele mesmo e vale mais. */
export async function lerEntregue({ arquivo, slug, entidade, ano, total }) {
  const base = { arquivo, nome: consulta(slug)?.nome || 'Pagamentos' };
  try {
    const brutas = await lerTabela(arquivo);
    if (slug === 'ordem-cronologica-para-pagamento') {
      const r = interpretar(brutas); if (!r.conferido || r.entidades.length !== 1 || !CATEGORIAS.includes(r.categoria)) throw new Error('As somas não bateram com os totais do portal.');
      const x = { ...base, r, tipo: r.tipo, entidade: r.entidades[0], ano: Number(r.anos[0]), categoria: r.categoria, linhas: r.itens.length, marca: await marcaDe(r.itens), detalhe: `${reais(r.soma)}. Bate com os totais do portal.` };
      return { ...x, nome: `${TIPOS[r.tipo]}, ${r.categoria}`, chave: chaveEnvio(x) };
    }
    const item = consulta(slug); if (!item || item.so === 'link') throw new Error('Esta consulta não é guardada no app.');
    const rec = reconhecer(brutas); if (rec.certeza === 'certa' && rec.slug !== slug) throw new Error(`O arquivo é de "${consulta(rec.slug).nome}".`);
    const r = lerConsulta(brutas), faltam = total != null && r.linhas.length < total;
    const x = { ...base, r, consulta: slug, entidade, ano, linhas: r.linhas.length, marca: await marcaDe([r.colunas, r.linhas]) };
    return { ...x, chave: chaveTabela(x), alerta: faltam ? `O portal mostrou ${n(total)} linhas e o arquivo tem ${n(r.linhas.length)}.` : '', detalhe: total != null && !faltam ? 'Todas as linhas que o portal mostrou.' : '' };
  } catch (e) { return { ...base, erro: msgErro(e) }; }
}

/* Avisa a janela do portal que o app está pronto, recebe os arquivos e mostra a conferência. */
export function DoFavorito({ envios, tabelas, uso }) {
  const [lista, setLista] = useState(null), [fora, setFora] = useState(new Set()), [ocupado, setOcupado] = useState(false), cheio = useRef(false), dono = useRef(null);
  useEffect(() => {
    if (!veioDoPortal()) return;
    const avisar = () => { if (window.opener && !window.opener.closed && !cheio.current) window.opener.postMessage({ fiscaliza: 'pronto-transparencia' }, '*'); };
    const ouvir = async (e) => {
      const d = e.data; if (!DO_PORTAL.test(e.origin) || e.source !== window.opener || d?.fiscaliza !== 'transparencia' || !Array.isArray(d.arquivos) || cheio.current) return;
      cheio.current = true; dono.current = { w: e.source, origem: e.origin }; const l = [];
      const bons = d.arquivos.slice(0, 400).filter((a) => a && typeof a.nome === 'string' && typeof a.slug === 'string' && typeof a.entidade === 'string' && a.bytes instanceof ArrayBuffer && a.bytes.byteLength > 0 && a.bytes.byteLength < 60 * 1048576 && Number(a.ano) >= 2013 && Number(a.ano) <= 2100);
      try {
        await comProgresso(async ({ signal, texto } = {}) => { for (const [i, a] of bons.entries()) { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Lendo ${i + 1} de ${bons.length}: ${a.nome}…`);
          l.push({ ...(await lerEntregue({ arquivo: new File([a.bytes], a.nome.slice(0, 120)), slug: a.slug, entidade: a.entidade.slice(0, 160), ano: Number(a.ano), total: Number.isFinite(a.total) ? a.total : null })), entregue: a.nome }); } }, 'Lendo os arquivos do portal…');
        setFora(new Set()); setLista(l);
      } catch (x) { toast(msgErro(x)); cheio.current = false; }
    };
    addEventListener('message', ouvir); avisar(); const t = setInterval(avisar, 1000);
    return () => { removeEventListener('message', ouvir); clearInterval(t); };
  }, []);
  if (!lista) return '';
  const guardados = [...envios.map((e) => ({ ...e, chave: chaveEnvio(e) })), ...tabelas.map((t) => ({ ...t, chave: chaveTabela(t) }))];
  const linhas = lista.map((x) => { const rep = x.r ? envioRepetido(x, guardados) : {}, menos = rep.antes && x.linhas < rep.antes.linhas; return { ...x, ...rep, pode: !!x.r && !rep.igual && !rep.outro, alerta: x.alerta || (menos ? `Tem menos linhas do que o guardado (${n(rep.antes.linhas)}).` : '') }; });
  // Com alerta, a linha começa desmarcada: só entra se a pessoa marcar.
  const marcada = (x) => x.pode && fora.has(x.entregue) === !!x.alerta, salvar = linhas.filter(marcada), bytes = salvar.reduce((s, x) => s + JSON.stringify(x.r.itens || x.r.linhas).length, 0), cabe = !uso || uso.bytes + bytes < uso.limite;
  const contar = (nomes) => dono.current?.w.postMessage({ fiscaliza: 'salvos-transparencia', nomes }, dono.current.origem);
  const fechar = () => { setLista(null); cheio.current = false; dono.current = null; }; // o portal só entrega de novo com outro clique lá
  const gravar = async () => {
    setOcupado(true); const feitos = linhas.filter((x) => x.igual).map((x) => x.entregue), falhas = [];
    try {
      await comProgresso(async ({ signal, texto } = {}) => { for (const [i, x] of salvar.entries()) {
        const andou = (p) => { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Salvando ${i + 1} de ${salvar.length}: ${x.nome}, ${p}%`); }, dados = { ...x, arquivo: x.arquivo.name, entidade: x.antes?.entidade || x.entidade };
        try { await (x.tipo ? gravarEnvio : gravarTabela)(dados, andou); feitos.push(x.entregue); } catch (e) { if (signal?.aborted) throw e; falhas.push(`${x.nome}: ${msgErro(e)}`); } } }, 'Salvando os dados do portal…');
    } catch (e) { falhas.push(msgErro(e)); }
    contar(feitos); dispatchEvent(new Event('vs-mudou')); setOcupado(false);
    if (falhas.length) { toast(falhas.join(' ')); setLista(lista.filter((x) => !feitos.includes(x.entregue))); } else { toast(salvar.length === 1 ? 'Arquivo do portal salvo.' : `${salvar.length} arquivos do portal salvos.`); fechar(); }
  };
  const trocar = (x) => setFora((f) => { const s = new Set(f); if (!s.delete(x.entregue)) s.add(x.entregue); return s; });
  return html`<${Janela} titulo="Conferir o que veio do portal" larga onFechar=${ocupado ? () => {} : fechar}>
    <div class="scroll"><${Ordem} itens=${linhas} por=${[null, (x) => x.nome, (x) => x.entidade, (x) => Number(x.ano) || null, (x) => (x.r ? x.linhas : null), (x) => (x.erro ? 'Erro' : x.igual || x.outro ? 'Já guardado' : x.alerta ? 'Conferir' : 'Novo')]}>${(ord, clicar) => html`<table class="vs-tab com-marcados vs-tr-veio"><thead onClick=${clicar}><tr><th></th><th>Consulta</th><th>Entidade</th><th>Ano</th><th class="num">Linhas</th><th>Situação</th></tr></thead><tbody>${ord.map((x) => html`<tr key=${x.entregue}>
      <td><input type="checkbox" aria-label=${'Salvar ' + x.nome} checked=${marcada(x)} disabled=${!x.pode || ocupado} onChange=${() => trocar(x)} /></td><td><b>${x.nome}</b></td><td>${x.entidade || '-'}</td><td>${x.ano || '-'}</td><td class="num">${x.r ? n(x.linhas) : '-'}</td>
      <td>${x.erro ? html`<span class="red">${x.erro}</span>` : x.igual ? html`<span class="green">Já está guardado, igual, desde ${quandoBR(x.igual.criado_em)}.</span>` : x.outro ? html`<span class="red">O mesmo conteúdo já está guardado em outra consulta, entidade ou ano.</span>` : html`${x.alerta ? html`<span class="red">${x.alerta} Marque para salvar assim mesmo. </span>` : ''}${x.detalhe} ${x.antes ? `Entra no lugar do enviado ${quandoBR(x.antes.criado_em)}.` : ''}`}</td></tr>`)}</tbody></table>`}<//></div>
    <p class="note">Vai ocupar até ${mb(bytes)} no banco. Os nomes de servidores ficam como o portal publica. CPF não é guardado.</p>${cabe ? '' : html`<p class="red">Não cabe no limite de ${mb(uso.limite)}. Desmarque alguns.</p>`}
    <p class="vs-acoes"><button type="button" disabled=${ocupado} onClick=${() => { contar(linhas.filter((x) => x.igual).map((x) => x.entregue)); fechar(); }}>Fechar</button>${linhas.some((x) => x.pode) ? html`<button type="button" class="primary" disabled=${ocupado || !salvar.length || !cabe} onClick=${gravar}>${salvar.length === 1 ? 'Salvar 1 arquivo' : `Salvar ${salvar.length} arquivos`}</button>` : ''}</p><//>`;
}
