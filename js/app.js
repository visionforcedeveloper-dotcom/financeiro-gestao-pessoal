/* Gestão Financeira Pessoal — dados em localStorage */

const STORAGE_KEY = "fgp_data_v1";
const THEME_KEY = "fgp_theme";

let lancamentos = [];
let editandoId = null;
const charts = {};

/* ---------- persistência ---------- */

function carregar() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    lancamentos = raw ? JSON.parse(raw).lancamentos || [] : [];
  } catch {
    lancamentos = [];
  }
}

function salvar() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ lancamentos }));
}

/* ---------- utilidades ---------- */

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const brl = (v) =>
  (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const mesDe = (dataISO) => dataISO.slice(0, 7); // "YYYY-MM"

const nomeMes = (ym) => {
  const [a, m] = ym.split("-");
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${nomes[Number(m) - 1]}/${a.slice(2)}`;
};

const mesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const mesesAte = (ym, qtde) => {
  const [a, m] = ym.split("-").map(Number);
  const lista = [];
  for (let i = qtde - 1; i >= 0; i--) {
    const d = new Date(a, m - 1 - i, 1);
    lista.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return lista;
};

function addMeses(ym, n) {
  const [a, m] = ym.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// devolve o dia solicitado, limitado ao último dia do mês informado
function diaDoMes(ym, dia) {
  const [a, m] = ym.split("-").map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  return String(Math.min(dia, ultimo)).padStart(2, "0");
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

/* ---------- cálculos ---------- */

function doMes(ym) {
  const doMesLista = lancamentos.filter((l) => mesDe(l.data) === ym);
  const receitas = doMesLista.filter((l) => l.tipo === "receita");
  const despesas = doMesLista.filter((l) => l.tipo === "despesa");
  const total = (arr) => arr.reduce((s, l) => s + Number(l.valor), 0);
  const pendentes = despesas.filter((l) => !l.pago);
  const pagoPct = despesas.length
    ? Math.round((despesas.filter((l) => l.pago).length / despesas.length) * 100)
    : 0;
  return {
    receita: total(receitas),
    despesa: total(despesas),
    pendenteValor: total(pendentes),
    pendenteQtd: pendentes.length,
    pagoPct,
  };
}

function despesasPorCategoria(ym) {
  const mapa = {};
  lancamentos
    .filter((l) => l.tipo === "despesa" && mesDe(l.data) === ym)
    .forEach((l) => {
      const cat = l.categoria || "Sem categoria";
      mapa[cat] = (mapa[cat] || 0) + Number(l.valor);
    });
  return mapa;
}

/* ---------- abas ---------- */

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
  });
});

/* ---------- dashboard ---------- */

function renderDashboard() {
  const ym = document.getElementById("monthFilter").value || mesAtual();
  const r = doMes(ym);

  document.getElementById("cardReceita").textContent = brl(r.receita);
  document.getElementById("cardDespesa").textContent = brl(r.despesa);
  document.getElementById("cardSobra").textContent = brl(r.receita - r.despesa);
  document.getElementById("cardPendente").textContent = brl(r.pendenteValor);
  document.getElementById("cardPendenteInfo").textContent =
    `${r.pendenteQtd} conta(s) em aberto`;

  const tbody = document.querySelector("#tabelaMes tbody");
  const contas = lancamentos
    .filter((l) => mesDe(l.data) === ym)
    .sort((a, b) => a.data.localeCompare(b.data));

  tbody.innerHTML = contas
    .map(
      (l) => `
      <tr class="${l.tipo === "despesa" && !l.pago ? "pendente" : ""}">
        <td>${l.data.split("-").reverse().join("/")}</td>
        <td>${escapeHtml(l.descricao)}</td>
        <td>${escapeHtml(l.categoria || "—")}</td>
        <td class="num ${l.tipo === "receita" ? "tipo-receita" : "tipo-despesa"}">${brl(l.valor)}</td>
        <td><span class="badge ${l.pago ? "pago" : "pendente"}">${l.pago ? "Pago" : "Pendente"}</span></td>
        <td class="actions">
          <button class="btn mini toggle" data-toggle="${l.id}">${l.pago ? "Reabrir" : "Pagar"}</button>
          <button class="btn mini link" data-edit="${l.id}">Editar</button>
          <button class="btn mini del" data-del="${l.id}">Excluir</button>
        </td>
      </tr>`
    )
    .join("");
  document.getElementById("emptyMes").hidden = contas.length > 0;

  renderCharts(ym);
}

function renderCharts(ym) {
  if (typeof Chart === "undefined") return;

  // despesas por categoria
  const cats = despesasPorCategoria(ym);
  const labels = Object.keys(cats);
  const valores = labels.map((k) => cats[k]);
  destruir("chartCategorias");
  charts.chartCategorias = new Chart(
    document.getElementById("chartCategorias"),
    {
      type: "doughnut",
      data: {
        labels: labels.length ? labels : ["Sem despesas"],
        datasets: [{
          data: valores.length ? valores : [1],
          backgroundColor: ["#2563eb", "#dc2626", "#d97706", "#16a34a", "#7c3aed", "#0891b2", "#db2777", "#65a30d"],
        }],
      },
      options: { plugins: { legend: { position: "bottom" } } },
    }
  );

  // histórico 6 meses
  const meses = mesesAte(ym, 6).map(doMes);
  destruir("chartHistorico");
  charts.chartHistorico = new Chart(
    document.getElementById("chartHistorico"),
    {
      type: "bar",
      data: {
        labels: mesesAte(ym, 6).map(nomeMes),
        datasets: [
          { label: "Receitas", data: meses.map((m) => m.receita), backgroundColor: "#16a34a" },
          { label: "Despesas", data: meses.map((m) => m.despesa), backgroundColor: "#dc2626" },
          { label: "Sobra", data: meses.map((m) => m.receita - m.despesa), backgroundColor: "#2563eb" },
        ],
      },
      options: {
        responsive: true,
        scales: { y: { beginAtZero: true } },
      },
    }
  );
}

function destruir(id) {
  if (charts[id]) { charts[id].destroy(); charts[id] = null; }
}

/* ---------- lançamentos ---------- */

function renderLancamentos() {
  const tipo = document.getElementById("filtroTipo").value;
  const status = document.getElementById("filtroStatus").value;
  const busca = document.getElementById("filtroBusca").value.trim().toLowerCase();

  const lista = lancamentos
    .filter((l) => (!tipo || l.tipo === tipo))
    .filter((l) => (!status || (status === "pago") === !!l.pago))
    .filter((l) =>
      !busca ||
      (l.descricao || "").toLowerCase().includes(busca) ||
      (l.categoria || "").toLowerCase().includes(busca)
    )
    .sort((a, b) => b.data.localeCompare(a.data));

  const tbody = document.querySelector("#tabelaLancamentos tbody");
  tbody.innerHTML = lista
    .map(
      (l) => `
      <tr class="${l.tipo === "despesa" && !l.pago ? "pendente" : ""}">
        <td>${l.data.split("-").reverse().join("/")}</td>
        <td><span class="tipo-${l.tipo}">${l.tipo === "receita" ? "Receita" : "Despesa"}</span></td>
        <td>${escapeHtml(l.descricao)}</td>
        <td>${escapeHtml(l.categoria || "—")}</td>
        <td class="num">${brl(l.valor)}</td>
        <td><span class="badge ${l.pago ? "pago" : "pendente"}">${l.pago ? "Pago" : "Pendente"}</span></td>
        <td class="actions">
          <button class="btn mini toggle" data-toggle="${l.id}">${l.pago ? "Reabrir" : "Pagar"}</button>
          <button class="btn mini link" data-edit="${l.id}">Editar</button>
          <button class="btn mini del" data-del="${l.id}">Excluir</button>
        </td>
      </tr>`
    )
    .join("");
  document.getElementById("emptyLancamentos").hidden = lista.length > 0;

  // datalist de categorias
  const cats = [...new Set(lancamentos.map((l) => l.categoria).filter(Boolean))];
  document.getElementById("categorias").innerHTML = cats
    .map((c) => `<option value="${escapeHtml(c)}"></option>`)
    .join("");
}

function limparForm() {
  editandoId = null;
  document.getElementById("formLancamento").reset();
  document.getElementById("fData").valueAsDate = new Date();
  document.getElementById("btnSalvar").textContent = "Adicionar lançamento";
  document.getElementById("btnCancelar").hidden = true;
}

function preencherForm(l) {
  editandoId = l.id;
  document.getElementById("fTipo").value = l.tipo;
  document.getElementById("fDescricao").value = l.descricao;
  document.getElementById("fValor").value = l.valor;
  document.getElementById("fData").value = l.data;
  document.getElementById("fCategoria").value = l.categoria || "";
  document.getElementById("fRepetir").value = "1";
  document.getElementById("fPago").checked = !!l.pago;
  document.getElementById("btnSalvar").textContent = "Salvar alterações";
  document.getElementById("btnCancelar").hidden = false;
  document.querySelector(".tab[data-tab='lancamentos']").click();
}

document.getElementById("formLancamento").addEventListener("submit", (e) => {
  e.preventDefault();
  const dados = {
    tipo: document.getElementById("fTipo").value,
    descricao: document.getElementById("fDescricao").value.trim(),
    valor: parseFloat(document.getElementById("fValor").value),
    data: document.getElementById("fData").value,
    categoria: document.getElementById("fCategoria").value.trim(),
    pago: document.getElementById("fPago").checked,
  };
  if (!dados.descricao || !dados.valor || !dados.data) return;

  if (editandoId) {
    const l = lancamentos.find((x) => x.id === editandoId);
    Object.assign(l, dados);
  } else {
    const repetir = Number(document.getElementById("fRepetir").value);
    const ymBase = mesDe(dados.data);
    const diaBase = Number(dados.data.slice(8));
    for (let i = 0; i < repetir; i++) {
      lancamentos.push({
        id: uid(),
        ...dados,
        data: `${addMeses(ymBase, i)}-${diaDoMes(addMeses(ymBase, i), diaBase)}`,
      });
    }
  }
  salvar();
  limparForm();
  renderTudo();
});

document.getElementById("btnCancelar").addEventListener("click", limparForm);

/* ações nas tabelas (delegação) */
document.querySelector("main").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-toggle], button[data-edit], button[data-del]");
  if (!btn) return;
  if (btn.dataset.toggle) {
    const l = lancamentos.find((x) => x.id === btn.dataset.toggle);
    if (l) { l.pago = !l.pago; salvar(); renderTudo(); }
  } else if (btn.dataset.edit) {
    const l = lancamentos.find((x) => x.id === btn.dataset.edit);
    if (l) preencherForm(l);
  } else if (btn.dataset.del) {
    const l = lancamentos.find((x) => x.id === btn.dataset.del);
    if (l && confirm(`Excluir "${l.descricao}" de ${l.data.split("-").reverse().join("/")}?`)) {
      lancamentos = lancamentos.filter((x) => x.id !== l.id);
      salvar();
      renderTudo();
    }
  }
});

/* filtros */
["filtroTipo", "filtroStatus", "filtroBusca"].forEach((id) =>
  document.getElementById(id).addEventListener("input", renderLancamentos)
);

/* ---------- relatórios ---------- */

function renderRelatorios() {
  const meses = [...new Set(lancamentos.map((l) => mesDe(l.data)))].sort().reverse();
  const tbody = document.querySelector("#tabelaRelatorio tbody");
  tbody.innerHTML = meses
    .map((ym) => {
      const r = doMes(ym);
      const sobra = r.receita - r.despesa;
      return `
      <tr>
        <td>${nomeMes(ym)}</td>
        <td class="num tipo-receita">${brl(r.receita)}</td>
        <td class="num tipo-despesa">${brl(r.despesa)}</td>
        <td class="num" style="color:${sobra >= 0 ? "var(--sobra)" : "var(--despesa)"}">${brl(sobra)}</td>
        <td class="num">${brl(r.pendenteValor)}</td>
        <td class="num">${r.pagoPct}%</td>
      </tr>`;
    })
    .join("");
  document.getElementById("emptyRelatorio").hidden = meses.length > 0;

  if (typeof Chart !== "undefined" && meses.length) {
    const ordenados = [...meses].reverse();
    destruir("chartSobra");
    charts.chartSobra = new Chart(document.getElementById("chartSobra"), {
      type: "line",
      data: {
        labels: ordenados.map(nomeMes),
        datasets: [{
          label: "Sobra (R$)",
          data: ordenados.map((ym) => {
            const r = doMes(ym);
            return r.receita - r.despesa;
          }),
          borderColor: "#2563eb",
          backgroundColor: "rgba(37,99,235,.15)",
          fill: true,
          tension: 0.3,
        }],
      },
      options: { scales: { y: { beginAtZero: false } } },
    });
  }
}

/* ---------- exportação / backup ---------- */

function baixar(nomeArquivo, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("btnExportCsv").addEventListener("click", () => {
  const linhas = [
    ["Data", "Tipo", "Descrição", "Categoria", "Valor", "Status"],
    ...lancamentos
      .slice()
      .sort((a, b) => a.data.localeCompare(b.data))
      .map((l) => [
        l.data, l.tipo, l.descricao, l.categoria || "", l.valor, l.pago ? "pago" : "pendente",
      ]),
  ];
  const csv = linhas
    .map((linha) =>
      linha.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")
    )
    .join("\u000d\u000a");
  baixar(`lancamentos-${mesAtual()}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
});

document.getElementById("btnExportJson").addEventListener("click", () => {
  baixar(`backup-financeiro-${mesAtual()}.json`, JSON.stringify({ lancamentos }, null, 2), "application/json");
});

document.getElementById("btnImportJson").addEventListener("click", () =>
  document.getElementById("fileImport").click()
);

document.getElementById("fileImport").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const dados = JSON.parse(reader.result);
      if (!Array.isArray(dados.lancamentos)) throw new Error("formato inválido");
      if (!confirm(`Importar ${dados.lancamentos.length} lançamento(s)? Os dados atuais serão substituídos.`)) return;
      lancamentos = dados.lancamentos;
      salvar();
      renderTudo();
    } catch (err) {
      alert("Arquivo inválido: " + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

document.getElementById("btnLimpar").addEventListener("click", () => {
  if (confirm("Apagar TODOS os lançamentos? Esta ação não pode ser desfeita.")) {
    lancamentos = [];
    salvar();
    renderTudo();
  }
});

/* ---------- tema / cor de fundo ---------- */

function aplicarTema(tema) {
  const validos = ["escuro", "claro", "azul", "verde", "roxo"];
  if (!validos.includes(tema)) tema = "escuro"; // padrão: escuro
  document.body.dataset.theme = tema;
  localStorage.setItem(THEME_KEY, tema);
  const sel = document.getElementById("themeSelect");
  if (sel) sel.value = tema;
  atualizarCoresChart();
}

function atualizarCoresChart() {
  if (typeof Chart === "undefined") return;
  const estilos = getComputedStyle(document.body);
  Chart.defaults.color = estilos.getPropertyValue("--muted").trim() || "#94a3b8";
  Chart.defaults.borderColor = estilos.getPropertyValue("--border").trim() || "#334155";
}

document.getElementById("themeSelect").addEventListener("change", (e) => {
  aplicarTema(e.target.value);
  renderTudo();
});

/* ---------- inicialização ---------- */

function renderTudo() {
  renderDashboard();
  renderLancamentos();
  renderRelatorios();
}

document.getElementById("monthFilter").value = mesAtual();
document.getElementById("monthFilter").addEventListener("input", renderDashboard);

carregar();
aplicarTema(localStorage.getItem(THEME_KEY));
limparForm();
renderTudo();
