/* Calendário (mês e ano, no estilo do Google Calendário): feriados nacionais, municipais, pontos facultativos e os agendamentos da Agenda
   (cada pessoa vê só os que já vê lá: quem separa é o banco).
   A Coordenação e o Administrador incluem à mão ou enviando o arquivo da Prefeitura (lido aqui mesmo, no navegador). */
import { html, useState, useEffect, useRef, S, q, useLeitura, adiantarLeitura, equipe, podeModerar, confirmar, CampoData, Janela, dataBR, toast, msgErro, comProgresso, hojeISO, iso, deISO, difDias, Falha } from './base.js?v=4dce7c72';
import { feriadosDoPeriodo, useFeriados, adiantarFeriados, adicionarFeriados, alternarFeriado, tirarFeriados } from './feriados.js?v=7fa50eb1';
import { conferirFeriados, lerFeriados } from './feriados-regras.js?v=8a80d5d0';
import { FormAgendamento } from './agenda.js?v=957a8a87';
import { lerArquivo } from './ler-arquivo.js?v=1936c664';

const TIPOS = { nacional: 'Feriados nacionais', feriado: 'Feriados municipais e outros', facultativo: 'Pontos facultativos' };
const MAX_NO_DIA = 3; // agendamentos mostrados em cada dia; os outros ficam em "+N"
const equipesDe = (a) => (a.equipes?.length ? a.equipes : [a.equipe_id]);
const quantos = (n) => `${n} ${n === 1 ? 'agendamento' : 'agendamentos'}`;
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

/* Um mês da vista do ano: o feriado colorido e um ponto nos dias com agendamento. */
function MiniMes({ mes, porDia, agPorDia, hoje, onDia, onTitulo }) {
  return html`<div class="vs-gc-mini">
    <button type="button" class="vs-gc-mini-nome" onClick=${onTitulo}>${nomeMes(mes)}</button>
    <div class="vs-gc-mini-grade">${LETRAS.map((l) => html`<i>${l}</i>`)}
      ${diasDaGrade(mes, 6).map((d) => {
        if (d.getMonth() !== mes.getMonth()) return html`<span></span>`;
        const s = iso(d), f = porDia.get(s), n = agPorDia.get(s)?.length || 0, dica = [f?.nome, n && quantos(n)].filter(Boolean).join(', ');
        return html`<button type="button" class=${(s === hoje ? 'hoje ' : '') + (n ? 'com-ag ' : '') + (f ? 't-' + f.tipo : '')}
          title=${dica || null} aria-label=${dataBR(s) + (dica ? ', ' + dica : '')} onClick=${() => onDia(s)}>${d.getDate()}</button>`;
      })}</div>
  </div>`;
}

/* Um agendamento: hora e título, na cor da equipe. */
const Agendado = ({ a, onAbrir }) => html`<button type="button" class="vs-gc-ag" style=${'--tag:' + (equipe(equipesDe(a)[0])?.cor || '#2563eb')}
  title=${a.hora.slice(0, 5) + ' ' + a.titulo + (a.endereco ? '\n' + a.endereco : '')} onClick=${(e) => { e.stopPropagation(); onAbrir(a); }}><b>${a.hora.slice(0, 5)}</b> ${a.titulo}</button>`;

/* Janela do dia: o feriado e todos os agendamentos; quem monta os feriados também inclui um por aqui. */
function DiaAberto({ dia, feriado, lista, onFechar, onFeriado, onAgendamento, onNovo, onNovoFeriado }) {
  return html`<${Janela} titulo=${porExtenso(dia)} onFechar=${onFechar}>
    ${feriado ? html`<button type="button" class=${'vs-gc-ev t-' + feriado.tipo} onClick=${onFeriado}>${feriado.nome}</button>` : ''}
    <div class="vs-gc-dodia">${lista.map((a) => html`<div key=${a.id}><${Agendado} a=${a} onAbrir=${onAgendamento} />
      <small class="muted">${[equipesDe(a).map((id) => equipe(id)?.nome).filter(Boolean).join(' + '), a.endereco].filter(Boolean).join(' · ')}</small></div>`)}
      ${!lista.length ? html`<p class="muted">Nenhum agendamento neste dia.</p>` : ''}</div>
    <div class="vs-linha vs-gc-botoes"><button type="button" onClick=${onFechar}>Fechar</button>${onNovoFeriado ? html`<button type="button" onClick=${onNovoFeriado}>Incluir feriado neste dia</button>` : ''}<button type="button" class="primary" onClick=${onNovo}>+ Agendar neste dia</button></div>
  <//>`;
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

// Os agendamentos do que está na tela (o ano, um trimestre por vez, para não passar do limite de linhas do banco).
const agendaDe = (modo, mes) => {
  const ano = mes.getFullYear(), grade = diasDaGrade(mes), partes = modo === 'ano' ? [0, 3, 6, 9].map((m) => [iso(new Date(ano, m, 1)), iso(new Date(ano, m + 3, 0))]) : [[iso(grade[0]), iso(grade[grade.length - 1])]];
  return [`calendario:${modo}:${partes[0][0]}`, async () => (await Promise.all(partes.map(([i, f]) => q(S.sb.from('agendamentos').select('*').gte('dia', i).lte('dia', f).order('hora'))))).flat()];
};
// Um ano para cada lado: cobre as semanas vizinhas e os próximos feriados.
const periodo = (ano) => [`${ano - 1}-12-01`, `${ano + 1}-12-31`, { facultativos: true, estrito: true }];
Calendario.adiantar = () => { const mes = primeiroDia(new Date()); return Promise.all([adiantarLeitura(agendaDe('mes', mes)), adiantarFeriados(...periodo(mes.getFullYear()))]); };

export function Calendario() {
  const [mes, setMes] = useState(() => primeiroDia(new Date())), [modo, setModo] = useState('mes');
  const [ocultos, setOcultos] = useState([]), [aberto, setAberto] = useState(null), [diaAberto, setDiaAberto] = useState(''), [form, setForm] = useState(null), [resultado, setResultado] = useState(null);
  const [dia, setDia] = useState(''), [nome, setNome] = useState(''), [tipo, setTipo] = useState('feriado'), [ocupado, setOcupado] = useState(false), [arrastando, setArrastando] = useState(false);
  const campoNome = useRef(null), campoArquivo = useRef(null), pode = podeModerar(), hoje = hojeISO(), ano = mes.getFullYear();

  const { feriados, erro: erroFeriados } = useFeriados(...periodo(ano));
  useEffect(() => { if (erroFeriados) toast(erroFeriados); }, [erroFeriados]);
  const grade = diasDaGrade(mes);
  const { dados: agenda, erro: erroAgenda, recarregar: lerAgenda } = useLeitura(agendaDe(modo, mes), ['agendamentos']);
  const agPorDia = new Map();
  if (!ocultos.includes('agenda')) for (const a of agenda || []) agPorDia.set(a.dia, [...(agPorDia.get(a.dia) || []), a]);

  const vistos = feriados.filter((f) => f.ativo && !ocultos.includes(f.tipo)), porDia = new Map(vistos.map((f) => [f.dia, f]));
  const irPara = (n) => setMes((d) => new Date(d.getFullYear() + (modo === 'ano' ? n : 0), d.getMonth() + (modo === 'ano' ? 0 : n), 1));
  // Agendamento novo, na janela da Agenda. Se a caixa "Agendamentos" estava desmarcada, volta, para o novo aparecer.
  const agendar = (s) => { setOcultos((l) => l.filter((x) => x !== 'agenda')); setDiaAberto(''); setForm({ dia: s }); };
  // Clicar no dia agenda nele; em tela estreita, onde só cabe a quantidade, abre o dia (com o botão de agendar).
  const clicarDia = (s) => (matchMedia('(min-width:901px)').matches ? agendar(s) : setDiaAberto(s));
  const feriadoNoDia = (s) => { setDiaAberto(''); setDia(s); setTimeout(() => campoNome.current?.focus()); }; // depois que a janela devolve o foco
  const diaDoBotao = hoje.slice(0, modo === 'ano' ? 4 : 7) === iso(mes).slice(0, modo === 'ano' ? 4 : 7) ? hoje : iso(modo === 'ano' ? new Date(ano, 0, 1) : mes);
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

  return html`<section class="panel vs-gc">
    <div class="vs-gc-topo">
      <button type="button" class="vs-gc-hoje" onClick=${() => setMes(primeiroDia(new Date()))}>Hoje</button>
      <button type="button" class="vs-gc-seta" aria-label=${modo === 'ano' ? 'Ano anterior' : 'Mês anterior'} onClick=${() => irPara(-1)}>‹</button>
      <button type="button" class="vs-gc-seta" aria-label=${modo === 'ano' ? 'Próximo ano' : 'Próximo mês'} onClick=${() => irPara(1)}>›</button>
      <h2>${modo === 'ano' ? ano : `${nomeMes(mes)} de ${ano}`}</h2>
      <div class="vs-gc-modo" role="group" aria-label="Exibir">${[['mes', 'Mês'], ['ano', 'Ano']].map(([id, n]) => html`<button type="button" aria-pressed=${modo === id} onClick=${() => setModo(id)}>${n}</button>`)}</div>
      <button type="button" class="primary vs-gc-agendar" onClick=${() => agendar(diaDoBotao)}>+ Agendar</button>
    </div>
    ${erroAgenda ? html`<${Falha} erro=${erroAgenda} tentar=${lerAgenda} />` : ''}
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
        <div class="vs-gc-tipos"><h3>Mostrar</h3>${Object.entries({ agenda: 'Agendamentos', ...TIPOS }).map(([id, n]) => html`<label class=${'t-' + id}><input type="checkbox" checked=${!ocultos.includes(id)}
          onChange=${() => setOcultos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))} />${n}</label>`)}</div>
        ${proximos.length ? html`<div class="vs-gc-prox"><h3>Próximos</h3>${proximos.map((f) => html`<button type="button" onClick=${() => { setMes(primeiroDia(deISO(f.dia))); setAberto(f); }}><i class=${'vs-gc-cor t-' + f.tipo}></i><span>${f.nome}<small>${dataBR(f.dia)}, ${falta(f.dia)}</small></span></button>`)}</div>` : ''}
      </aside>
      ${modo === 'ano' ? html`<div class="vs-gc-ano">${Array.from({ length: 12 }, (_, i) => { const m = new Date(ano, i, 1); const abrir = () => { setMes(m); setModo('mes'); }; return html`<${MiniMes} key=${i} mes=${m} porDia=${porDia} agPorDia=${agPorDia} hoje=${hoje} onTitulo=${abrir} onDia=${setDiaAberto} />`; })}</div>`
        : html`<div class="vs-gc-mes" style=${`--semanas:${grade.length / 7}`}>
          ${grade.map((d, i) => {
            const s = iso(d), f = porDia.get(s), ags = agPorDia.get(s) || [], corte = ags.length > MAX_NO_DIA ? MAX_NO_DIA - 1 : MAX_NO_DIA, fora = d.getMonth() !== mes.getMonth();
            return html`<div key=${s} class=${'vs-gc-dia' + (fora ? ' fora' : '') + (s === hoje ? ' hoje' : '') + (s === dia ? ' escolhido' : '') + ' pode'} title=${'Agendar em ' + dataBR(s)} onClick=${() => clicarDia(s)}>
              ${i < 7 ? html`<span class="vs-gc-sem">${CURTOS[i]}</span>` : ''}<button type="button" class="vs-gc-num" title="Ver o dia" onClick=${(e) => { e.stopPropagation(); setDiaAberto(s); }}>${d.getDate() === 1 ? `1 ${nomeMes(d).slice(0, 3).toLowerCase()}.` : d.getDate()}</button>
              ${f ? html`<button type="button" class=${'vs-gc-ev t-' + f.tipo} title=${f.nome} onClick=${(e) => { e.stopPropagation(); setAberto(f); }}>${f.nome}</button>` : ''}
              ${ags.slice(0, corte).map((a) => html`<${Agendado} key=${a.id} a=${a} onAbrir=${setForm} />`)}
              ${ags.length > corte ? html`<button type="button" class="vs-gc-mais" onClick=${(e) => { e.stopPropagation(); setDiaAberto(s); }}>+${ags.length - corte} mais</button>` : ''}
              ${ags.length ? html`<small class="vs-gc-qtd">${ags.length}</small>` : ''}</div>`;
          })}</div>`}
    </div>
    ${diaAberto ? html`<${DiaAberto} dia=${diaAberto} feriado=${porDia.get(diaAberto)} lista=${agPorDia.get(diaAberto) || []} onFechar=${() => setDiaAberto('')}
      onFeriado=${() => { setAberto(porDia.get(diaAberto)); setDiaAberto(''); }} onAgendamento=${(a) => { setDiaAberto(''); setForm(a); }} onNovo=${() => agendar(diaAberto)} onNovoFeriado=${pode ? () => feriadoNoDia(diaAberto) : null} />` : ''}
    ${form ? html`<${FormAgendamento} ag=${form} onFechar=${() => setForm(null)} />` : ''}
    ${aberto ? html`<${Janela} titulo=${aberto.nome} onFechar=${() => setAberto(null)}>
      <p class="vs-gc-det"><i class=${'vs-gc-cor t-' + aberto.tipo}></i>${TIPO[aberto.tipo]}</p><p>${porExtenso(aberto.dia)}</p>
      <p class="note">${aberto.tipo === 'facultativo' ? 'Não conta como feriado nas horas do Sobreaviso.' : 'Conta como 24 horas no Sobreaviso.'}</p>
      <div class="vs-linha vs-gc-botoes">${pode ? html`<button type="button" class="danger-btn" onClick=${() => tirar(aberto)}>Tirar do calendário</button>` : ''}<button type="button" class="primary" onClick=${() => setAberto(null)}>Fechar</button></div><//>` : ''}
    ${resultado ? html`<${Conferencia} r=${resultado} onFechar=${() => setResultado(null)} />` : ''}
  </section>`;
}
