/* Aba Transparência: "Buscar no portal". O guia das consultas que o portal não deixa buscar sozinho (link de cada uma e o passo a passo), o envio da planilha e a tabela com gráfico
   de cada uma. Leitura e guia em consultas-regras.js; banco em supabase/transparencia-consultas.sql. */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, toast, msgErro, quandoBR, dataBR, Janela, Campo, comProgresso } from './base.js?v=9';
import { lerTabela, reais, curto } from './transparencia-regras.js?v=1';
import { GUIA, consulta, lerConsulta, sugerirGrafico, agrupar } from './consultas-regras.js?v=1';
import { n, administrador, Quadro, Cartoes, Barras, baixarExcel } from './transparencia-pecas.js?v=1';
import { IconeBaixar } from './icone-baixar.js?v=1';

const ENTIDADES = ['MUNICIPIO DE INDAIAL', 'FUNDO MUNICIPAL DE SAUDE'];
const mostrar = (v, tipo) => (v == null ? '-' : tipo === 'dinheiro' ? reais(v) : tipo === 'data' ? dataBR(v) : tipo === 'numero' ? n(v) : v);

/* A planilha lida, antes de salvar. */
function Conferir({ item, arquivo, r, onFechar }) {
  const [entidade, setEntidade] = useState(ENTIDADES[item.grupo === 'Saúde' ? 1 : 0]), [ano, setAno] = useState(String(new Date().getFullYear())), [ocupado, setOcupado] = useState(false), serve = entidade.trim() && Number(ano) >= 2000 && Number(ano) <= 2100;
  const salvar = async () => {
    setOcupado(true);
    try {
      await comProgresso(async () => {
        const id = await q(S.sb.rpc('transp_tabela_comecar', { p_consulta: item.slug, p_entidade: entidade.trim(), p_ano: Number(ano), p_arquivo: arquivo.name, p_colunas: r.colunas }));
        for (let i = 0; i < r.linhas.length; i += 1000) await q(S.sb.rpc('transp_tabela_gravar', { p_tabela: id, p_n: i / 1000, p_linhas: r.linhas.slice(i, i + 1000) }));
        await q(S.sb.rpc('transp_tabela_publicar', { p_tabela: id, p_linhas: r.linhas.length }));
      }, 'Salvando a tabela…');
      toast('Tabela salva.'); dispatchEvent(new Event('vs-mudou')); onFechar();
    } catch (e) { toast(msgErro(e)); setOcupado(false); }
  };
  return html`<${Janela} titulo=${'Conferir: ' + item.nome} larga onFechar=${onFechar}><p class="note">${arquivo.name}: ${n(r.linhas.length)} linha(s) e ${n(r.colunas.length)} coluna(s). ${item.so === 'totais' ? 'Os nomes de pessoas saíram; ficaram só as somas.' : 'CPF não é guardado.'} Veja se as primeiras linhas estão certas.</p>
    <div class="scroll"><table class="vs-tab vs-tr-dados"><thead><tr>${r.colunas.map((c) => html`<th class=${c.tipo === 'dinheiro' || c.tipo === 'numero' ? 'num' : ''}>${c.t}</th>`)}</tr></thead><tbody>${r.linhas.slice(0, 5).map((l) => html`<tr>${l.map((v, i) => html`<td class=${r.colunas[i].tipo === 'texto' ? '' : 'junto'}>${mostrar(v, r.colunas[i].tipo)}</td>`)}</tr>`)}</tbody></table></div>
    <div class="vs-linha"><${Campo} rotulo="Entidade escolhida no portal"><input list="vs-tr-entidades" value=${entidade} maxlength="160" onInput=${(e) => setEntidade(e.target.value)} /><datalist id="vs-tr-entidades">${ENTIDADES.map((e) => html`<option value=${e} />`)}</datalist><//><${Campo} rotulo="Ano"><input inputmode="numeric" maxlength="4" value=${ano} onInput=${(e) => setAno(e.target.value.replace(/\D/g, ''))} /><//></div>
    <p class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button type="button" class="primary" disabled=${ocupado || !serve} onClick=${salvar}>Salvar no banco</button></p><//>`;
}

/* Uma tabela guardada: somas, gráfico à escolha, busca, ordem e Excel. */
function Tabela({ t, onFechar }) {
  const [linhas, setLinhas] = useState(null), [erro, setErro] = useState(''), [busca, setBusca] = useState(''), [ordem, setOrdem] = useState([-1, 1]), [limite, setLimite] = useState(50), [g, setG] = useState(null), cols = t.colunas;
  useEffect(() => { let vivo = true; (async () => { const tudo = []; for (let de = 0; ; de += 20) { const p = await q(S.sb.from('transp_tabela_partes').select('n,linhas').eq('tabela', t.id).order('n').range(de, de + 19)); for (const x of p) tudo.push(...x.linhas); if (p.length < 20) break; } return tudo; })().then((l) => { if (vivo) { setLinhas(l); setG(sugerirGrafico({ colunas: cols, linhas: l })); } }, (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [t.id]);
  const item = consulta(t.consulta), titulo = `${item?.nome || t.consulta}, ${t.ano}`;
  if (!linhas) return html`<${Janela} titulo=${titulo} larga onFechar=${onFechar}>${erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`}<//>`;
  const termo = busca.trim().toLowerCase(), vistas = linhas.filter((l) => !termo || l.some((v, i) => String(mostrar(v, cols[i].tipo)).toLowerCase().includes(termo))), [k, sentido] = ordem;
  if (k >= 0) vistas.sort((a, b) => (a[k] == null) - (b[k] == null) || sentido * (typeof a[k] === 'number' && typeof b[k] === 'number' ? a[k] - b[k] : String(a[k]).localeCompare(String(b[k]), 'pt-BR', { numeric: true })));
  const dinheiros = cols.map((c, i) => [c, i]).filter(([c]) => c.tipo === 'dinheiro'), textos = cols.map((c, i) => [c, i]).filter(([c]) => c.tipo === 'texto');
  const excel = () => baixarExcel(`${t.consulta}-${t.ano}.xlsx`, [{ nome: 'Dados', colunas: cols.map((c) => ({ t: c.t, l: c.tipo === 'texto' ? 34 : 18 })), linhas: vistas.map((l) => l.map((v, i) => (v == null ? '' : mostrar(v, cols[i].tipo)))) }]).catch((e) => toast(msgErro(e)));
  return html`<${Janela} titulo=${titulo} larga onFechar=${onFechar}><p class="note">${t.entidade}. Enviado ${quandoBR(t.criado_em)}. ${item ? html`<a href=${item.link} target="_blank" rel="noopener noreferrer">Abrir no portal</a>` : ''}</p>
    <${Cartoes} itens=${[['Linhas', n(vistas.length), termo ? `de ${n(linhas.length)}` : 'na tabela'], ...dinheiros.slice(0, 3).map(([c, i]) => [c.t, reais(vistas.reduce((s, l) => s + (l[i] || 0), 0)), 'soma'])]} />
    ${g ? html`<${Quadro} largo titulo="Gráfico"><div class="vs-ruas-busca"><label class="vs-linha">Por <select value=${g.por} onChange=${(e) => setG({ ...g, por: Number(e.target.value) })}>${textos.map(([c, i]) => html`<option value=${i} selected=${i === g.por}>${c.t}</option>`)}</select></label>
      <label class="vs-linha">Mostrar <select value=${g.soma} onChange=${(e) => setG({ ...g, soma: Number(e.target.value) })}><option value="-1" selected=${g.soma < 0}>Quantidade</option>${dinheiros.map(([c, i]) => html`<option value=${i} selected=${i === g.soma}>${c.t}</option>`)}</select></label></div>
      <${Barras} itens=${agrupar(vistas, g.por, g.soma).map((x) => ({ nome: x.nome, v: x.v, rotulo: g.soma < 0 ? n(x.v) : curto(x.v), dica: `${g.soma < 0 ? '' : reais(x.v) + ', '}${n(x.n)} linha(s)`, ir: () => setBusca(x.nome) }))} /><//>` : ''}
    <div class="vs-ruas-busca"><input type="search" placeholder="Procurar na tabela" aria-label="Procurar na tabela" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(50); }} /><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <div class="scroll"><table class="vs-tab vs-tr-dados"><thead><tr>${cols.map((c, i) => html`<th class=${c.tipo === 'dinheiro' || c.tipo === 'numero' ? 'num' : ''} aria-sort=${i === k ? (sentido > 0 ? 'ascending' : 'descending') : null}><button type="button" onClick=${() => setOrdem([i, i === k ? -sentido : 1])}>${c.t}${i === k ? (sentido > 0 ? ' ↑' : ' ↓') : ''}</button></th>`)}</tr></thead>
      <tbody>${vistas.slice(0, limite).map((l) => html`<tr>${l.map((v, i) => html`<td class=${cols[i].tipo === 'dinheiro' || cols[i].tipo === 'numero' ? 'num' : cols[i].tipo === 'data' ? 'junto' : ''}>${mostrar(v, cols[i].tipo)}</td>`)}</tr>`)}</tbody></table></div>
    ${vistas.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 100)}>Mostrar mais (${n(vistas.length - limite)})</button></p>` : ''}<//>`;
}

export function Guia() {
  const [tabelas, setTabelas] = useState(null), [erro, setErro] = useState(''), [conferir, setConferir] = useState(null), [aberta, setAberta] = useState(null), campo = useRef(null), alvo = useRef(null), adm = administrador();
  useEffect(() => { let vivo = true; const f = () => q(S.sb.from('transp_tabelas').select('*').eq('publicado', true).order('ano', { ascending: false }).order('entidade')).then((l) => vivo && (setTabelas(l), setErro('')), (e) => vivo && setErro(msgErro(e))); f(); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); }; }, []);
  const ler = async (arquivo) => {
    if (!arquivo) return; const item = alvo.current;
    try {
      if (arquivo.size > 60 * 1048576) throw new Error('Este arquivo passa de 60 MB.');
      const inicio = new Uint8Array(await arquivo.slice(0, 4).arrayBuffer());
      if (inicio[0] === 0x25 && inicio[1] === 0x50) throw new Error('Este é um PDF. Clique de novo na impressora do portal e escolha XLSX ou CSV: assim o app lê todas as colunas.');
      const r = await comProgresso(async () => lerConsulta(await lerTabela(arquivo), { totais: item.so === 'totais' }), 'Lendo o arquivo…'); setConferir({ item, arquivo, r });
    } catch (e) { toast(msgErro(e)); }
  };
  const apagar = async (t) => { if (await confirmar(`Apagar do banco "${consulta(t.consulta)?.nome || t.consulta}, ${t.ano}, ${t.entidade}"?`, { ok: 'Apagar', danger: true })) tentar(() => q(S.sb.rpc('transp_tabela_apagar', { p_tabela: t.id })), 'Tabela apagada.').catch(() => {}); };
  return html`<${Quadro} largo titulo="Outras consultas do portal" nota="Contas do município, Saúde e Contratos se atualizam sozinhos. As consultas abaixo pedem a verificação contra robôs, então uma pessoa precisa salvar o arquivo.">
      <ol class="vs-tr-passos"><li>Clique em <b>Abrir no portal</b>, na consulta que você quer.</li><li>Escolha a entidade e o ano e clique em <b>Consultar</b>. Se aparecer a verificação, marque a caixa.</li><li>Clique no desenho da <b>impressora</b>, embaixo da tabela, e escolha <b>XLSX</b> ou <b>CSV</b>.</li>${adm ? html`<li>Volte aqui e clique em <b>Enviar planilha</b>, na mesma consulta. O app mostra as primeiras linhas antes de salvar.</li>` : html`<li>Entregue o arquivo ao Administrador, que é quem envia.</li>`}</ol>
      ${erro ? html`<p class="red">${erro}</p>` : ''}
      <input ref=${campo} type="file" hidden accept=".csv,.txt,.xlsx,.ods,.xls,.html,.htm,.pdf" onChange=${(e) => { const f = e.target.files[0]; e.target.value = ''; ler(f); }} /><//>
    <div class="vs-fatos-grade">${GUIA.map((g) => html`<${Quadro} titulo=${g.grupo}><ul class="vs-tr-guia">${g.itens.map((x) => { const l = (tabelas || []).filter((t) => t.consulta === x.slug); return html`<li><b>${x.nome}</b><p class="note">${x.para}</p>
        <div class="acoes"><a href=${x.link} target="_blank" rel="noopener noreferrer">Abrir no portal</a>${adm && x.so !== 'link' && tabelas ? html`<button type="button" class="link-btn" onClick=${() => { alvo.current = { ...x, grupo: g.grupo }; campo.current.click(); }}>Enviar planilha</button>` : ''}</div>
        ${l.map((t) => html`<div class="enviada"><button type="button" onClick=${() => setAberta(t)}>Ver ${t.ano}${l.some((y) => y.entidade !== t.entidade) ? ', ' + t.entidade : ''}</button><small class="muted">${n(t.linhas)} linha(s), ${quandoBR(t.criado_em)}</small>${adm ? html`<button type="button" class="link-btn" onClick=${() => apagar(t)}>Apagar</button>` : ''}</div>`)}</li>`; })}</ul><//>`)}</div>
    ${conferir ? html`<${Conferir} ...${conferir} onFechar=${() => setConferir(null)} />` : ''}${aberta ? html`<${Tabela} t=${aberta} onFechar=${() => setAberta(null)} />` : ''}`;
}
