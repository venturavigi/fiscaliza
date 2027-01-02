/* Manutenção > Organização: quatro desenhos, um por vez, em #/manutencao/organizacao/<desenho>.
   equipe = organograma · acessos = fluxograma de quem acessa o quê · mapa = as peças do app · origens = de onde vêm os dados (origens-regras.js). O conteúdo fica em organizacao-regras.js. */
import { html, useState, useEffect, useRef, S, q, NIVEIS, veTudo } from './base.js?v=b4540978';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { ajustes } from './ajustes.js?v=137ece7a';
import { abasAjustadas } from './ajustes-regras.js?v=e35f7f6d';
import { CHEGADAS, ORIGENS, REGRAS, origem, origensDaAba, quadrosDaOrigem } from './origens-regras.js?v=72bb0b63';
import { origensLigadas, ligarOrigens } from './origens.js?v=a16bc79c';
import { IconeEquipe } from './icones-equipe.js?v=948d88ad';
import { organograma, NIVEIS_ORG, ALCANCES, acessosDo, quadroDeAcessos, paradaDe, GRUPOS, PECAS, LIGACOES, vizinhas, TAREFAS, minutos } from './organizacao-regras.js?v=bfa4389b';

const DESENHOS = [['equipe', 'Organograma'], ['acessos', 'Quem acessa o quê'], ['mapa', 'Como o app funciona'], ['origens', 'De onde vêm os dados']];
const nomeDe = (p) => p.nome || p.usuario || p.email;
const quantas = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/* ---------------------------------------------------------------- organograma */
function Organograma() {
  const o = organograma(S.pessoas, S.equipes);
  const equipeDe = (p) => S.equipes.find((e) => e.id === p.equipe_id)?.nome;
  const equipes = [...o.equipes, ...(o.semEquipe.length ? [{ id: 'sem', nome: 'Sem equipe', fiscais: o.semEquipe, outros: [], sem: true }] : [])];
  return html`<section class="panel">
    <div class="vs-cab"><div><h2>Níveis e equipes</h2><p class="note">Cada nível faz tudo o que o de baixo faz. Clique num nível para ver o que ele acessa.</p></div>
      ${veTudo() ? html`<a class="vs-btn" href="#/usuarios">Mudar em Configurações</a>` : ''}</div>
    <ol class="vs-org-niveis">${o.niveis.map((n) => html`<li key=${n.id}><a class=${'vs-org-nivel n-' + n.id} href=${'#/manutencao/organizacao/acessos/' + n.id}>
      <span class="vs-org-tit"><b>${n.nome}</b><small>${quantas(n.pessoas.length, 'pessoa', 'pessoas')}</small></span>
      <span class="vs-org-faz">${n.faz}</span>
      ${n.id !== 'fiscal' && n.pessoas.length ? html`<span class="vs-org-gente">${n.pessoas.map((p) => html`<span key=${p.id}>${nomeDe(p)}${equipeDe(p) ? html` <small>${equipeDe(p)}</small>` : ''}</span>`)}</span>` : ''}</a></li>`)}</ol>
    ${equipes.length ? html`<ul class=${'vs-org-equipes' + (equipes.length > 5 ? ' muitas' : '')} style=${'--n:' + equipes.length}>${equipes.map((e) => html`<li key=${e.id}><div class=${'vs-org-equipe' + (e.sem ? ' sem' : '')}>
      <h3>${e.sem ? '' : html`<${IconeEquipe} icone=${e.icone} cor=${e.cor} tamanho=${18} />`}${e.nome}</h3>
      ${e.fiscais.length ? html`<ul>${e.fiscais.map((p) => html`<li key=${p.id}>${nomeDe(p)}</li>`)}</ul>` : html`<p class="muted">Nenhum fiscal</p>`}
      ${e.outros.length ? html`<p class="note">Também nesta equipe: ${e.outros.map((p) => `${nomeDe(p)} (${NIVEIS[p.nivel]})`).join(', ')}</p>` : ''}
      ${e.sem ? html`<p class="note">Sem equipe, o Fiscal não vê agenda nem retornos.</p>` : ''}</div></li>`)}</ul>` : ''}
    ${o.pendentes.length || o.desativados.length ? html`<div class="vs-org-fora">
      ${o.pendentes.length ? html`<p><b>Aguardando liberação:</b> ${o.pendentes.map(nomeDe).join(', ')}</p>` : ''}
      ${o.desativados.length ? html`<p><b>Contas desativadas:</b> ${o.desativados.map(nomeDe).join(', ')}</p>` : ''}</div>` : ''}
  </section>`;
}

/* ---------------------------------------------------------------- fluxograma dos acessos */
const COLUNAS = ['tudo', 'parte', 'equipe', 'proprio', 'nao'];
function Acessos({ quem }) {
  const pessoa = S.pessoas.find((p) => p.id === quem), parada = paradaDe(pessoa);
  const nivel = pessoa ? pessoa.nivel : NIVEIS_ORG.some((n) => n.id === quem) ? quem : 'fiscal';
  const ir = (x) => { location.hash = '#/manutencao/organizacao/acessos/' + x; };
  const lista = parada === 'nivel' ? acessosDo(ajustes(), nivel, pessoa ? { sobreaviso: !!pessoa.sobreaviso_acesso } : {}) : [];
  const equipe = pessoa && S.equipes.find((e) => e.id === pessoa.equipe_id)?.nome;
  const passou = (i) => (parada === 'nivel' ? 'sim' : parada === 'senha' ? (i < 2 ? 'sim' : 'apagado') : 'sim');
  const dono = pessoa ? nomeDe(pessoa) : NIVEIS[nivel];
  return html`<div>
    <section class="panel">
      <div class="vs-cab"><div><h2>O caminho de quem entra</h2><p class="note">Escolha um nível no desenho, ou uma pessoa, para ver até onde ela chega.</p></div>
        <label class="vs-linha">Ver como <select value=${pessoa ? quem : ''} onChange=${(e) => ir(e.target.value || nivel)}>
          <option value="" selected=${!pessoa}>um nível</option>${[...S.pessoas].sort((a, b) => String(nomeDe(a)).localeCompare(String(nomeDe(b)), 'pt-BR')).map((p) => html`<option value=${p.id} selected=${p.id === quem}>${nomeDe(p)}</option>`)}</select></label></div>
      <div class="vs-org-fluxo">
        <div class="vs-org-passo inicio">Entra com usuário e senha</div>
        <div class=${'vs-org-passo pergunta ' + passou(1)}><b>A senha ainda é a padrão?</b><span class=${'vs-org-desvio' + (parada === 'senha' ? ' aqui' : '')}><i>Sim</i>Cria uma senha própria antes de ver qualquer aba</span></div>
        <div class=${'vs-org-passo pergunta ' + passou(2)}><b>A conta está liberada e ativa?</b><span class=${'vs-org-desvio' + (parada === 'espera' ? ' aqui' : '')}><i>Não</i>Vê só o aviso "Conta aguardando liberação"</span></div>
        <div class=${'vs-org-passo pergunta ' + (parada === 'nivel' ? 'sim' : 'apagado')}><b>Qual é o nível?</b></div>
        <div class="vs-org-ramos" role="group" aria-label="Nível">${[...NIVEIS_ORG].reverse().map((n) => html`<button type="button" key=${n.id} aria-pressed=${parada === 'nivel' && n.id === nivel} onClick=${() => ir(n.id)}>${n.nome}</button>`)}</div>
      </div>
      ${parada === 'nivel' ? html`<h3 class="vs-org-chega">${pessoa ? `${dono} (${NIVEIS[nivel]}${equipe ? ', equipe ' + equipe : ''})` : dono} chega aqui</h3>
        <div class="vs-org-alcances">${COLUNAS.map((c) => { const l = lista.filter((a) => a.alcance === c); return l.length ? html`<section key=${c} class=${'vs-org-alcance a-' + c}><h4>${ALCANCES[c]}</h4>
          <ul>${l.map((a) => html`<li key=${a.id}><b>${a.nome}</b>${a.texto ? html`<span>${a.texto}</span>` : ''}</li>`)}</ul></section>` : ''; })}</div>`
      : html`<p class="vs-org-chega">${parada === 'senha' ? `${dono} ainda não trocou a senha padrão. As abas só aparecem depois disso.` : `${dono} está com a conta ${pessoa.ativo === false ? 'desativada' : 'aguardando liberação'} e não vê os dados do app.`}</p>`}
    </section>
    <section class="panel"><h2>Todos os níveis lado a lado</h2>
      <p class="note">Segue o que está em <a href="#/manutencao/ajustes">Ajustes do app</a>. Esconder uma aba tira do menu, mas não muda quem pode ver os dados no banco.</p>
      <div class="scroll vs-org-rolar"><${Ordem} itens=${quadroDeAcessos(ajustes())} por=${[(l) => l.nome, ...NIVEIS_ORG.map((_, i) => (l) => ALCANCES[l.niveis[i].alcance])]}>${(ord, clicar) => html`<table class="vs-tab vs-org-quadro"><thead onClick=${clicar}><tr><th>Aba</th>${[...NIVEIS_ORG].reverse().map((n) => html`<th>${n.nome}</th>`)}</tr></thead><tbody>
        ${ord.map((l) => html`<tr key=${l.id}><th scope="row">${l.nome}</th>${l.niveis.map((c) => html`<td key=${c.nivel}><span class=${'vs-org-selo a-' + c.alcance} title=${c.texto || null}>${ALCANCES[c.alcance]}</span></td>`)}</tr>`)}
      </tbody></table>`}<//></div></section>
  </div>`;
}

/* ---------------------------------------------------------------- mapa do app */
/* As linhas são medidas na tela: saem do meio do lado de uma peça e chegam no meio do lado da outra. Em tela estreita, as peças ficam empilhadas, sem linhas, e a explicação abre logo abaixo da peça tocada. */
function tracar(caixa) {
  const base = caixa.getBoundingClientRect(), r = {};
  for (const el of caixa.querySelectorAll('[data-peca]')) { const b = el.getBoundingClientRect(); r[el.dataset.peca] = { x: b.left - base.left, y: b.top - base.top, w: b.width, h: b.height }; }
  // Várias linhas no mesmo lado de uma peça se espalham por ele, na ordem da outra ponta, para não se cruzarem.
  // Na mesma coluna, peças vizinhas se ligam por cima e por baixo; as que têm outra no meio, por fora, pela direita.
  const pontas = {}, longe = (a, b) => Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h) > 50;
  const ladoDe = (a, b) => (b.x > a.x + a.w ? 'd' : b.x + b.w < a.x ? 'e' : longe(a, b) ? 'd' : b.y > a.y ? 'b' : 'c');
  LIGACOES.forEach(([de, para], i) => { for (const [eu, outro] of [[de, para], [para, de]]) (pontas[eu + ladoDe(r[eu], r[outro])] ||= []).push({ i, eu, outro }); });
  const ponto = {};
  for (const [k, l] of Object.entries(pontas)) {
    const lado = k.slice(-1), deitado = lado === 'b' || lado === 'c';
    l.sort((a, b) => (deitado ? r[a.outro].x - r[b.outro].x : r[a.outro].y + r[a.outro].h / 2 - r[b.outro].y - r[b.outro].h / 2));
    l.forEach((p, n) => { const c = r[p.eu], f = (n + 1) / (l.length + 1);
      ponto[p.i + p.eu] = { lado, x: lado === 'd' ? c.x + c.w : lado === 'e' ? c.x : c.x + c.w * f, y: lado === 'b' ? c.y + c.h : lado === 'c' ? c.y : c.y + c.h * f }; });
  }
  const FORA = { d: [1, 0], e: [-1, 0], b: [0, 1], c: [0, -1] };
  return { w: base.width, h: base.height, linhas: LIGACOES.map(([de, para], i) => {
    const a = ponto[i + de], b = ponto[i + para], [ax, ay] = FORA[a.lado], [bx, by] = FORA[b.lado], fx = b.x + bx * 5, fy = b.y + by * 5;
    const g = Math.max(14, Math.min(70, Math.hypot(fx - a.x, fy - a.y) / 2));
    return { de, para, d: `M${a.x} ${a.y}C${a.x + ax * g} ${a.y + ay * g} ${fx + bx * g} ${fy + by * g} ${fx} ${fy}` };
  }) };
}

const COLUNAS_DO_MAPA = [['entrega', 'direto', 'pessoa'], ['uso'], ['nuvem'], ['servidor']];
function Mapa() {
  const [sel, setSel] = useState('app'), [t, setT] = useState(null), [backup, setBackup] = useState(null), [estreita, setEstreita] = useState(false), caixa = useRef(null);
  useEffect(() => {
    const el = caixa.current, medir = () => { const e = matchMedia('(max-width:1000px)').matches; setEstreita(e); setT(e ? null : tracar(el)); }; medir();
    const o = new ResizeObserver(medir); o.observe(el); return () => o.disconnect();
  }, []);
  useEffect(() => { let vivo = true; q(S.sb.from('configuracoes').select('valor').eq('chave', 'backup_horarios').maybeSingle()).then((d) => vivo && setBackup(d?.valor)).catch(() => {}); return () => { vivo = false; }; }, []);
  const agenda = [...TAREFAS, ...(Array.isArray(backup) ? backup : []).map((h) => ({ hora: Number(h.slice(0, 2)) + 'h' + h.slice(3).replace('00', ''), texto: 'Backup no computador de quem está marcado, com o Fiscaliza aberto', tarefa: 'backup' + h }))].sort((a, b) => minutos(a.hora) - minutos(b.hora));
  const peca = PECAS.find((p) => p.id === sel), v = vizinhas(sel);
  const vai = (titulo, l) => (l.length ? html`<div><h4>${titulo}</h4><ul>${l.map((x) => html`<li key=${x.id}><button type="button" class="link-btn" onClick=${() => setSel(x.id)}>${x.nome}</button>: ${x.texto}</li>`)}</ul></div>` : '');
  const ficha = html`<div class="vs-org-ficha" aria-live="polite"><h3>${peca.nome}</h3><p>${peca.oque}</p>
        <p><b>Se parar:</b> ${peca.para}${peca.manual ? html` <a href=${'/manual/#' + peca.manual} target="_blank" rel="noopener">Ver no manual</a>` : ''}</p>
        <div class="vs-org-vai">${vai('Recebe de', v.entra)}${vai('Envia para', v.sai)}</div></div>`;
  const grupo = (g) => html`<section class="vs-org-grupo" key=${g}><h3>${GRUPOS[g]}</h3>${PECAS.filter((p) => p.grupo === g).map((p) => html`<button type="button" key=${p.id} data-peca=${p.id}
    class=${p.id === sel ? 'sel' : v.ids.has(p.id) ? 'perto' : ''} aria-pressed=${p.id === sel} onClick=${() => setSel(p.id)}><b>${p.nome}</b><small>${p.curto}</small></button>${estreita && p.id === sel ? ficha : ''}`)}</section>`;
  const linha = (l) => html`<path key=${l.de + l.para} d=${l.d} class=${l.de === sel || l.para === sel ? 'perto' : ''} marker-end=${`url(#vs-org-seta${l.de === sel || l.para === sel ? '-perto' : ''})`} />`;
  const seta = (id) => html`<marker id=${id} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" /></marker>`;
  return html`<div>
    <section class="panel"><h2>As peças do app</h2><p class="note">A seta mostra para onde a informação vai. Clique numa peça para ver o que ela faz, com o que se liga e o que acontece se ela parar.</p>
      <div class="vs-org-mapa" ref=${caixa}>
        ${t ? html`<svg class="vs-org-linhas" width=${t.w} height=${t.h} aria-hidden="true"><defs>${seta('vs-org-seta')}${seta('vs-org-seta-perto')}</defs>
          ${[...t.linhas].sort((a, b) => (a.de === sel || a.para === sel) - (b.de === sel || b.para === sel)).map(linha)}</svg>` : ''}
        ${COLUNAS_DO_MAPA.map((c) => html`<div class="vs-org-coluna" key=${c[0]}>${c.map(grupo)}</div>`)}
      </div>
      ${estreita ? '' : ficha}
    </section>
    <section class="panel"><h2>O que roda sozinho</h2><p class="note">Horário de Brasília. Se alguma falhar, aparece em <a href="#/manutencao/saude">Saúde do app</a>.</p>
      <ol class="vs-org-tarefas">${agenda.map((x) => html`<li key=${x.tarefa}><b>${x.hora}</b><span>${x.texto}</span></li>`)}</ol></section>
  </div>`;
}

/* ---------------------------------------------------------------- de onde vêm os dados */
const FORA_DAS_ABAS = [{ id: 'usuarios', nome: 'Configurações' }, { id: 'manutencao', nome: 'Manutenção' }, { id: 'perfil', nome: 'Meu perfil' }];
function Origens() {
  const [sel, setSel] = useState('o:dom'), [t, setT] = useState(null), [ligado, setLigado] = useState(origensLigadas()), caixa = useRef(null);
  const abas = [...abasAjustadas(ajustes()), ...FORA_DAS_ABAS], [tipo, id] = [sel[0], sel.slice(2)];
  const fios = abas.flatMap((a) => origensDaAba(a.id).map((o) => ({ o, a: a.id })));
  const perto = (x) => (tipo === 'o' ? x.o : x.a) === id, ligados = new Set(fios.filter(perto).flatMap((x) => ['o:' + x.o, 'a:' + x.a]));
  useEffect(() => {
    const el = caixa.current, medir = () => {
      const base = el.getBoundingClientRect(), meio = {};
      for (const b of el.querySelectorAll('[data-fio]')) { const r = b.getBoundingClientRect(); meio[b.dataset.fio] = { e: r.left - base.left, d: r.right - base.left, y: r.top - base.top + r.height / 2 }; }
      setT(matchMedia('(max-width:1000px)').matches ? null : { w: base.width, h: base.height, meio });
    }; medir();
    const o = new ResizeObserver(medir); o.observe(el); return () => o.disconnect();
  }, []);
  const botao = (chave, nome, curto) => html`<button type="button" key=${chave} data-fio=${chave} aria-pressed=${sel === chave} class=${sel === chave ? 'sel' : ligados.has(chave) ? 'perto' : ''} onClick=${() => setSel(chave)}><b>${nome}</b>${curto ? html`<small>${curto}</small>` : ''}</button>${sel === chave ? html`<div class="vs-ori-aqui">${ficha()}</div>` : ''}`;
  const link = (chave, nome) => html`<button type="button" class="link-btn" onClick=${() => setSel(chave)}>${nome}</button>`;
  const ficha = () => {
    if (tipo === 'a') return html`<h3>${abas.find((a) => a.id === id).nome}</h3><dl>${REGRAS[id].map((r) => html`<div key=${r.n}><dt>${r.n}</dt><dd>${r.o.map((o, i) => html`${i ? ' e ' : ''}${link('o:' + o, origem(o).nome)}`)}<small>${r.d}</small></dd></div>`)}</dl>`;
    const o = origem(id);
    return html`<h3>${o.nome}</h3><p>${CHEGADAS[o.chega]}.</p><ol class="vs-ori-caminho">${o.caminho.map((c) => html`<li>${c}</li>`)}</ol><p><b>Quando muda:</b> ${o.quando}</p>
      <h4>Onde aparece</h4><dl>${abas.filter((a) => origensDaAba(a.id).includes(id)).map((a) => html`<div key=${a.id}><dt>${link('a:' + a.id, a.nome)}</dt><dd>${quadrosDaOrigem(id, a.id).join(', ')}</dd></div>`)}</dl>`;
  };
  const fio = (x) => { const a = t.meio['o:' + x.o], b = t.meio['a:' + x.a], m = (a.d + b.e) / 2; return html`<path key=${x.o + x.a} class=${perto(x) ? 'perto' : ''} d=${`M${a.d} ${a.y}C${m} ${a.y} ${m} ${b.y} ${b.e} ${b.y}`} />`; };
  return html`<section class="panel"><div class="vs-cab"><div><h2>De onde vêm os dados</h2><p class="note">Clique numa origem para ver por onde ela passa e onde aparece, ou numa aba para ver de onde vem cada quadro.</p></div>
      <label class="vs-ori-liga"><input type="checkbox" checked=${ligado} onChange=${(e) => { ligarOrigens(e.target.checked); setLigado(e.target.checked); }} /> <span>Mostrar a origem ao parar o mouse em um dado, em todas as abas</span></label></div>
    <div class="vs-ori">
      <div class="vs-ori-mapa" ref=${caixa}>
        ${t ? html`<svg class="vs-org-linhas" width=${t.w} height=${t.h} aria-hidden="true">${[...fios].sort((x, y) => perto(x) - perto(y)).map(fio)}</svg>` : ''}
        <div class="vs-ori-lado">${Object.entries(CHEGADAS).map(([k, nome]) => html`<section class="vs-org-grupo" key=${k}><h3>${nome}</h3>${ORIGENS.filter((o) => o.chega === k).map((o) => botao('o:' + o.id, o.nome, o.curto))}</section>`)}</div>
        <div class="vs-ori-lado"><section class="vs-org-grupo"><h3>Abas do app</h3>${abas.map((a) => botao('a:' + a.id, a.nome))}</section></div>
      </div>
      <div class="vs-org-ficha vs-ori-ficha" aria-live="polite">${ficha()}</div>
    </div></section>`;
}

export function Organizacao() {
  const ler = () => location.hash.split('?')[0].split('/').slice(3);
  const [r, set] = useState(ler());
  useEffect(() => { const f = () => set(ler()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const desenho = DESENHOS.some(([k]) => k === r[0]) ? r[0] : 'equipe';
  return html`<div class="vs-org">
    <nav class="vs-org-abas" aria-label="Desenhos da Organização">${DESENHOS.map(([k, t]) => html`<a key=${k} href=${'#/manutencao/organizacao/' + k} class=${k === desenho ? 'ativo' : ''} aria-current=${k === desenho ? 'page' : null}>${t}</a>`)}</nav>
    ${desenho === 'equipe' ? html`<${Organograma} />` : desenho === 'acessos' ? html`<${Acessos} quem=${r[1]} />` : desenho === 'origens' ? html`<${Origens} />` : html`<${Mapa} />`}
  </div>`;
}
