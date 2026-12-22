/* Calendário mensal com feriados nacionais e datas cadastradas pela Coordenação. */
import { html, useState, useEffect, podeModerar, confirmar, CampoData, dataBR, toast } from './base.js?v=8';
import { feriadosDoPeriodo, adicionarFeriado, alternarFeriado } from './feriados.js?v=2';

const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nomeMes = (d) => { const t = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };

export function Calendario() {
  const [mes, setMes] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [feriados, setFeriados] = useState([]), [nome, setNome] = useState(''), [dia, setDia] = useState(''), [salvando, setSalvando] = useState(false);
  const inicio = isoLocal(new Date(mes.getFullYear(), mes.getMonth(), 1));
  const fim = isoLocal(new Date(mes.getFullYear(), mes.getMonth() + 1, 0));
  const carregar = () => feriadosDoPeriodo(inicio, fim).then(setFeriados).catch((e) => toast(e.message || 'Não foi possível carregar os feriados.'));
  useEffect(() => { carregar(); }, [inicio, fim]);
  useEffect(() => { const atualizar = () => carregar(); addEventListener('vs-feriados-mudou', atualizar); return () => removeEventListener('vs-feriados-mudou', atualizar); }, [inicio, fim]);
  const primeira = new Date(mes.getFullYear(), mes.getMonth(), 1);
  const desloc = (primeira.getDay() + 6) % 7;
  const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const celulas = Array.from({ length: Math.ceil((desloc + total) / 7) * 7 }, (_, i) => i - desloc + 1);
  const hoje = isoLocal(new Date());
  const irMes = (n) => setMes((d) => new Date(d.getFullYear(), d.getMonth() + n, 1));
  const tirar = async (f) => {
    if (!(await confirmar(`Tirar "${f.nome}" (${dataBR(f.dia)}) do calendário? Ele também sai da Agenda e da conta de horas do Sobreaviso.`, { ok: 'Tirar', danger: true }))) return;
    try { await alternarFeriado(f.dia, f.nome, false); await carregar(); } catch (e) { toast(e.message); }
  };
  const salvar = async (e) => {
    e.preventDefault(); if (!dia || !nome.trim()) return toast('Preencha o nome e a data.');
    setSalvando(true);
    try { await adicionarFeriado(dia, nome); setNome(''); setDia(''); await carregar(); toast('Feriado adicionado ao calendário.'); }
    catch (err) { toast(err.message || 'Não foi possível salvar o feriado.'); }
    finally { setSalvando(false); }
  };
  return html`<section class="panel vs-calendario">
    <div class="vs-cab"><div><h2>Calendário</h2><p class="note">Feriados nacionais e datas especiais cadastradas para a equipe.</p></div>
      <div class="vs-linha"><button type="button" aria-label="Mês anterior" onClick=${() => irMes(-1)}>‹</button><button type="button" onClick=${() => { const d = new Date(); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hoje</button><button type="button" aria-label="Próximo mês" onClick=${() => irMes(1)}>›</button></div>
    </div>
    <h3 class="vs-cal-mes">${nomeMes(mes)}</h3>
    <div class="vs-cal-grade">
      ${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => html`<div class="vs-cal-semana">${d}</div>`)}
      ${celulas.map((n) => {
        const valido = n >= 1 && n <= total, data = valido ? isoLocal(new Date(mes.getFullYear(), mes.getMonth(), n)) : '';
        const doDia = valido ? feriados.filter((f) => f.dia === data && f.ativo !== false) : [];
        return html`<article class=${'vs-cal-dia' + (!valido ? ' fora' : '') + (data === hoje ? ' hoje' : '') + (valido && podeModerar() ? ' pode' : '') + (valido && data === dia ? ' escolhido' : '')}
          title=${valido && podeModerar() ? 'Clique para usar esta data no formulário abaixo' : null} onClick=${() => { if (valido && podeModerar()) setDia(data); }}>
          ${valido ? html`<span class="vs-cal-num">${n}</span>${doDia.map((f) => html`<div class=${'vs-cal-evento' + (f.manual ? ' manual' : '')} title=${f.nome}>${f.nome}${f.manual ? html`<small> · manual</small>` : ''}${podeModerar() ? html`<button type="button" aria-label=${'Desmarcar ' + f.nome} title="Tirar do calendário" onClick=${(e) => { e.stopPropagation(); tirar(f); }}>×</button>` : ''}</div>`)}` : ''}
        </article>`;
      })}
    </div>
    ${podeModerar() ? html`<form class="vs-cal-add" onSubmit=${salvar}><h3>Adicionar feriado ou data especial</h3><label>Nome<input required maxlength="120" value=${nome} placeholder="Ex.: Feriado municipal" onInput=${(e) => setNome(e.target.value)} /></label><label>Data<${CampoData} required valor=${dia} onTroca=${setDia} /></label><button class="primary" disabled=${salvando}>${salvando ? 'Salvando…' : 'Adicionar ao calendário'}</button></form>` : ''}
  </section>`;
}
