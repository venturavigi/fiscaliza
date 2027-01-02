/* O que cada aba já leu, guardado só enquanto a página está aberta: ao voltar à aba, aparece na hora e é lido de novo por trás.
   Tudo fica separado por dono (conta, nível e equipe), para nunca mostrar a uma pessoa o que outra leu. Sem tela: testado em tests/memoria.test.mjs. */
export function criarMemoria(dono, limite = 80) {
  const guardados = new Map(), pedidos = new Map(); let vez = 0;
  const nome = (chave) => dono() + '|' + chave;
  const lembrado = (chave) => (chave ? guardados.get(nome(chave)) : undefined);
  const guardarEm = (k, dados) => {
    guardados.delete(k); guardados.set(k, dados);
    if (guardados.size > limite) guardados.delete(guardados.keys().next().value); // sai o mais antigo
  };
  const lembrar = (chave, dados) => { if (chave) guardarEm(nome(chave), dados); return dados; };
  /* Lê e guarda. junto: aproveita a leitura igual que já está a caminho (quem clica na aba enquanto ela é adiantada). */
  function ler(chave, carregar, junto) {
    if (!chave) return Promise.resolve().then(carregar);
    const k = nome(chave), v = vez;
    if (junto && pedidos.has(k)) return pedidos.get(k);
    const p = Promise.resolve().then(carregar).then((dados) => {
      if (v === vez && pedidos.get(k) === p) guardarEm(k, dados); // uma leitura mais nova, ou a saída da conta, vale mais
      return dados;
    }).finally(() => { if (pedidos.get(k) === p) pedidos.delete(k); });
    pedidos.set(k, p); return p;
  }
  const adiantar = (chave, carregar) => (lembrado(chave) !== undefined ? Promise.resolve() : ler(chave, carregar, true).then(() => {}, () => {}));
  const esquecer = () => { vez++; guardados.clear(); pedidos.clear(); };
  return { lembrado, lembrar, ler, adiantar, esquecer };
}
