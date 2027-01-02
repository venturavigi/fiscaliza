/* Aba Agenda: semana de segunda a domingo, de 30 em 30 minutos (08:00–11:30 e 13:00–16:30, ou os horários dos Ajustes do app).
   Clicar e arrastar nos horários de um dia marca o período inteiro. Cada agendamento é um bloco que ocupa todos os
   horários dele (como numa agenda de calendário); agendamentos no mesmo horário ficam lado a lado. */
import { html, useState, useRef, useEffect, S, q, tentar, confirmar, useLeitura, adiantarLeitura, Autor, Janela, Campo, Etiqueta, equipe, veTudo, equipesGravaveis,
  hojeISO, iso, deISO, somaDias, dataBR, DIAS_SEMANA, CampoEndereco, LinkMapa, BotoesEquipe, CampoData, nomePessoa, nomeAVista, useSalvar, BotaoSalvar, Falha, qtd, Ajuda, useAlvo, linkDoRegistro } from './base.js?v=4dce7c72';
import { Icone } from './icones.js?v=43575855';
import { NovaMensagem } from './mensagens.js?v=dd075a9e';
import { CampoEmpresa } from './empresas-dados.js?v=90a651d8';
import { enderecoDe, extrasDaEmpresa } from './empresas-regras.js?v=f8c70863';
import { ajustes, camposExtras, CamposExtras } from './ajustes.js?v=d2b32751';
import { horariosDaAgenda, textoDosCampos } from './ajustes-regras.js?v=e35f7f6d';
import { useCelular } from './movel.js?v=daed8f55';
import { useFeriados, adiantarFeriados } from './feriados.js?v=7fa50eb1';

// Horários da grade: 08:00–11:30 e 13:00–16:30, ou os escolhidos em Manutenção → Ajustes (lidos ao abrir a aba).
let { manha, todos: HORARIOS } = horariosDaAgenda();
const min = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/* O horário da grade em que um agendamento começa (o mais próximo antes dele). */
const vaga = (hora) => { const m = min(hora.slice(0, 5)); let v = HORARIOS[0]; for (const h of HORARIOS) if (min(h) <= m) v = h; return v; };
const segunda = (d) => { const x = deISO(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return iso(x); };

/* Usado também pelo Calendário (por isso confere os horários da grade aqui). */
export function FormAgendamento({ ag, onFechar }) {
  ({ manha, todos: HORARIOS } = horariosDaAgenda(ajustes()));
  const minhas = equipesGravaveis();
  const [f, set] = useState({
    titulo: ag.titulo || '', dia: ag.dia, hora: (ag.hora || HORARIOS[0]).slice(0, 5), duracao_min: ag.duracao_min || 30,
    equipes: !veTudo() ? [minhas[0]?.id].filter(Boolean) : ag.equipes?.length ? ag.equipes : ag.equipe_id ? [ag.equipe_id] : [S.perfil?.equipe_id || minhas[0]?.id].filter(Boolean),
    endereco: ag.endereco || '', observacao: ag.observacao || '', extras: ag.extras || {}, cnpj: ag.cnpj || null,
  });
  const [erro, setErro] = useState(''), [avisar, setAvisar] = useState(false);
  const marcar = (id, sim) => set({ ...f, equipes: sim ? [...f.equipes, id] : f.equipes.filter((x) => x !== id) });
  const [salvar, salvando] = useSalvar(async () => {
    setErro('');
    if (!f.equipes.length) return setErro('Escolha pelo menos uma equipe.');
    if (!veTudo() && f.equipes.some((id) => id !== S.perfil?.equipe_id)) return setErro('Fiscal só agenda para a própria equipe.');
    if (!veTudo() && !f.equipes.includes(S.perfil?.equipe_id)) return setErro('Inclua a sua equipe no agendamento.');
    if (f.dia < hojeISO() && f.dia !== (ag.id && ag.dia) && !(await confirmar('O dia ' + dataBR(f.dia) + ' já passou. Agendar mesmo assim?', { ok: 'Agendar' }))) return;
    if (!(await nomeAVista(...f.equipes, ...(ag.id ? ag.equipes || [ag.equipe_id] : [])))) return;
    const d = { ...f, titulo: f.titulo.trim(), endereco: f.endereco.trim(), duracao_min: Number(f.duracao_min), equipe_id: f.equipes[0] };
    if (!camposExtras('agendamentos').length) delete d.extras;
    await tentar(() => q(ag.id ? S.sb.from('agendamentos').update(d).eq('id', ag.id) : S.sb.from('agendamentos').insert(d)), 'Agendamento salvo.');
    onFechar();
  });
  const apagar = async () => {
    if (!(await confirmar('Apagar o agendamento "' + ag.titulo + '"?', { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('agendamentos').delete().eq('id', ag.id)), 'Agendamento apagado.'); onFechar();
  };
  return html`<${Janela} titulo=${ag.id ? 'Agendamento' : 'Novo agendamento'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${CampoEmpresa} rotulo="O quê" dica="Ex.: Vistoria Padaria Central, LT Valmir, Hospital, Retornos. Ao digitar o nome ou o CNPJ de uma empresa, clique nela para preencher o endereço." valor=${f.titulo} cnpj=${f.cnpj} max=${160} comPrefixo
        onTroca=${(titulo, cnpj) => set({ ...f, titulo, cnpj })} onEscolher=${(r, titulo) => set({ ...f, titulo, cnpj: r.id, endereco: enderecoDe(r.item) || f.endereco, extras: extrasDaEmpresa(r, camposExtras('agendamentos'), f.extras) })} />
      <div class="vs-2c">
        <${Campo} rotulo="Dia"><${CampoData} required min="2000-01-01" max=${somaDias(hojeISO(), 5 * 366)} valor=${f.dia} onTroca=${(v) => set({ ...f, dia: v })} /><//>
        <${Campo} rotulo="Horário"><select value=${f.hora} onChange=${(e) => set({ ...f, hora: e.target.value })}>${HORARIOS.map((h) => html`<option value=${h} selected=${h === f.hora}>${h}</option>`)}</select><//>
        <${Campo} rotulo="Duração"><select value=${f.duracao_min} onChange=${(e) => set({ ...f, duracao_min: e.target.value })}>
          ${[...new Set([30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420, 450, 480, 510, 540, Number(f.duracao_min)])].sort((a, b) => a - b).map((m) => html`<option value=${m}>${m < 60 ? m + ' min' : (m / 60).toString().replace('.', ',') + ' h'}</option>`)}</select><//>
      </div>
      ${veTudo() ? html`<div class="vs-campo"><span>Equipes (uma ou mais)</span><div class="vs-escolha">
        ${S.equipes.map((e) => html`<label><input type="checkbox" checked=${f.equipes.includes(e.id)} onChange=${(ev) => marcar(e.id, ev.target.checked)} />
          <span class="vs-tag" style=${'--tag:' + e.cor}>${e.nome}</span></label>`)}
      </div></div>` : minhas.length ? html`<div class="vs-campo"><span>Equipe</span><div><${Etiqueta} equipeId=${minhas[0].id} /></div></div>` : ''}
      <${CampoEndereco} valor=${f.endereco} onTroca=${(v) => set({ ...f, endereco: v })} />
      <${Campo} rotulo="Observação (opcional)"><textarea rows="3" maxlength="2000" value=${f.observacao} onInput=${(e) => set({ ...f, observacao: e.target.value })}></textarea><//>
      <${CamposExtras} tabela="agendamentos" valor=${f.extras} onTroca=${(v) => set({ ...f, extras: v })} />
      ${erro ? html`<p class="red">${erro}</p>` : ''}
      ${ag.id ? html`<p class="note"><${Autor} r=${ag} /></p>` : ''}
      <div class="vs-acoes">${ag.id ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button><button type="button" onClick=${() => setAvisar(true)}><${Icone} n="mensagem" />Enviar mensagem</button>` : ''}
        <button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} disabled=${!minhas.length} /></div>
      ${!minhas.length ? html`<p class="note red">Você ainda não está em nenhuma equipe. Peça para colocarem você numa equipe.</p>` : ''}
    </form>
  <//>${avisar ? html`<${NovaMensagem} assunto=${`${ag.titulo}, ${dataBR(ag.dia)} às ${ag.hora.slice(0, 5)}`} anexo=${{ link: linkDoRegistro('agenda', ag.id), nome: 'o agendamento', equipes: ag.equipes?.length ? ag.equipes : [ag.equipe_id] }} onFechar=${() => setAvisar(false)} />` : ''}`;
}

const AbreTudo = ({ a }) => html`<button type="button" class="vs-abre-tudo" aria-label=${`${a.titulo}, ${dataBR(a.dia)} às ${a.hora.slice(0, 5)}. Abrir o agendamento`}></button>`;

/* No celular: os dias da semana em cima e, embaixo, os agendamentos do dia escolhido, um cartão para cada. */
function DiaNoCelular({ dias, dia, onDia, lista, feriados, cores, onAbrir, onNovo }) {
  const doDia = lista.filter((a) => a.dia === dia).sort((a, b) => a.hora.localeCompare(b.hora)), hoje = hojeISO();
  const feriado = feriados.find((x) => x.dia === dia && x.ativo !== false);
  return html`<div class="vs-dia-cel">
    <div class="vs-dias" role="tablist">${dias.map((d) => { const n = lista.filter((a) => a.dia === d).length;
      return html`<button type="button" role="tab" key=${d} aria-selected=${d === dia} class=${(d === dia ? 'ativo' : '') + (d === hoje ? ' hoje' : '')} onClick=${() => onDia(d)}
        aria-label=${dataBR(d) + ', ' + qtd(n, 'agendamento', 'agendamentos')}><small>${DIAS_SEMANA[deISO(d).getDay()].slice(0, 3)}</small><b>${d.slice(8)}</b><i>${n || ''}</i></button>`; })}</div>
    <h3>${DIAS_SEMANA[deISO(dia).getDay()]}, ${dataBR(dia)}${feriado ? html` <small class="red">${feriado.nome}</small>` : ''}</h3>
    ${doDia.map((a) => html`<article key=${a.id} class="vs-ag-cartao" style=${'--tag:' + cores(a)[0]} onClick=${() => onAbrir(a)}>
      <div class="vs-ag-quando"><b>${a.hora.slice(0, 5)}</b><small>${hm(min(a.hora.slice(0, 5)) + Number(a.duracao_min || 30))}</small></div>
      <div><b>${a.titulo}</b>${a.endereco ? html`<p><${LinkMapa} endereco=${a.endereco} /></p>` : ''}${a.observacao ? html`<p>${a.observacao}</p>` : ''}
        <small class="muted">${(a.equipes?.length ? a.equipes : [a.equipe_id]).map((id) => equipe(id)?.nome).filter(Boolean).join(' + ')} · por ${nomePessoa(a.criado_por)}</small></div>
    </article>`)}
    ${!doDia.length ? html`<p class="vs-vazio">Nada marcado neste dia.</p>` : ''}
    <button type="button" class="primary" onClick=${onNovo}>+ Agendar neste dia</button>
  </div>`;
}

const semana = (ini) => ['agenda:' + ini, () => q(S.sb.from('agendamentos').select('*').gte('dia', ini).lte('dia', somaDias(ini, 6)).order('hora'))];
Agenda.adiantar = () => { const ini = segunda(hojeISO()); return Promise.all([adiantarLeitura(semana(ini)), adiantarFeriados(ini, somaDias(ini, 6))]); };
export function Agenda() {
  const celular = useCelular(), [diaCel, setDiaCel] = useState(hojeISO());
  ({ manha, todos: HORARIOS } = horariosDaAgenda(ajustes()));
  const extras = camposExtras('agendamentos');
  const [ini, setIni] = useState(segunda(hojeISO()));
  const [filtro, setFiltro] = useState(''), [form, setForm] = useState(null);
  const fim = somaDias(ini, 6), hoje = hojeISO();
  useAlvo('agenda', 'agendamentos', (a) => { setIni(segunda(a.dia)); setDiaCel(a.dia); setForm(a); }); // link vindo de uma mensagem
  const { dados, erro, recarregar } = useLeitura(semana(ini), ['agendamentos']);
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(ini, i));
  const diaNaTela = dias.includes(diaCel) ? diaCel : ini; // no celular, um dia por vez
  const { feriados } = useFeriados(ini, fim);
  const lista = (dados || []).filter((a) => !filtro || (a.equipes?.length ? a.equipes : [a.equipe_id]).includes(filtro));
  const seletor = useRef(null);
  const escolherDia = () => { const i = seletor.current?.querySelector('.vs-data-nativo'); if (!i) return; try { i.showPicker(); } catch (e) { i.focus(); i.click(); } };
  const cores = (a) => (a.equipes?.length ? a.equipes : [a.equipe_id]).map((id) => equipe(id)?.cor || '#2563eb');

  // Linha da grade de cada horário: 1 = cabeçalho, depois a manhã, uma linha fina (almoço) e a tarde.
  const linhaDe = (h) => { const i = HORARIOS.indexOf(h); return i < manha.length ? i + 2 : i + 3; };
  const FIM = min(HORARIOS[HORARIOS.length - 1]) + 30;
  // Blocos de cada dia, com a linha de início e de fim; os que se cruzam ganham colunas lado a lado.
  const blocos = (dia) => {
    const bs = lista.filter((a) => a.dia === dia).map((a) => {
      const m0 = min(a.hora.slice(0, 5)), m1 = Math.min(m0 + Number(a.duracao_min || 30), FIM);
      const ini = vaga(a.hora);
      let ult = ini; for (const h of HORARIOS) if (min(h) < m1 && min(h) >= min(ini)) ult = h;
      return { a, m0, m1, r0: linhaDe(ini), r1: linhaDe(ult) + 1 };
    }).sort((x, y) => x.m0 - y.m0 || y.m1 - x.m1);
    const fins = []; // fim de cada coluna
    for (const b of bs) { let c = fins.findIndex((f) => f <= b.m0); if (c < 0) { c = fins.length; fins.push(0); } fins[c] = b.m1; b.col = c; }
    for (const b of bs) b.cols = Math.max(1, ...bs.filter((o) => o.m0 < b.m1 && o.m1 > b.m0).map((o) => o.col + 1));
    return bs;
  };

  // Arrastar: aperta num horário, arrasta pelo mesmo dia e solta; o agendamento já vem com o período escolhido.
  const [arrasto, setArrasto] = useState(null);
  const arrastoRef = useRef(null); arrastoRef.current = arrasto;
  useEffect(() => {
    const solta = () => {
      const g = arrastoRef.current; if (!g) return;
      setArrasto(null);
      const [h0, h1] = [g.de, g.ate].sort((x, y) => min(x) - min(y));
      setForm({ dia: g.dia, hora: h0, duracao_min: min(h1) + 30 - min(h0), equipes: filtro ? [filtro] : undefined });
    };
    addEventListener('pointerup', solta);
    return () => removeEventListener('pointerup', solta);
  }, [filtro]);
  const marcado = (dia, h) => {
    if (!arrasto || arrasto.dia !== dia) return false;
    const [x, y] = [min(arrasto.de), min(arrasto.ate)].sort((p, q2) => p - q2);
    return min(h) >= x && min(h) <= y;
  };
  const cel = (dia, h, i) => html`<div class=${'vs-ag-cel' + (i >= 5 ? ' fds' : '') + (marcado(dia, h) ? ' marcada' : '')}
      style=${`grid-column:${i + 2};grid-row:${linhaDe(h)}`} title=${'Agendar em ' + dataBR(dia) + ' às ' + h + ' (arraste para marcar mais horários)'}
      onPointerDown=${(e) => { if (e.button !== 0) return; e.preventDefault(); setArrasto({ dia, de: h, ate: h }); }}
      onPointerEnter=${() => { const g = arrastoRef.current; if (g && g.dia === dia && g.ate !== h) setArrasto({ ...g, ate: h }); }}></div>`;
  // Dia com agendamentos ao mesmo tempo fica mais largo (a grade rola para o lado), para dar para ler cada um.
  // Fim de semana vazio fica estreito, e assim a semana inteira cabe na tela comum do trabalho (1366 px).
  const porDia = dias.map(blocos), colunas = '62px ' + porDia.map((bs, i) => {
    const n = Math.min(6, Math.max(1, ...bs.map((b) => b.cols)));
    return !bs.length && i >= 5 ? 'minmax(84px,.8fr)' : `minmax(${Math.max(112, 78 * n)}px,${n > 1 ? n : 1.3}fr)`;
  }).join(' ');
  // O botão invisível cobre o bloco: abre pelo mouse e pelo teclado; o link do mapa fica por cima dele.
  const bloco = (b, i) => {
    const a = b.a, cs = cores(a);
    return html`<div class=${'vs-ag-item' + (b.r1 - b.r0 > 1 ? ' longo' : '') + (b.cols > 1 ? ' junto' : '')} key=${a.id}
      style=${`grid-column:${i + 2};grid-row:${b.r0}/${b.r1};--tag:${cs[0]}${cs.length > 1 ? ';--tag2:' + cs[1] : ''};width:calc(${100 / b.cols}% - 4px);margin-left:calc(${(100 * b.col) / b.cols}% + 2px)`}
      onPointerDown=${(e) => e.stopPropagation()} onClick=${() => setForm(a)}
      title=${a.titulo + '\n' + a.hora.slice(0, 5) + '–' + hm(b.m0 + Number(a.duracao_min || 30)) + (a.endereco ? '\n' + a.endereco : '') + (textoDosCampos(extras, a.extras) ? '\n' + textoDosCampos(extras, a.extras) : '') + (a.observacao ? '\n' + a.observacao : '')}>
      <${AbreTudo} a=${a} />
      <b>${a.titulo}</b>
      ${a.endereco ? html`<small class="vs-ag-end"><${LinkMapa} endereco=${a.endereco}><${Icone} n="lugar" tam=${13} />${a.endereco}<//></small>` : ''}
      <small>${a.hora.slice(0, 5)}–${hm(b.m0 + Number(a.duracao_min || 30))}${(a.equipes || []).length > 1 ? ' · ' + a.equipes.map((id) => equipe(id)?.nome).filter(Boolean).join(' + ') : ''}</small>
      <small>por ${nomePessoa(a.criado_por)}</small>
    </div>`;
  };
  const novo = (dia, hora) => setForm({ dia, hora, equipes: filtro ? [filtro] : undefined });
  const horas = HORARIOS.map((h) => html`<button type="button" class="vs-ag-hora" style=${`grid-column:1;grid-row:${linhaDe(h)}`} title=${'Agendar às ' + h} onClick=${() => novo(dias.includes(hoje) ? hoje : ini, h)}>${h}</button>`);
  return html`<div class="panel">
    <div class="vs-cab">
      <div><h2><button type="button" class="vs-semana-btn" onClick=${escolherDia} title="Escolher um dia">Semana de ${dataBR(ini)} a ${dataBR(fim)} ▾</button><${Ajuda} sobre="a Agenda"><ul><li>Clique num horário vazio para agendar.</li><li>Clique e arraste para marcar vários horários de uma vez.</li><li>Clique num agendamento para abrir.</li><li>Clique na data, no alto, para ir a outra semana.</li></ul><//></h2>
        <p class="note">${veTudo() ? 'Você vê todas as equipes.' : 'Você vê a agenda da sua equipe.'}</p></div>
      <div class="vs-linha">
        <button onClick=${() => setIni(somaDias(ini, -7))} aria-label="Semana anterior">◀</button>
        <button onClick=${() => { setIni(segunda(hoje)); setDiaCel(hoje); }}>Hoje</button>
        <button onClick=${() => setIni(somaDias(ini, 7))} aria-label="Próxima semana">▶</button>
        <span ref=${seletor}><${CampoData} valor=${celular ? diaNaTela : ini} onTroca=${(v) => { if (v) { setIni(segunda(v)); setDiaCel(v); } }} title="Ir para a semana do dia" /></span>
        ${celular ? '' : html`<button class="primary" onClick=${() => setForm({ dia: dias.includes(hoje) ? hoje : ini, hora: HORARIOS[0] })}>+ Agendar</button>`}
      </div>
    </div>
    ${veTudo() ? html`<${BotoesEquipe} valor=${filtro} onTroca=${setFiltro} />` : ''}
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    ${celular ? html`<${DiaNoCelular} dias=${dias} dia=${diaNaTela} onDia=${setDiaCel} lista=${lista} feriados=${feriados} cores=${cores} onAbrir=${setForm}
      onNovo=${() => novo(diaNaTela, HORARIOS[0])} />` : html`<div class="vs-ag-wrap"><div class="vs-ag" style=${`grid-template-columns:${colunas};grid-template-rows:auto repeat(${manha.length},minmax(36px,auto)) ${HORARIOS.length > manha.length ? `8px repeat(${HORARIOS.length - manha.length},minmax(36px,auto))` : ''}`}>
      <div class="vs-ag-cab" style="grid-column:1;grid-row:1"></div>
      ${dias.map((d, i) => { const f = feriados.find((x) => x.dia === d && x.ativo !== false); return html`<button type="button" class=${'vs-ag-cab' + (d === hoje ? ' hoje' : '') + (f ? ' feriado' : '')} style=${`grid-column:${i + 2};grid-row:1`} onClick=${escolherDia} title=${f ? f.nome : 'Escolher outro dia'}>${dataBR(d)}<small>${DIAS_SEMANA[deISO(d).getDay()]}${f ? ' · ' + f.nome : ''}</small></button>`; })}
      ${horas}
      ${dias.map((d, i) => HORARIOS.map((h) => cel(d, h, i)))}
      ${HORARIOS.length > manha.length ? html`<div class="vs-ag-almoco" style=${`grid-row:${manha.length + 2}`}></div>` : ''}
      ${porDia.map((bs, i) => bs.map((b) => bloco(b, i)))}
    </div></div>`}
    <div class="vs-linha" style="margin-top:10px">${S.equipes.map((e) => html`<${Etiqueta} equipeId=${e.id} />`)}</div>
    ${form ? html`<${FormAgendamento} ag=${form} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}
