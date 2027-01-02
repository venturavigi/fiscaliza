/* Estrutura do app: login, conta e guarda dos recibos.
   - Login pelo Supabase (e-mail e senha), com cadastro, confirmação por e-mail e troca de senha.
   - Recibos: cada PDF fica no armazenamento privado "recibos" (pasta do próprio usuário) e numa linha da tabela
     "recibos"; uma cópia fica no navegador (IndexedDB) para abrir rápido. Ao entrar, só o que falta é baixado.
   - Preferências da tela (período, folhas já vistas…) ficam na tabela "preferencias", iguais em todo aparelho.
   - folha.js (leitura e conferências) usa daqui: window.fileDB, window.CA_CLOUD, window.CA_TOAST e window.caConfirm. */
(function () {
  'use strict';
  const C = window.APP_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const KIND = 'folha_pagamento', BUCKET = 'recibos', TABLE = 'recibos', PREFS = 'preferencias';
  const PREF_PREFIX = 'ca_folha';
  const DEL_KEY = 'app_pending_delete';

  for (const el of document.querySelectorAll('[data-app-name]')) el.textContent = C.name || 'App';
  for (const el of document.querySelectorAll('[data-app-tagline]')) el.textContent = C.tagline || '';
  document.title = C.name || document.title;

  /* ---------------- avisos e confirmação ---------------- */
  let toastTimer = null;
  window.CA_TOAST = (msg) => {
    const t = $('toast'); if (!t) return;
    t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
  };
  window.caConfirm = (message, o = {}) => new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'ca-confirm';
    d.innerHTML = '<p></p><div class="ca-confirm-actions"><button type="button" data-v="0"></button><button type="button" data-v="1"></button></div>';
    d.querySelector('p').textContent = message; d.setAttribute('aria-label', message);
    if (o.cancel === false) d.querySelector('[data-v="0"]').remove(); // só um aviso, com um botão
    else d.querySelector('[data-v="0"]').textContent = o.cancel || 'Cancelar';
    const ok = d.querySelector('[data-v="1"]'); ok.textContent = o.ok || 'Confirmar'; ok.className = o.danger ? 'danger-btn' : 'primary';
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; if (d.open) d.close(); d.remove(); resolve(v); };
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) done(b.dataset.v === '1'); else if (e.target === d) done(false); });
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    document.body.appendChild(d); d.showModal(); ok.focus();
  });
  const status = (msg, bad) => { const s = $('authMsg'); if (!s) return; s.textContent = msg || ''; s.classList.toggle('bad', !!bad); s.hidden = !msg; };
  const syncNote = (msg) => { const s = $('syncNote'); if (s) { s.textContent = msg || ''; s.hidden = !msg; } };

  if (!C.supabaseUrl || !C.supabaseKey || !window.supabase?.createClient) {
    show('auth');
    status(!window.supabase?.createClient ? 'Não foi possível carregar a conexão. Verifique sua internet ou bloqueadores e recarregue a página.'
      : 'App ainda não configurado: preencha supabaseUrl e supabaseKey em config.js.', true);
    for (const f of document.querySelectorAll('#authBox form')) f.querySelectorAll('input,button').forEach((x) => { x.disabled = true; });
    return;
  }
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, ...(window.VS_OFFLINE?.guardaSessao ? { storage: window.VS_OFFLINE.guardaSessao } : {}) } });
  let user = null;
  const INATIVO_MS = 2 * 60 * 60 * 1000, ATIVIDADE_KEY = 'vs_ultima_atividade';
  let ultimaAtividade = 0, atividadeSalva = 0, vigiaInativo = 0, saindoInativo = false;
  const lerAtividade = () => {
    let n = ultimaAtividade;
    try { n = Math.max(n, Number(localStorage.getItem(ATIVIDADE_KEY)) || 0); } catch (e) { /* memória da aba */ }
    ultimaAtividade = n; return n;
  };
  const registrarAtividade = () => {
    const agora = Date.now(); ultimaAtividade = agora;
    if (agora - atividadeSalva < 30000) return;
    atividadeSalva = agora; try { localStorage.setItem(ATIVIDADE_KEY, String(agora)); } catch (e) { /* memória da aba */ }
  };
  // No aplicativo do celular a conta fica aberta: sem internet não daria para entrar de novo (quem protege é o bloqueio do aparelho).
  const expirouPorInatividade = () => { if (window.VS_OFFLINE?.noApp) return false; const t = lerAtividade(); return !!t && Date.now() - t >= INATIVO_MS; };
  const pararVigiaInativo = () => { if (vigiaInativo) clearInterval(vigiaInativo); vigiaInativo = 0; };
  const sairPorInatividade = async () => {
    if (saindoInativo) return;
    saindoInativo = true; pararVigiaInativo();
    try { await window.APP_FECHAR_MODO?.(); await sb.auth.signOut(); } catch (e) { /* o app ainda volta à tela de entrada */ }
    leave(); status('Sessão encerrada após 2 horas sem uso. Entre novamente.'); saindoInativo = false;
  };
  const iniciarVigiaInativo = () => {
    pararVigiaInativo();
    vigiaInativo = setInterval(() => { if (user && expirouPorInatividade()) sairPorInatividade(); }, 15000);
  };
  for (const evento of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(evento, registrarAtividade, { passive: true });
  window.addEventListener('storage', (e) => { if (e.key === ATIVIDADE_KEY) ultimaAtividade = Number(e.newValue) || 0; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && user && expirouPorInatividade()) sairPorInatividade(); });
  window.APP_SB = sb; // usado pelas abas (public/app/)

  /* A chave de acesso vale 1 hora e é renovada sozinha; se o computador dormiu, pode ter vencido. Devolve true quando renovou.
     Se o servidor recusar a renovação, volta à tela de entrada; se só faltou internet, a pessoa continua onde está. */
  let renovando = null;
  window.APP_RENOVAR = () => {
    renovando = renovando || (async () => {
      const { data, error } = await sb.auth.refreshSession().catch((e) => ({ error: e }));
      if (data?.session) return true;
      if (error && (/Retryable|Fetch/i.test(error.name || '') || /fetch|network/i.test(error.message || ''))) return false;
      if (user) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); if (user) leave(); status('A sua sessão venceu. Entre de novo para continuar.'); }
      return false;
    })().finally(() => { renovando = null; });
    return renovando;
  };

  /* ---------------- telas ---------------- */
  function show(which) {
    $('authScreen').hidden = which !== 'auth';
    $('appScreen').hidden = which !== 'app';
    document.body.dataset.screen = which;
  }
  function form(name) {
    for (const f of document.querySelectorAll('#authBox form')) f.hidden = f.dataset.form !== name;
    const t = document.querySelector('#authBox .auth-titulo');
    if (t) t.textContent = { forgot: 'Esqueci a senha', reset: 'Nova senha', mfa: 'Segunda etapa' }[name] || 'Entrar';
    status('');
    document.querySelector(`#authBox form[data-form="${name}"] input`)?.focus();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (b) { e.preventDefault(); if (b.dataset.go === 'sair') sb.auth.signOut({ scope: 'local' }).catch(() => {}).then(() => form('login')); else form(b.dataset.go); }
    // Menu da conta: fecha ao escolher uma opção ou ao clicar fora.
    for (const m of document.querySelectorAll('.app-menu[open]')) if (!m.contains(e.target) || e.target.closest('.app-menu > div > *')) m.open = false;
  });

  /* ---------------- arquivos no navegador (IndexedDB, um banco por conta) ---------------- */
  let dbName = '';
  function openDB() {
    return new Promise((ok, no) => {
      const r = indexedDB.open(dbName, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('files')) r.result.createObjectStore('files', { keyPath: 'id', autoIncrement: true }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  async function local(action, data) {
    if (!dbName) throw new Error('sem conta');
    const db = await openDB();
    return new Promise((ok, no) => {
      const tx = db.transaction('files', action === 'getAll' || action === 'get' ? 'readonly' : 'readwrite'), s = tx.objectStore('files');
      const q = action === 'getAll' ? s.getAll() : action === 'get' ? s.get(data) : action === 'add' ? s.add(data) : action === 'put' ? s.put(data) : action === 'delete' ? s.delete(data) : s.clear();
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
      tx.oncomplete = () => db.close(); tx.onerror = () => { db.close(); no(tx.error); };
    });
  }

  /* ---------------- recibos na conta (armazenamento + tabela) ---------------- */
  const sending = new Map();
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  async function removeCloud(rec) {
    if (rec.cloudId) { const { error } = await sb.from(TABLE).delete().eq('id', rec.cloudId); if (error) throw error; }
    if (rec.cloudPath) { const { error } = await sb.storage.from(BUCKET).remove([rec.cloudPath]); if (error) console.warn('Arquivo do recibo', error); }
  }
  async function sendOne(rec) {
    if (!user || rec.cloudPath || !rec.blob) return;
    const path = user.id + '/' + uuid() + '.pdf';
    const { error: upErr } = await sb.storage.from(BUCKET).upload(path, rec.blob, { contentType: 'application/pdf', upsert: false });
    if (upErr) throw upErr;
    const { data, error } = await sb.from(TABLE).insert({ name: String(rec.name || 'recibo.pdf').slice(0, 200), size_bytes: rec.size || rec.blob.size, object_path: path }).select('id').single();
    if (error) { await sb.storage.from(BUCKET).remove([path]).catch(() => {}); throw error; }
    const cur = await local('get', rec.id);
    if (cur) await local('put', { ...cur, cloudPath: path, cloudId: data.id });
    else await removeCloud({ cloudPath: path, cloudId: data.id }).catch(() => {}); // apagado enquanto era enviado
  }
  function send(rec) {
    if (sending.has(rec.id)) return sending.get(rec.id);
    const p = sendOne(rec)
      .then(() => { if (!sending.size || sending.size === 1) syncNote(''); })
      .catch((e) => { console.warn('Envio do recibo', e); syncNote('Um recibo ainda não foi salvo na sua conta (sem conexão?). O app tenta de novo.'); throw e; })
      .finally(() => sending.delete(rec.id));
    sending.set(rec.id, p); return p;
  }
  const pendingDel = () => { try { const v = JSON.parse(localStorage.getItem(DEL_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const setPendingDel = (v) => { try { localStorage.setItem(DEL_KEY, JSON.stringify(v)); } catch (e) { /* ignora */ } };

  // Interface que folha.js usa (a mesma do app de origem): getAll, get, add, put, delete, clear.
  window.fileDB = async (action, data) => {
    if (action === 'add') { const id = await local('add', data); send({ ...data, id }).catch(() => {}); return id; }
    if (action === 'delete') {
      const rec = await local('get', data); await local('delete', data);
      if (rec && (rec.cloudId || rec.cloudPath)) {
        try { await removeCloud(rec); }
        catch (e) { console.warn('Apagar recibo', e); setPendingDel([...pendingDel(), { cloudId: rec.cloudId, cloudPath: rec.cloudPath }]); }
      }
      return undefined;
    }
    return local(action, data);
  };

  async function syncDown() {
    for (const d of pendingDel()) { try { await removeCloud(d); setPendingDel(pendingDel().filter((x) => x.cloudPath !== d.cloudPath)); } catch (e) { /* tenta depois */ } }
    const { data: rows, error } = await sb.from(TABLE).select('id,name,size_bytes,object_path,created_at').order('created_at');
    if (error) throw error;
    const gone = new Set(pendingDel().map((d) => d.cloudPath));
    const cloud = new Map(rows.filter((r) => !gone.has(r.object_path)).map((r) => [r.object_path, r]));
    const all = await local('getAll');
    const have = new Set();
    for (const f of all) {
      if (!f.cloudPath) continue;
      if (!cloud.has(f.cloudPath) || !f.blob || have.has(f.cloudPath)) await local('delete', f.id); else have.add(f.cloudPath);
    }
    const need = [...cloud.values()].filter((r) => !have.has(r.object_path));
    let changed = all.length !== have.size || need.length > 0;
    if (need.length) syncNote(`Baixando ${need.length === 1 ? '1 recibo' : need.length + ' recibos'} da sua conta…`);
    let failed = 0;
    const queue = need.slice();
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length) {
        const r = queue.shift();
        try {
          const { data: blob, error: e } = await sb.storage.from(BUCKET).download(r.object_path); if (e) throw e;
          await local('add', { kind: KIND, name: r.name, type: 'application/pdf', size: r.size_bytes || blob.size, addedAt: Date.parse(r.created_at) || Date.now(), blob, cloudPath: r.object_path, cloudId: r.id });
        } catch (e) { failed++; console.warn('Baixar recibo', r.name, e); }
      }
    }));
    syncNote(failed ? `${failed === 1 ? 'Um recibo não pôde ser baixado' : failed + ' recibos não puderam ser baixados'} agora. Recarregue a página para tentar de novo.` : '');
    for (const f of await local('getAll')) if (!f.cloudPath && f.blob) send(f).catch(() => {});
    return changed;
  }

  /* ---------------- preferências da tela ---------------- */
  const prefKeys = () => { const k = []; for (let i = 0; i < localStorage.length; i++) { const x = localStorage.key(i); if (x && x.startsWith(PREF_PREFIX)) k.push(x); } return k; };
  let prefTimer = null;
  async function savePrefs() {
    if (!user) return;
    const data = {}; for (const k of prefKeys()) data[k] = localStorage.getItem(k);
    const { error } = await sb.from(PREFS).upsert({ user_id: user.id, data, updated_at: new Date().toISOString() });
    if (error) console.warn('Preferências', error);
  }
  async function loadPrefs() {
    if (window.VS_OFFLINE?.noApp && !window.VS_OFFLINE.rede()) return; // sem internet, ficam as deste aparelho
    for (const k of prefKeys()) localStorage.removeItem(k); // eram de outra conta neste navegador
    const { data, error } = await sb.from(PREFS).select('data').eq('user_id', user.id).maybeSingle();
    if (error) { console.warn('Preferências', error); return; }
    for (const [k, v] of Object.entries(data?.data || {})) if (k.startsWith(PREF_PREFIX) && typeof v === 'string') { try { localStorage.setItem(k, v); } catch (e) { /* ignora */ } }
  }
  window.CA_CLOUD = {
    isReady: () => !!user,
    getCurrentUser: () => user,
    scheduleSync: () => { clearTimeout(prefTimer); prefTimer = setTimeout(() => savePrefs().catch(() => {}), 1500); },
    markRemoved() {}, markRemovedFile() {},
  };
  window.addEventListener('pagehide', () => { if (prefTimer) { clearTimeout(prefTimer); savePrefs().catch(() => {}); } });

  /* ---------------- entrada no app ---------------- */
  let entering = null;
  /* Verificação em duas etapas (só o Administrador liga, no Meu perfil): a senha já foi aceita e falta o código do celular.
     Sem o código, o banco também não entrega nada (supabase/seguranca.sql). */
  async function faltaCodigo() {
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => ({}));
    return data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
  }
  async function enter(u) {
    if (user?.id === u.id) return;
    if (expirouPorInatividade()) { await sairPorInatividade(); return; }
    if (entering) return entering;
    entering = (async () => {
      if (await faltaCodigo()) { if (document.querySelector('#authBox form[data-form="mfa"]').hidden || $('authScreen').hidden) { show('auth'); form('mfa'); } return; }
      if (!lerAtividade()) registrarAtividade();
      user = u; dbName = 'app-recibos-' + u.id;
      iniciarVigiaInativo();
      window.VS_OFFLINE?.entrar(u.id);
      show('app');
      window.APP_USER = u; document.dispatchEvent(new CustomEvent('app-user', { detail: u }));
      window.CA_RENDER_FOLHA?.(); // primeiro o que já está neste aparelho
      if (window.VS_OFFLINE?.noApp && !(await window.VS_OFFLINE.conferirRede())) return; // sem internet: ficam os recibos deste aparelho
      try { await loadPrefs(); } catch (e) { console.warn(e); }
      try { if (await syncDown()) document.dispatchEvent(new CustomEvent('ca-cloud-files-restored')); else window.CA_RENDER_FOLHA?.(); }
      catch (e) { console.warn('Recibos da conta', e); syncNote('Não foi possível conferir os recibos da sua conta agora. Os deste aparelho continuam aqui.'); window.CA_RENDER_FOLHA?.(); }
    })().finally(() => { entering = null; });
    return entering;
  }
  function leave() {
    pararVigiaInativo();
    user = null; dbName = ''; window.APP_USER = null; show('auth'); form('login');
    document.dispatchEvent(new CustomEvent('app-leave'));
  }

  const busy = (f, on) => f.querySelectorAll('button,input').forEach((x) => { x.disabled = on; });
  const val = (f, n) => (f.elements[n]?.value || '').trim();
  const msgOf = (e) => {
    const m = String(e?.message || e || '');
    if (/totp|mfa/i.test(m)) return 'Código errado ou vencido. Digite o que está aparecendo agora no celular.';
    if (/invalid login credentials/i.test(m)) return 'Usuário ou senha incorretos.';
    if (/email not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    if (/password.*(least|short|weak)/i.test(m)) return 'Senha fraca: use pelo menos 8 caracteres' + (/character|lower|upper|digit/i.test(m) ? ', com letras e números' : '') + '.';
    if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
    if (/different from the old/i.test(m)) return 'A senha nova precisa ser diferente da atual.';
    if (/expired|otp|session missing/i.test(m)) return 'Este link já venceu ou foi usado. Peça outro em "Esqueci a senha".';
    return !m || /\b(the|not|could|cannot|failed|invalid|error|unexpected|database|server)\b/i.test(m) ? 'Não deu certo. Tente de novo em alguns minutos.' : m;
  };
  /* Oferece ao navegador guardar a senha (Chrome e Edge perguntam "Salvar senha?"; os outros percebem sozinhos pelo formulário).
     Quem guarda é o navegador: o app nunca grava a senha. A senha padrão não é oferecida, porque será trocada em seguida. */
  window.APP_OFERECER_SENHA = (usuario, senha) => {
    if (!usuario || !senha || senha === '12345678' || !window.PasswordCredential || !navigator.credentials?.store) return;
    try { navigator.credentials.store(new window.PasswordCredential({ id: usuario, password: senha, name: usuario })).catch(() => {}); } catch (e) { /* navegador sem suporte */ }
  };
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('#authBox form'); if (!f) return;
    e.preventDefault(); busy(f, true); status('');
    try {
      const kind = f.dataset.form, email = val(f, 'email');
      if (kind === 'login') {
        // Entra com o usuário (ex.: marcos.lv → conta interna marcos.lv@fiscaliza.local) ou com o e-mail.
        const login = email.includes('@') ? email : email.toLowerCase() + '@fiscaliza.local';
        const { data, error } = await sb.auth.signInWithPassword({ email: login, password: f.elements.password.value }); if (error) throw error;
        window.APP_OFERECER_SENHA(email, f.elements.password.value);
        await enter(data.user);
      } else if (kind === 'forgot') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw error;
        form('login'); status('Se houver uma conta com ' + email + ', enviamos um link para criar uma nova senha.');
      } else if (kind === 'reset') {
        const p = f.elements.password.value;
        if (p.length < 8) throw new Error('Senha fraca: use pelo menos 8 caracteres.');
        const ruim = window.APP_SENHA_RUIM?.(p, { email: window.APP_USER?.email || (await sb.auth.getSession()).data?.session?.user?.email }); if (ruim) throw new Error(ruim);
        if (p !== f.elements.password2.value) throw new Error('As duas senhas não são iguais.');
        const { data, error } = await sb.auth.updateUser({ password: p }); if (error) throw error;
        history.replaceState(null, '', location.pathname);
        await enter(data.user); window.CA_TOAST('Senha trocada.');
      } else if (kind === 'mfa') {
        const { data: fs, error } = await sb.auth.mfa.listFactors(); if (error) throw error;
        const { data, error: e2 } = await sb.auth.mfa.challengeAndVerify({ factorId: fs.totp[0]?.id, code: val(f, 'code').replace(/\D/g, '') });
        f.reset(); if (e2) throw e2;
        await enter(data.user);
      }
    } catch (err) { status(msgOf(err), true); }
    finally { busy(f, false); }
  });
  const semRede = () => { if (!window.VS_OFFLINE?.noApp || window.VS_OFFLINE.rede()) return false; window.CA_TOAST('Sem internet. Para sair da conta é preciso estar conectado.'); return true; };
  window.APP_SAIR = async () => {
    if (semRede()) return;
    const presos = (await window.VS_OFFLINE?.fila().catch(() => []))?.length || 0;
    if (!(await window.caConfirm(presos ? `Atenção: ${presos === 1 ? 'uma alteração feita' : presos + ' alterações feitas'} sem internet ainda não ${presos === 1 ? 'foi enviada e será perdida' : 'foram enviadas e serão perdidas'} se você sair agora. Sair mesmo assim?` : 'Sair da sua conta neste aparelho?', { ok: 'Sair', danger: !!presos }))) return;
    clearTimeout(prefTimer); await savePrefs().catch(() => {});
    await window.VS_OFFLINE?.sair();
    ultimaAtividade = 0; atividadeSalva = 0; try { localStorage.removeItem(ATIVIDADE_KEY); } catch (e) { /* memória da aba */ }
    await window.APP_FECHAR_MODO?.(); await sb.auth.signOut(); leave();
  };
  window.APP_APAGAR_COPIA = async () => {
    if (semRede()) return;
    if (!(await window.caConfirm('Apagar a cópia dos recibos guardada neste aparelho e sair? Os recibos continuam na sua conta e voltam quando você entrar de novo.', { ok: 'Apagar e sair', danger: true }))) return;
    for (const [, p] of sending) await p.catch(() => {});
    const presos = (await window.VS_OFFLINE?.fila().catch(() => []))?.length || 0;
    if (presos && !(await window.caConfirm(`${presos === 1 ? 'Há 1 alteração feita sem internet que ainda não foi enviada.' : `Há ${presos} alterações feitas sem internet que ainda não foram enviadas.`} Apagar mesmo assim?`, { ok: 'Apagar', danger: true }))) return;
    try { await local('clear'); } catch (e) { /* ignora */ }
    await window.VS_OFFLINE?.sair();
    for (const k of prefKeys()) localStorage.removeItem(k);
    ultimaAtividade = 0; atividadeSalva = 0; try { localStorage.removeItem(ATIVIDADE_KEY); } catch (e) { /* memória da aba */ }
    await window.APP_FECHAR_MODO?.(); await sb.auth.signOut(); leave();
  };

  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { show('auth'); form('reset'); status('Crie uma nova senha para a sua conta.'); return; }
    if (event === 'SIGNED_OUT') { if (user) leave(); return; }
    if (session?.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && !/type=recovery/.test(location.hash)) setTimeout(() => enter(session.user), 0);
    if (event === 'INITIAL_SESSION' && !session) { show('auth'); form('login'); }
  });
})();
