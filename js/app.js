/* =============================================
   FinancePro – lógica principal
   ============================================= */

const STORAGE_KEY = "fgp_data_v2";
const THEME_KEY   = "fgp_theme";
const NOME_KEY    = "fgp_nome";

let lancamentos = [];
const charts = {};

/* ── persistência ─────────────────────────── */
function carregar() {
  try {
    const r = localStorage.getItem(STORAGE_KEY);
    lancamentos = r ? JSON.parse(r).lancamentos ?? [] : [];
  } catch { lancamentos = []; }
}
function salvar() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ lancamentos }));
}

/* ── utilidades ───────────────────────────── */
const uid  = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const brl  = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brlK = (v) => {
  v = Number(v || 0);
  if (Math.abs(v) >= 1000) return "R$ " + (v / 1000).toFixed(1).replace(".", ",") + " k";
  return brl(v);
};
const mesDe = (iso) => iso.slice(0, 7);
const mesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const nomeMes = (ym) => {
  const nomes = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
  const [a, m] = ym.split("-");
  return `${nomes[Number(m) - 1]}/${a.slice(2)}`;
};
const nomeMesLongo = (ym) => {
  const nomes = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho",
                 "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  const [a, m] = ym.split("-");
  return `${nomes[Number(m) - 1]} de ${a}`;
};
function addMeses(ym, n) {
  const [a, m] = ym.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function diaDoMes(ym, dia) {
  const [a, m] = ym.split("-").map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  return String(Math.min(dia, ultimo)).padStart(2, "0");
}
function mesesAte(ym, qtde) {
  const lista = [];
  for (let i = qtde - 1; i >= 0; i--) lista.push(addMeses(ym, -i));
  return lista;
}
function mesesDoAno(ym) {
  const ano = ym.slice(0, 4);
  const lista = [];
  for (let m = 1; m <= 12; m++) lista.push(`${ano}-${String(m).padStart(2, "0")}`);
  return lista;
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function dataFmt(iso) {
  return iso.split("-").reverse().join("/");
}
function hoje() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function ehVencida(l) {
  return l.tipo === "despesa" && !l.pago && l.data < hoje();
}

/* ── cálculos de mês ─────────────────────── */
function doMes(ym) {
  const list = lancamentos.filter(l => mesDe(l.data) === ym);
  const rec  = list.filter(l => l.tipo === "receita").reduce((s,l) => s + Number(l.valor), 0);
  const des  = list.filter(l => l.tipo === "despesa").reduce((s,l) => s + Number(l.valor), 0);
  const pend = list.filter(l => l.tipo === "despesa" && !l.pago);
  const venc = list.filter(ehVencida);
  const pagos = list.filter(l => l.tipo === "despesa" && l.pago).length;
  const total = list.filter(l => l.tipo === "despesa").length;
  return {
    receita: rec,
    despesa: des,
    saldo:   rec - des,
    pendenteValor: pend.reduce((s,l) => s + Number(l.valor), 0),
    pendenteQtd:   pend.length,
    vencidasValor: venc.reduce((s,l) => s + Number(l.valor), 0),
    vencidasQtd:   venc.length,
    pagoPct: total ? Math.round(pagos / total * 100) : 0,
  };
}

function deltaStr(atual, anterior) {
  if (!anterior) return '<span class="delta-neu">— vs mês anterior</span>';
  const pct = ((atual - anterior) / anterior * 100).toFixed(1).replace(".", ",");
  const cls = atual >= anterior ? "delta-up" : "delta-down";
  const sinal = atual >= anterior ? "↑" : "↓";
  return `<span class="${cls}">${sinal} ${pct}% vs mês anterior</span>`;
}

function despesasPorCat(ym) {
  const mapa = {};
  lancamentos
    .filter(l => l.tipo === "despesa" && mesDe(l.data) === ym)
    .forEach(l => { const c = l.categoria || "Outros"; mapa[c] = (mapa[c]||0)+Number(l.valor); });
  return mapa;
}

/* ── navegação ───────────────────────────── */
document.querySelectorAll(".nav-item[data-page]").forEach(btn => {
  btn.addEventListener("click", e => { e.preventDefault(); irPara(btn.dataset.page); });
});
document.querySelectorAll(".link-btn[data-page]").forEach(btn => {
  btn.addEventListener("click", e => { e.preventDefault(); irPara(btn.dataset.page); });
});

function irPara(page) {
  document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
  const navBtn = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (navBtn) navBtn.classList.add("active");
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  const pg = document.getElementById("page-" + page);
  if (pg) pg.classList.add("active");
}

/* ── seletor de mês ──────────────────────── */
const monthFilter = document.getElementById("monthFilter");
const monthLabel  = document.getElementById("monthLabel");
monthFilter.value = mesAtual();
monthLabel.textContent = nomeMesLongo(mesAtual());
monthFilter.addEventListener("input", () => {
  monthLabel.textContent = nomeMesLongo(monthFilter.value);
  renderDashboard();
});
function ymAtivo() { return monthFilter.value || mesAtual(); }

/* ── dashboard ───────────────────────────── */
function renderDashboard() {
  const ym  = ymAtivo();
  const ymP = addMeses(ym, -1);
  const r   = doMes(ym);
  const rP  = doMes(ymP);

  // cards
  document.getElementById("mcReceita").textContent = brl(r.receita);
  document.getElementById("mcDespesa").textContent = brl(r.despesa);
  document.getElementById("mcSaldo").textContent   = brl(r.saldo);
  document.getElementById("mcAPagar").textContent  = brl(r.pendenteValor);
  document.getElementById("mcVencidas").textContent = brl(r.vencidasValor);

  document.getElementById("mcReceitaDelta").innerHTML = deltaStr(r.receita, rP.receita);
  document.getElementById("mcDespesaDelta").innerHTML = deltaStr(r.despesa, rP.despesa);
  document.getElementById("mcSaldoDelta").innerHTML   = deltaStr(r.saldo, rP.saldo);
  document.getElementById("mcAPagarSub").textContent  = `${r.pendenteQtd} conta(s)`;
  document.getElementById("mcVencidasSub").textContent =
    r.vencidasQtd > 0 ? `${r.vencidasQtd} vencida(s)` : "Tudo em dia! 🎉";

  // sparklines
  const ult4 = mesesAte(ym, 4);
  drawSparkline("spkReceita",  ult4.map(m => doMes(m).receita),       "#22c55e");
  drawSparkline("spkDespesa",  ult4.map(m => doMes(m).despesa),       "#ef4444");
  drawSparkline("spkSaldo",    ult4.map(m => doMes(m).saldo),         "#3b82f6");
  drawSparkline("spkAPagar",   ult4.map(m => doMes(m).pendenteValor), "#f59e0b");
  drawSparkline("spkVencidas", ult4.map(m => doMes(m).vencidasValor), "#a855f7");

  renderChartLinha();
  renderDonut(ym);
  renderProximas(ym);
}

/* sparklines (canvas 2d manual) */
function drawSparkline(id, dados, cor) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!dados.length) return;
  const mn = Math.min(...dados), mx = Math.max(...dados);
  const range = mx - mn || 1;
  const pts = dados.map((v, i) => ({
    x: (i / (dados.length - 1 || 1)) * W,
    y: H - ((v - mn) / range) * (H * .8) - H * .1,
  }));
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  pts.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
  ctx.strokeStyle = cor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/* gráfico de linhas – período configurável */
let periodoMeses = 12;
document.querySelectorAll(".period").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".period").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    if (btn.dataset.ano) periodoMeses = "ano";
    else periodoMeses = Number(btn.dataset.meses);
    renderChartLinha();
  });
});

function renderChartLinha() {
  const ym = ymAtivo();
  const meses = periodoMeses === "ano" ? mesesDoAno(ym) : mesesAte(ym, periodoMeses);
  const labels = meses.map(m => nomeMes(m).replace("/", "/"));
  const rec  = meses.map(m => doMes(m).receita);
  const des  = meses.map(m => doMes(m).despesa);
  const sal  = meses.map(m => doMes(m).saldo);

  destruir("chartLinha");
  charts.chartLinha = new Chart(document.getElementById("chartLinha"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Receitas", data: rec, borderColor: "#22c55e", backgroundColor: "rgba(34,197,94,.08)", tension: .4, fill: true, pointRadius: 4, pointHoverRadius: 6 },
        { label: "Despesas", data: des, borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,.08)", tension: .4, fill: true, pointRadius: 4, pointHoverRadius: 6 },
        { label: "Saldo",    data: sal, borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,.08)", tension: .4, fill: true, pointRadius: 4, pointHoverRadius: 6 },
      ],
    },
    options: {
      responsive: true,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", labels: { color: getVar("--muted"), boxWidth: 12, usePointStyle: true } },
        tooltip: {
          callbacks: { label: ctx => ` ${ctx.dataset.label}: ${brl(ctx.raw)}` },
        },
      },
      scales: {
        x: { ticks: { color: getVar("--muted"), font: { size: 11 } }, grid: { color: getVar("--border") } },
        y: { ticks: { color: getVar("--muted"), font: { size: 11 }, callback: v => brlK(v) }, grid: { color: getVar("--border") } },
      },
    },
  });
}

/* donut */
const CAT_CORES = ["#f59e0b","#3b82f6","#a855f7","#22c55e","#8b949e","#ef4444","#06b6d4","#ec4899"];

function renderDonut(ym) {
  const mapa = despesasPorCat(ym);
  const cats = Object.entries(mapa).sort((a,b) => b[1]-a[1]);
  const total = cats.reduce((s,[,v]) => s+v, 0);

  document.getElementById("donutTotal").textContent = "R$ " + Math.round(total).toLocaleString("pt-BR");

  destruir("chartDonut");
  if (cats.length) {
    charts.chartDonut = new Chart(document.getElementById("chartDonut"), {
      type: "doughnut",
      data: {
        labels: cats.map(([k]) => k),
        datasets: [{ data: cats.map(([,v]) => v), backgroundColor: CAT_CORES, borderWidth: 2, borderColor: getVar("--panel") }],
      },
      options: {
        cutout: "72%",
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${brl(ctx.raw)}` } } },
      },
    });
  }

  const list = document.getElementById("catList");
  list.innerHTML = cats.slice(0, 6).map(([k, v], i) => `
    <li class="cat-item">
      <span class="cat-dot" style="background:${CAT_CORES[i % CAT_CORES.length]}"></span>
      <span class="cat-name">${esc(k)}</span>
      <span class="cat-pct">${total ? (v/total*100).toFixed(1).replace(".",",") : "0"}%</span>
    </li>`).join("");
}

/* próximas contas */
const BILL_ICONS = { "Alimentação":"🛒","Transporte":"🚗","Moradia":"🏠","Aluguel":"🏠","Energia":"⚡","Luz":"⚡","Internet":"📶","Água":"💧","Saúde":"🏥","Lazer":"🎮","Educação":"📚" };
function iconCat(cat, desc) {
  const chave = Object.keys(BILL_ICONS).find(k =>
    (cat||"").toLowerCase().includes(k.toLowerCase()) ||
    (desc||"").toLowerCase().includes(k.toLowerCase())
  );
  return chave ? BILL_ICONS[chave] : "📄";
}

function renderProximas(ym) {
  const ymNext = addMeses(ym, 1);
  const hj = hoje();
  // pega pendentes do mês ativo + mês seguinte, ordena por data
  const bills = lancamentos
    .filter(l => l.tipo === "despesa" && !l.pago &&
                 (mesDe(l.data) === ym || mesDe(l.data) === ymNext))
    .sort((a,b) => a.data.localeCompare(b.data))
    .slice(0, 5);

  const ul = document.getElementById("nextBills");
  const em = document.getElementById("nextBillsEmpty");
  em.hidden = bills.length > 0;
  ul.innerHTML = bills.map(l => {
    const venc = l.data < hj;
    const cls  = venc ? "overdue" : (l.data <= addDias(hj, 7) ? "soon" : "ok");
    const bg   = venc ? "rgba(239,68,68,.18)"  : "rgba(59,130,246,.15)";
    return `
    <li class="bill-item">
      <div class="bill-icon" style="background:${bg}">${iconCat(l.categoria, l.descricao)}</div>
      <div class="bill-info">
        <div class="bill-desc">${esc(l.descricao)}</div>
        <div class="bill-due">Vencimento: ${dataFmt(l.data)}</div>
      </div>
      <span class="bill-val ${cls}">${brl(l.valor)}</span>
      <span class="badge ${venc ? "vencida" : "pendente"}">${venc ? "Vencida" : "Pendente"}</span>
    </li>`;
  }).join("");
}

function addDias(iso, n) {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ── páginas de lista ────────────────────── */
function renderReceitas() {
  const busca = (document.getElementById("filtroReceitaBusca")?.value || "").toLowerCase();
  const lista = lancamentos
    .filter(l => l.tipo === "receita")
    .filter(l => !busca || (l.descricao||"").toLowerCase().includes(busca) || (l.categoria||"").toLowerCase().includes(busca))
    .sort((a,b) => b.data.localeCompare(a.data));

  const tbody = document.querySelector("#tabelaReceitas tbody");
  tbody.innerHTML = lista.map(l => `
    <tr>
      <td>${dataFmt(l.data)}</td>
      <td>${esc(l.descricao)}</td>
      <td>${esc(l.categoria||"—")}</td>
      <td class="num tipo-receita">${brl(l.valor)}</td>
      <td><span class="badge pago">Recebido</span></td>
      <td><div class="row-actions">
        <button class="btn-mini editar" data-edit="${l.id}">Editar</button>
        <button class="btn-mini del"    data-del="${l.id}">Excluir</button>
      </div></td>
    </tr>`).join("");
  document.getElementById("emptyReceitas").hidden = lista.length > 0;
}

function renderDespesas() {
  const busca  = (document.getElementById("filtroDespesaBusca")?.value || "").toLowerCase();
  const status = document.getElementById("filtroDespesaStatus")?.value || "";
  const lista = lancamentos
    .filter(l => l.tipo === "despesa")
    .filter(l => !status || (status === "pago") === !!l.pago)
    .filter(l => !busca || (l.descricao||"").toLowerCase().includes(busca) || (l.categoria||"").toLowerCase().includes(busca))
    .sort((a,b) => b.data.localeCompare(a.data));

  const tbody = document.querySelector("#tabelaDespesas tbody");
  tbody.innerHTML = lista.map(l => {
    const venc = ehVencida(l);
    return `
    <tr>
      <td>${dataFmt(l.data)}</td>
      <td>${esc(l.descricao)}</td>
      <td>${esc(l.categoria||"—")}</td>
      <td class="num tipo-despesa">${brl(l.valor)}</td>
      <td><span class="badge ${venc?"vencida":l.pago?"pago":"pendente"}">${venc?"Vencida":l.pago?"Pago":"Pendente"}</span></td>
      <td><div class="row-actions">
        <button class="btn-mini ${l.pago?"reabrir":"pagar"}" data-toggle="${l.id}">${l.pago?"Reabrir":"Pagar"}</button>
        <button class="btn-mini editar" data-edit="${l.id}">Editar</button>
        <button class="btn-mini del"    data-del="${l.id}">Excluir</button>
      </div></td>
    </tr>`;
  }).join("");
  document.getElementById("emptyDespesas").hidden = lista.length > 0;
}

function renderContas() {
  const hj = hoje();
  const lista = lancamentos
    .filter(l => l.tipo === "despesa" && !l.pago)
    .sort((a,b) => a.data.localeCompare(b.data));

  const tbody = document.querySelector("#tabelaContas tbody");
  tbody.innerHTML = lista.map(l => {
    const venc = l.data < hj;
    return `
    <tr>
      <td>${dataFmt(l.data)}</td>
      <td>${esc(l.descricao)}</td>
      <td>${esc(l.categoria||"—")}</td>
      <td class="num tipo-despesa">${brl(l.valor)}</td>
      <td><span class="badge ${venc?"vencida":"pendente"}">${venc?"Vencida":"Pendente"}</span></td>
      <td><div class="row-actions">
        <button class="btn-mini pagar"  data-toggle="${l.id}">Pagar</button>
        <button class="btn-mini editar" data-edit="${l.id}">Editar</button>
        <button class="btn-mini del"    data-del="${l.id}">Excluir</button>
      </div></td>
    </tr>`;
  }).join("");
  document.getElementById("emptyContas").hidden = lista.length > 0;
}

function renderRelatorios() {
  const meses = [...new Set(lancamentos.map(l => mesDe(l.data)))].sort().reverse();
  const tbody = document.querySelector("#tabelaRelatorio tbody");
  tbody.innerHTML = meses.map(ym => {
    const r = doMes(ym);
    const s = r.saldo;
    return `<tr>
      <td>${nomeMesLongo(ym)}</td>
      <td class="num tipo-receita">${brl(r.receita)}</td>
      <td class="num tipo-despesa">${brl(r.despesa)}</td>
      <td class="num" style="color:${s>=0?"var(--blue)":"var(--red)"}">${brl(s)}</td>
      <td class="num">${brl(r.pendenteValor)}</td>
      <td class="num">${r.pagoPct}%</td>
    </tr>`;
  }).join("");
  document.getElementById("emptyRelatorio").hidden = meses.length > 0;

  if (meses.length && typeof Chart !== "undefined") {
    const ord = [...meses].reverse();
    destruir("chartSobra");
    charts.chartSobra = new Chart(document.getElementById("chartSobra"), {
      type: "line",
      data: {
        labels: ord.map(nomeMes),
        datasets: [{ label: "Saldo (R$)", data: ord.map(ym => doMes(ym).saldo), borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,.12)", fill: true, tension: .3 }],
      },
      options: {
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: getVar("--muted") }, grid: { color: getVar("--border") } },
          y: { ticks: { color: getVar("--muted"), callback: v => brlK(v) }, grid: { color: getVar("--border") } },
        },
      },
    });
  }
}

/* datalist de categorias */
function atualizarCategorias() {
  const cats = [...new Set(lancamentos.map(l => l.categoria).filter(Boolean))];
  document.getElementById("categorias").innerHTML =
    cats.map(c => `<option value="${esc(c)}"></option>`).join("");
}

/* ── filtros ─────────────────────────────── */
document.getElementById("filtroReceitaBusca").addEventListener("input", renderReceitas);
document.getElementById("filtroDespesaBusca").addEventListener("input", renderDespesas);
document.getElementById("filtroDespesaStatus").addEventListener("input", renderDespesas);

/* ── delegação de ações nas tabelas ──────── */
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-toggle],[data-edit],[data-del]");
  if (!btn) return;
  if (btn.dataset.toggle) {
    const l = lancamentos.find(x => x.id === btn.dataset.toggle);
    if (l) { l.pago = !l.pago; salvar(); renderTudo(); }
  } else if (btn.dataset.edit) {
    const l = lancamentos.find(x => x.id === btn.dataset.edit);
    if (l) abrirModal(l.tipo, l);
  } else if (btn.dataset.del) {
    const l = lancamentos.find(x => x.id === btn.dataset.del);
    if (l && confirm(`Excluir "${l.descricao}" (${dataFmt(l.data)})?`)) {
      lancamentos = lancamentos.filter(x => x.id !== l.id);
      salvar(); renderTudo();
    }
  }
});

/* ── modal ───────────────────────────────── */
const overlay    = document.getElementById("modalOverlay");
const formLanc   = document.getElementById("formLancamento");
const modalTit   = document.getElementById("modalTitulo");
const btnSave    = document.getElementById("btnModalSave");

function abrirModal(tipo, lanc = null) {
  document.getElementById("fId").value        = lanc?.id ?? "";
  document.getElementById("fTipo").value      = tipo;
  document.getElementById("fDescricao").value = lanc?.descricao ?? "";
  document.getElementById("fValor").value     = lanc?.valor ?? "";
  document.getElementById("fData").value      = lanc?.data ?? ymAtivo() + "-01";
  document.getElementById("fCategoria").value = lanc?.categoria ?? "";
  document.getElementById("fRepetir").value   = "1";
  document.getElementById("fPago").checked    = !!lanc?.pago;
  document.getElementById("fPagoLabel").textContent =
    tipo === "receita" ? "Já recebido" : "Já está pago";

  modalTit.textContent = lanc
    ? `Editar ${tipo === "receita" ? "receita" : "despesa"}`
    : `Nova ${tipo === "receita" ? "receita" : "despesa"}`;
  btnSave.className = `btn-action ${tipo === "receita" ? "receita" : "despesa"}`;
  btnSave.textContent = lanc ? "Salvar" : "Adicionar";

  atualizarCategorias();
  overlay.hidden = false;
}

function fecharModal() { overlay.hidden = true; formLanc.reset(); }

document.getElementById("modalClose").addEventListener("click", fecharModal);
document.getElementById("btnModalCancel").addEventListener("click", fecharModal);
overlay.addEventListener("click", e => { if (e.target === overlay) fecharModal(); });

document.getElementById("btnNovaReceita").addEventListener("click", () => abrirModal("receita"));
document.getElementById("btnNovaDespesa").addEventListener("click", () => abrirModal("despesa"));
document.getElementById("btnNovaReceitaPage").addEventListener("click", () => abrirModal("receita"));
document.getElementById("btnNovaDespesaPage").addEventListener("click", () => abrirModal("despesa"));

formLanc.addEventListener("submit", e => {
  e.preventDefault();
  const id    = document.getElementById("fId").value;
  const tipo  = document.getElementById("fTipo").value;
  const dados = {
    tipo,
    descricao: document.getElementById("fDescricao").value.trim(),
    valor:     parseFloat(document.getElementById("fValor").value),
    data:      document.getElementById("fData").value,
    categoria: document.getElementById("fCategoria").value.trim(),
    pago:      document.getElementById("fPago").checked,
  };
  if (!dados.descricao || !dados.valor || !dados.data) return;

  if (id) {
    const l = lancamentos.find(x => x.id === id);
    if (l) Object.assign(l, dados);
  } else {
    const repetir = Number(document.getElementById("fRepetir").value);
    const ymBase  = mesDe(dados.data);
    const diaBase = Number(dados.data.slice(8));
    for (let i = 0; i < repetir; i++) {
      lancamentos.push({
        id: uid(), ...dados,
        data: `${addMeses(ymBase, i)}-${diaDoMes(addMeses(ymBase, i), diaBase)}`,
      });
    }
  }
  salvar();
  fecharModal();
  renderTudo();
});

/* ── tema ────────────────────────────────── */
function getVar(v) {
  return getComputedStyle(document.body).getPropertyValue(v).trim();
}

function aplicarTema(tema) {
  const validos = ["escuro","claro","azul","verde","roxo"];
  if (!validos.includes(tema)) tema = "escuro";
  document.body.dataset.theme = tema;
  localStorage.setItem(THEME_KEY, tema);
  document.querySelectorAll(".swatch").forEach(s =>
    s.classList.toggle("active", s.dataset.theme === tema));
  // atualiza defaults do Chart
  if (typeof Chart !== "undefined") {
    Chart.defaults.color       = getVar("--muted");
    Chart.defaults.borderColor = getVar("--border");
  }
  renderTudo();
}

document.querySelectorAll(".swatch").forEach(s =>
  s.addEventListener("click", () => aplicarTema(s.dataset.theme)));

/* ── perfil ──────────────────────────────── */
function atualizarNome(nome) {
  nome = nome?.trim() || "Usuário";
  localStorage.setItem(NOME_KEY, nome);
  document.getElementById("headerNome").textContent = nome;
  document.getElementById("sidebarNome").textContent = nome;
  document.getElementById("sidebarAvatar").textContent =
    nome.split(" ").slice(0,2).map(p => p[0]).join("").toUpperCase().slice(0,2);
  const inp = document.getElementById("cfgNome");
  if (inp) inp.value = nome;
}

document.getElementById("btnSalvarPerfil").addEventListener("click", () => {
  atualizarNome(document.getElementById("cfgNome").value);
});
document.getElementById("btnEditProfile").addEventListener("click", () => {
  irPara("backup");
  setTimeout(() => document.getElementById("cfgNome")?.focus(), 100);
});

/* ── backup ──────────────────────────────── */
function baixar(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("btnExportJson").addEventListener("click", () =>
  baixar(`backup-financeiro-${mesAtual()}.json`,
         JSON.stringify({ lancamentos }, null, 2), "application/json"));

document.getElementById("btnImportJson").addEventListener("click", () =>
  document.getElementById("fileImport").click());

document.getElementById("fileImport").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const dados = JSON.parse(reader.result);
      if (!Array.isArray(dados.lancamentos)) throw new Error("formato inválido");
      if (!confirm(`Importar ${dados.lancamentos.length} lançamento(s)? Os dados atuais serão substituídos.`)) return;
      lancamentos = dados.lancamentos;
      salvar(); renderTudo();
    } catch (err) { alert("Arquivo inválido: " + err.message); }
  };
  reader.readAsText(file);
  e.target.value = "";
});

document.getElementById("btnExportCsv").addEventListener("click", () => {
  const linhas = [
    ["Data","Tipo","Descrição","Categoria","Valor","Status"],
    ...lancamentos.slice().sort((a,b) => a.data.localeCompare(b.data)).map(l =>
      [l.data, l.tipo, l.descricao, l.categoria||"", l.valor, l.pago?"pago":"pendente"]),
  ];
  const csv = linhas.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(";")).join("\r\n");
  baixar(`lancamentos-${mesAtual()}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
});

document.getElementById("btnApagarTudo").addEventListener("click", () => {
  if (confirm("Apagar TODOS os dados? Isso não pode ser desfeito.")) {
    lancamentos = []; salvar(); renderTudo();
  }
});

/* ── destruição de charts ────────────────── */
function destruir(id) {
  if (charts[id]) { charts[id].destroy(); charts[id] = null; }
}

/* ── render geral ────────────────────────── */
function renderTudo() {
  renderDashboard();
  renderReceitas();
  renderDespesas();
  renderContas();
  renderRelatorios();
}

/* ── boot ────────────────────────────────── */
carregar();
atualizarNome(localStorage.getItem(NOME_KEY));
aplicarTema(localStorage.getItem(THEME_KEY) || "escuro");
monthFilter.value = mesAtual();
monthLabel.textContent = nomeMesLongo(mesAtual());
