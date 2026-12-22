/* Calendário (mês e ano, no estilo do Google Calendário): feriados nacionais, municipais e pontos facultativos.
   A Coordenação e o Administrador incluem à mão ou enviando o arquivo da Prefeitura (lido aqui mesmo, no navegador). */
import { html, useState, useEffect, useRef, podeModerar, confirmar, CampoData, Janela, dataBR, toast, msgErro, comProgresso, hojeISO, iso, deISO, difDias } from './base.js?v=8';
import { feriadosDoPeriodo, adicionarFeriados, alternarFeriado, tirarFeriados } from './feriados.js?v=3';
import { conferirFeriados, lerFeriados } from './feriados-regras.js?v=1';
import { lerArquivo } from './ler-arquivo.js?v=3';

const TIPOS = { nacional: 'Feriados nacionais', feriado: 'Feriados municipais e outros', facultativo: 'Pontos facultativos' };
const TIPO = { nacional: 'Feriado nacional', feriado: 'Feriado municipal ou outro', facultativo: 'Ponto facultativo' };
const ACEITOS = '.pdf,.docx,.odt,.doc,.rtf,.txt,.csv,.html,.htm,.xlsx,.ods,.xls';
const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'], CURTOS = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const primeiroDia = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const nomeMes = (d) => d.toLocaleDateString('pt-BR', { month: 'long' }).replace(/^./, (c) => c.toUpperCase());
const porExtenso = (s) => deISO(s).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/* Semanas inteiras (domingo a sábado), com os dias do mês vizinho, como no Google. */
function diasDaGrade(mes, semanas) {
  const ini = new Date(mes.getFullYear(), mes.getMonth(), 1 - mes.getDay());
  const n = semanas || Math.ceil((mes.getDay() + new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()) / 7);
  return Array.from({ length: n * 7 }, (_, i) => new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i));
}

function MiniMes({ mes, porDia, hoje, escolhido, onDia, onTitulo }) {
  return html`<div class="vs-gc-mini">
    ${onTitulo ? html`<button type="button" class="vs-gc-mini-nome" onClick=${onTitulo}>${nomeMes(mes)}</button>` : ''}
    <div class="vs-gc-mini-grade">${LETRAS.map((l) => html`<i>${l}</i>`)}
      ${diasDaGrade(mes, 6).map((d) => {
        const s = iso(d), fora = d.getMonth() !== mes.getMonth(), f = fora ? null : porDia.get(s);
        return fora && onTitulo ? html`<span></span>` : html`<button type="button" class=${(fora ? 'fora ' : '') + (s === hoje ? 'hoje ' : '') + (s === escolhido ? 'escolhido ' : '') + (f ? 't-' + f.tipo : '')}
          title=${f ? f.nome : null} aria-label=${dataBR(s) + (f ? ', ' + f.nome : '')} onClick=${() => onDia(s)}>${d.getDate()}</button>`;
      })}</div>
  </div>`;
}

function Conferencia({ r, onFechar }) {
  const [ocupado, setOcupado] = useState(false), [feito, setFeito] = useState('');
  const rodar = async (f, texto) => { setOcupado(true); try { await f(); setFeito(texto); } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); } };
  const Lista = ({ titulo, itens, nota }) => (itens.length ? html`<h4>${titulo} <span class="muted">(${itens.length})</span></h4>${nota ? html`<p class="note">${nota}</p>` : ''}
    <ul class="vs-gc-lista">${itens.map((f) => html`<li><i class=${'vs-gc-cor t-' + (f.atual?.tipo || f.tipo)}></i><b>${dataBR(f.dia)}</b><span>${f.atual?.nome || f.nome}</span><small>${TIPO[f.atual?.tipo || f.tipo]}</small></li>`)}</ul>` : null);
  return html`<${Janela} titulo="Feriados do arquivo" onFechar=${onFechar} larga>
    <p>${r.arquivo}: ${r.novos.length ? `${r.novos.length} ${r.novos.length === 1 ? 'data incluída' : 'datas incluídas'} no calendário.` : 'nenhuma data nova.'} Confira com o documento.</p>
    <${Lista} titulo="Incluídos agora" itens=${r.novos} />
    <${Lista} titulo="Já estavam no calendário" itens=${r.jaEstavam} nota="Nada mudou nestes dias." />
    <${Lista} titulo="Tirados antes por vocês" itens=${r.tirados} nota="Alguém tirou estes dias do calendário, por isso não voltaram sozinhos." />
    ${feito ? html`<p class="green">${feito}</p>` : ''}
    <div class="vs-linha vs-gc-botoes">
      ${!feito && r.novos.length ? html`<button type="button" disabled=${ocupado} onClick=${() => rodar(() => tirarFeriados(r.novos), 'Inclusão desfeita.')}>Desfazer a inclusão</button>` : ''}
      ${!feito && r.tirados.length ? html`<button type="button" disabled=${ocupado} onClick=${() => rodar(async () => { for (const f of r.tirados) await alternarFeriado(f.atual, true); }, 'Dias tirados antes voltaram ao calendário.')}>Incluir também os tirados</button>` : ''}
      <button type="button" class="primary" onClick=${onFechar}>Fechar</button></div>
  <//>`;
}

export function Calendario() {
  const [mes, setMes] = useState(() => primeiroDia(new Date())), [modo, setModo] = useState('mes');
  const [feriados, setFeriados] = useState([]), [ocultos, setOcultos] = useState([]), [aberto, setAberto] = useState(null), [resultado, setResultado] = useState(null);
  const [dia, setDia] = useState(''), [nome, setNome] = useState(''), [tipo, setTipo] = useState('feriado'), [ocupado, setOcupado] = useState(false), [arrastando, setArrastando] = useState(false);
  const campoNome = useRef(null), campoArquivo = useRef(null), pode = podeModerar(), hoje = hojeISO(), ano = mes.getFullYear();

  // Um ano para cada lado: cobre as semanas vizinhas e os próximos feriados.
  const carregar = () => feriadosDoPeriodo(`${ano - 1}-12-01`, `${ano + 1}-12-31`, { facultativos: true, estrito: true }).then(setFeriados);
  useEffect(() => {
    const f = () => carregar().catch((e) => toast(msgErro(e)));
    f(); addEventListener('vs-feriados-mudou', f); return () => removeEventListener('vs-feriados-mudou', f);
  }, [ano]);

  const vistos = feriados.filter((f) => f.ativo && !ocultos.includes(f.tipo)), porDia = new Map(vistos.map((f) => [f.dia, f]));
  const irPara = (n) => setMes((d) => new Date(d.getFullYear() + (modo === 'ano' ? n : 0), d.getMonth() + (modo === 'ano' ? 0 : n), 1));
  const escolher = (s) => { if (pode) setDia(s); const d = primeiroDia(deISO(s)); if (+d !== +mes) setMes(d); };
  const clicarDia = (s) => { escolher(s); if (pode) campoNome.current?.focus({ preventScroll: matchMedia('(min-width:901px)').matches }); };
  const proximos = vistos.filter((f) => f.dia >= hoje).slice(0, 5);
  const falta = (s) => { const n = difDias(s, hoje); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`; };

  const salvar = async (e) => {
    e.preventDefault(); if (!dia || !nome.trim()) return toast('Preencha o nome e a data.');
    setOcupado(true);
    try {
      const [ja] = (await feriadosDoPeriodo(dia, dia, { facultativos: true, estrito: true })).filter((f) => f.ativo || f.tipo === 'nacional');
      if (ja?.ativo) return toast(`${dataBR(dia)} já está no calendário: ${ja.nome}.`);
      if (ja) await alternarFeriado(ja, true); else await adicionarFeriados([{ dia, nome, tipo }]);
      setMes(primeiroDia(deISO(dia))); setNome(''); setDia(''); toast('Incluído no calendário.');
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(false); }
  };
  const tirar = async (f) => {
    if (!(await confirmar(`Tirar "${f.nome}" (${dataBR(f.dia)}) do calendário?${f.tipo === 'facultativo' ? '' : ' Ele também sai da Agenda e da conta de horas do Sobreaviso.'}`, { ok: 'Tirar', danger: true }))) return;
    try { await alternarFeriado(f, false); setAberto(null); } catch (e) { toast(msgErro(e)); }
  };
  const importar = async (arquivo) => {
    if (!arquivo) return;
    setOcupado(true);
    try {
      const r = await comProgresso((async () => {
        const { texto } = await lerArquivo(arquivo);
        if (!String(texto || '').trim()) throw new Error('Não achei texto neste arquivo. Se for uma foto ou um PDF escaneado, inclua as datas à mão.');
        const achados = lerFeriados(texto);
        if (!achados.length) throw new Error('Não achei datas de feriado neste arquivo.');
        const c = conferirFeriados(achados, await feriadosDoPeriodo(achados[0].dia, achados[achados.length - 1].dia, { facultativos: true, estrito: true }));
        if (c.novos.length) await adicionarFeriados(c.novos);
        return { ...c, arquivo: arquivo.name };
      })(), `Lendo ${arquivo.name}…`);
      setResultado(r); setMes(primeiroDia(deISO((r.novos[0] || r.jaEstavam[0] || r.tirados[0]).dia))); setModo('ano');
    } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); if (campoArquivo.current) campoArquivo.current.value = ''; }
  };

  const grade = diasDaGrade(mes);
  return html`<section class="panel vs-gc">
    <div class="vs-gc-topo">
      <button type="button" class="vs-gc-hoje" onClick=${() => setMes(primeiroDia(new Date()))}>Hoje</button>
      <button type="button" class="vs-gc-seta" aria-label=${modo === 'ano' ? 'Ano anterior' : 'Mês anterior'} onClick=${() => irPara(-1)}>‹</button>
      <button type="button" class="vs-gc-seta" aria-label=${modo === 'ano' ? 'Próximo ano' : 'Próximo mês'} onClick=${() => irPara(1)}>›</button>
      <h2>${modo === 'ano' ? ano : `${nomeMes(mes)} de ${ano}`}</h2>
      <div class="vs-gc-modo" role="group" aria-label="Exibir">${[['mes', 'Mês'], ['ano', 'Ano']].map(([id, n]) => html`<button type="button" aria-pressed=${modo === id} onClick=${() => setModo(id)}>${n}</button>`)}</div>
    </div>
    <div class="vs-gc-corpo">
      <aside class="vs-gc-lado">
        ${pode ? html`<form class="vs-gc-novo" onSubmit=${salvar}><h3>Incluir feriado</h3>
          <input ref=${campoNome} required maxlength="120" aria-label="Nome do feriado" placeholder="Nome do feriado" value=${nome} onInput=${(e) => setNome(e.target.value)} />
          <${CampoData} required aria="Data do feriado" valor=${dia} onTroca=${setDia} />
          <select aria-label="Tipo" value=${tipo} onChange=${(e) => setTipo(e.target.value)}><option value="feriado">Feriado</option><option value="facultativo">Ponto facultativo</option></select>
          <button class="primary" disabled=${ocupado}>Incluir</button></form>
        <div class=${'vs-gc-envio' + (arrastando ? ' sobre' : '')} onDragOver=${(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave=${() => setArrastando(false)}
          onDrop=${(e) => { e.preventDefault(); setArrastando(false); if (!ocupado) importar(e.dataTransfer.files[0]); }}>
          <h3>Feriados da Prefeitura</h3><p class="note">Envie o decreto ou a lista de feriados. O app inclui as datas que faltam.</p>
          <input ref=${campoArquivo} type="file" hidden accept=${ACEITOS} onChange=${(e) => importar(e.target.files[0])} />
          <button type="button" disabled=${ocupado} onClick=${() => campoArquivo.current.click()}>Enviar arquivo</button></div>` : ''}
        ${modo === 'mes' ? html`<${MiniMes} mes=${mes} porDia=${porDia} hoje=${hoje} escolhido=${dia} onDia=${escolher} />` : ''}
        <div class="vs-gc-tipos"><h3>Mostrar</h3>${Object.entries(TIPOS).map(([id, n]) => html`<label class=${'t-' + id}><input type="checkbox" checked=${!ocultos.includes(id)}
          onChange=${() => setOcultos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))} />${n}</label>`)}</div>
        ${proximos.length ? html`<div class="vs-gc-prox"><h3>Próximos</h3>${proximos.map((f) => html`<button type="button" onClick=${() => { setMes(primeiroDia(deISO(f.dia))); setAberto(f); }}><i class=${'vs-gc-cor t-' + f.tipo}></i><span>${f.nome}<small>${dataBR(f.dia)}, ${falta(f.dia)}</small></span></button>`)}</div>` : ''}
      </aside>
      ${modo === 'ano' ? html`<div class="vs-gc-ano">${Array.from({ length: 12 }, (_, i) => { const m = new Date(ano, i, 1); const abrir = () => { setMes(m); setModo('mes'); }; return html`<${MiniMes} key=${i} mes=${m} porDia=${porDia} hoje=${hoje} onTitulo=${abrir} onDia=${(s) => (porDia.has(s) ? setAberto(porDia.get(s)) : abrir())} />`; })}</div>`
        : html`<div class="vs-gc-mes" style=${`--semanas:${grade.length / 7}`}>
          ${grade.map((d, i) => {
            const s = iso(d), f = porDia.get(s), fora = d.getMonth() !== mes.getMonth();
            return html`<div key=${s} class=${'vs-gc-dia' + (fora ? ' fora' : '') + (s === hoje ? ' hoje' : '') + (s === dia ? ' escolhido' : '') + (pode ? ' pode' : '')} onClick=${() => clicarDia(s)}>
              ${i < 7 ? html`<span class="vs-gc-sem">${CURTOS[i]}</span>` : ''}<span class="vs-gc-num">${d.getDate() === 1 ? `1 ${nomeMes(d).slice(0, 3).toLowerCase()}.` : d.getDate()}</span>
              ${f ? html`<button type="button" class=${'vs-gc-ev t-' + f.tipo} title=${f.nome} onClick=${(e) => { e.stopPropagation(); setAberto(f); }}>${f.nome}</button>` : ''}</div>`;
          })}</div>`}
    </div>
    ${aberto ? html`<${Janela} titulo=${aberto.nome} onFechar=${() => setAberto(null)}>
      <p class="vs-gc-det"><i class=${'vs-gc-cor t-' + aberto.tipo}></i>${TIPO[aberto.tipo]}</p><p>${porExtenso(aberto.dia)}</p>
      <p class="note">${aberto.tipo === 'facultativo' ? 'Não conta como feriado nas horas do Sobreaviso.' : 'Conta como 24 horas no Sobreaviso.'}</p>
      <div class="vs-linha vs-gc-botoes">${pode ? html`<button type="button" class="danger-btn" onClick=${() => tirar(aberto)}>Tirar do calendário</button>` : ''}<button type="button" class="primary" onClick=${() => setAberto(null)}>Fechar</button></div><//>` : ''}
    ${resultado ? html`<${Conferencia} r=${resultado} onFechar=${() => setResultado(null)} />` : ''}
  </section>`;
}
