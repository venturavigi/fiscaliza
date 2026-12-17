/* Aba Agenda: semana de segunda a domingo, de 30 em 30 minutos (08:00–11:30 e 13:00–16:30), como a planilha. */
import { html, useState, useRef, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, SeletorEquipe, Etiqueta, equipe, veTudo, equipesGravaveis,
  hojeISO, iso, deISO, somaDias, dataBR, DIAS_SEMANA, CampoEndereco, LinkMapa, BotoesEquipe } from './base.js?v=6';

const manha = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'];
const tarde = ['13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
export const HORARIOS = [...manha, ...tarde];
const min = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/* O horário da grade em que um agendamento começa (o mais próximo antes dele). */
export const vaga = (hora) => { const m = min(hora.slice(0, 5)); let v = HORARIOS[0]; for (const h of HORARIOS) if (min(h) <= m) v = h; return v; };
export const segunda = (d) => { const x = deISO(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return iso(x); };

function FormAgendamento({ ag, onFechar }) {
  const minhas = equipesGravaveis();
  const [f, set] = useState({
    titulo: ag.titulo || '', dia: ag.dia, hora: (ag.hora || '08:00').slice(0, 5), duracao_min: ag.duracao_min || 30,
    equipes: ag.equipes?.length ? ag.equipes : ag.equipe_id ? [ag.equipe_id] : [S.perfil?.equipe_id || minhas[0]?.id].filter(Boolean),
    endereco: ag.endereco || '', observacao: ag.observacao || '',
  });
  const [erro, setErro] = useState('');
  const marcar = (id, sim) => set({ ...f, equipes: sim ? [...f.equipes, id] : f.equipes.filter((x) => x !== id) });
  const salvar = async (e) => {
    e.preventDefault(); setErro('');
    if (!f.equipes.length) return setErro('Escolha pelo menos uma equipe.');
    if (!veTudo() && f.equipes.some((id) => id !== S.perfil?.equipe_id)) return setErro('Fiscal só agenda para a própria equipe.');
    if (!veTudo() && !f.equipes.includes(S.perfil?.equipe_id)) return setErro('Inclua a sua equipe no agendamento.');
    const d = { ...f, titulo: f.titulo.trim(), endereco: f.endereco.trim(), duracao_min: Number(f.duracao_min), equipe_id: f.equipes[0] };
    await tentar(() => q(ag.id ? S.sb.from('agendamentos').update(d).eq('id', ag.id) : S.sb.from('agendamentos').insert(d)), 'Agendamento salvo.');
    onFechar();
  };
  const apagar = async () => {
    if (!(await confirmar('Apagar o agendamento "' + ag.titulo + '"?', { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('agendamentos').delete().eq('id', ag.id)), 'Agendamento apagado.'); onFechar();
  };
  return html`<${Janela} titulo=${ag.id ? 'Agendamento' : 'Novo agendamento'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="O quê" dica="Ex.: Vistoria Padaria Central, LT Valmir, Hospital, Retornos"><input value=${f.titulo} maxlength="160" required autofocus onInput=${(e) => set({ ...f, titulo: e.target.value })} /><//>
      <div class="vs-2c">
        <${Campo} rotulo="Dia"><input type="date" required value=${f.dia} onInput=${(e) => set({ ...f, dia: e.target.value })} /><//>
        <${Campo} rotulo="Horário"><select value=${f.hora} onChange=${(e) => set({ ...f, hora: e.target.value })}>${HORARIOS.map((h) => html`<option value=${h} selected=${h === f.hora}>${h}</option>`)}</select><//>
        <${Campo} rotulo="Duração"><select value=${f.duracao_min} onChange=${(e) => set({ ...f, duracao_min: e.target.value })}>
          ${[30, 60, 90, 120, 150, 180, 210, 240, 300, 360, 480].map((m) => html`<option value=${m}>${m < 60 ? m + ' min' : (m / 60).toString().replace('.', ',') + ' h'}</option>`)}</select><//>
      </div>
      <div class="vs-campo"><span>Equipes (uma ou mais)</span><div class="vs-escolha">
        ${(veTudo() ? S.equipes : minhas).map((e) => html`<label><input type="checkbox" checked=${f.equipes.includes(e.id)} onChange=${(ev) => marcar(e.id, ev.target.checked)} />
          <span class="vs-tag" style=${'--tag:' + e.cor}>${e.nome}</span></label>`)}
      </div></div>
      <${CampoEndereco} valor=${f.endereco} onTroca=${(v) => set({ ...f, endereco: v })} />
      <${Campo} rotulo="Observação (opcional)"><textarea rows="3" maxlength="2000" value=${f.observacao} onInput=${(e) => set({ ...f, observacao: e.target.value })}></textarea><//>
      ${erro ? html`<p class="red">${erro}</p>` : ''}
      ${ag.id ? html`<p class="note"><${Autor} r=${ag} /></p>` : ''}
      <div class="vs-acoes">${ag.id ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button>` : ''}
        <button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${!minhas.length}>Salvar</button></div>
      ${!minhas.length ? html`<p class="note red">Você ainda não está em nenhuma equipe. Peça para colocarem você numa equipe.</p>` : ''}
    </form>
  <//>`;
}

export function Agenda() {
  const [ini, setIni] = useState(segunda(hojeISO()));
  const [filtro, setFiltro] = useState(''), [form, setForm] = useState(null);
  const fim = somaDias(ini, 6), hoje = hojeISO();
  const { dados, erro } = useDados(() => q(S.sb.from('agendamentos').select('*').gte('dia', ini).lte('dia', fim).order('hora')), ['agendamentos'], [ini]);
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(ini, i));
  const lista = (dados || []).filter((a) => !filtro || (a.equipes?.length ? a.equipes : [a.equipe_id]).includes(filtro));
  const seletor = useRef(null);
  const escolherDia = () => { const i = seletor.current; if (!i) return; try { i.showPicker(); } catch (e) { i.focus(); i.click(); } };
  const cores = (a) => (a.equipes?.length ? a.equipes : [a.equipe_id]).map((id) => equipe(id)?.cor || '#2563eb');

  const naCelula = (dia, h) => {
    const out = [];
    for (const a of lista) {
      if (a.dia !== dia) continue;
      const comeca = vaga(a.hora), m0 = min(a.hora.slice(0, 5)), m1 = m0 + a.duracao_min;
      if (comeca === h) out.push({ a, cont: false });
      else if (min(h) > m0 && min(h) < m1) out.push({ a, cont: true });
    }
    return out;
  };
  const cel = (dia, h, i) => {
    const fds = i >= 5;
    return html`<div class=${'vs-ag-cel' + (fds ? ' fds' : '')} onClick=${(e) => { if (!e.target.closest('.vs-ag-item')) novo(dia, h); }}
      title=${'Agendar em ' + dataBR(dia) + ' às ' + h}>
      ${naCelula(dia, h).map(({ a, cont }) => html`<div class="vs-ag-item" style=${'--tag:' + cores(a)[0] + (cores(a).length > 1 ? ';--tag2:' + cores(a)[1] : '') + (cont ? ';opacity:.55' : '')}
        onClick=${() => setForm(a)} title=${a.titulo + (a.endereco ? '\n' + a.endereco : '') + (a.observacao ? '\n' + a.observacao : '')}>
        ${cont ? '↳ ' : ''}${a.titulo}
        ${cont ? '' : html`<small>${a.hora.slice(0, 5)}–${hm(min(a.hora.slice(0, 5)) + a.duracao_min)}${(a.equipes || []).length > 1 ? ' · ' + a.equipes.map((id) => equipe(id)?.nome).filter(Boolean).join(' + ') : ''}${a.endereco ? html` · <${LinkMapa} endereco=${a.endereco}>📍<//>` : ''} · por ${S.pessoas.find((p) => p.id === a.criado_por)?.nome || '—'}</small>`}
      </div>`)}
    </div>`;
  };
  const novo = (dia, hora) => setForm({ dia, hora, equipes: filtro ? [filtro] : undefined });
  const linha = (h) => html`<button type="button" class="vs-ag-hora" title=${'Agendar às ' + h} onClick=${() => novo(dias.includes(hoje) ? hoje : ini, h)}>${h}</button>${dias.map((d, i) => cel(d, h, i))}`;
  return html`<div class="panel">
    <div class="vs-cab">
      <div><h2><button type="button" class="vs-semana-btn" onClick=${escolherDia} title="Escolher um dia">Semana de ${dataBR(ini)} a ${dataBR(fim)} ▾</button></h2>
        <p class="note">Clique na data para escolher um dia e ver a semana dele. Clique num horário para agendar já com a hora escolhida. ${veTudo() ? 'Você vê todas as equipes.' : 'Você vê a agenda da sua equipe.'}</p></div>
      <div class="vs-linha">
        <button onClick=${() => setIni(somaDias(ini, -7))} aria-label="Semana anterior">◀</button>
        <button onClick=${() => setIni(segunda(hoje))}>Hoje</button>
        <button onClick=${() => setIni(somaDias(ini, 7))} aria-label="Próxima semana">▶</button>
        <input ref=${seletor} type="date" value=${ini} onInput=${(e) => e.target.value && setIni(segunda(e.target.value))} title="Ir para a semana do dia" />
        <button class="primary" onClick=${() => setForm({ dia: dias.includes(hoje) ? hoje : ini, hora: '08:00' })}>+ Agendar</button>
      </div>
    </div>
    ${veTudo() ? html`<${BotoesEquipe} valor=${filtro} onTroca=${setFiltro} />` : ''}
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-ag-wrap"><div class="vs-ag">
      <div class="vs-ag-cab"></div>
      ${dias.map((d) => html`<button type="button" class=${'vs-ag-cab' + (d === hoje ? ' hoje' : '')} onClick=${escolherDia} title="Escolher outro dia">${dataBR(d)}<small>${DIAS_SEMANA[deISO(d).getDay()]}</small></button>`)}
      ${manha.map(linha)}
      <div class="vs-ag-almoco"></div>
      ${tarde.map(linha)}
    </div></div>
    <div class="vs-linha" style="margin-top:10px">${S.equipes.map((e) => html`<${Etiqueta} equipeId=${e.id} />`)}</div>
    ${form ? html`<${FormAgendamento} ag=${form} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}
