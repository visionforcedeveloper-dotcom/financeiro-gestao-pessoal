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
  if (Math.abs(v) >= 1000) return "R$ " + (v / 1000).toFixed(1).replace(".", ",") + "k";
  return brl(v);
};
const mesDe = (iso) => iso.slice(0, 7);
const mesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const NOMES_MES       = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const NOMES_MES_CURTO = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const nomeMes = (ym) => {
  const [a, m] = ym.split("-");
  return `${NOMES_MES_CURTO[Number(m)-1]}/${a.slice(2)}`;
};
const nomeMesLongo = (ym) => {
  const [a, m] = ym.split("-");
  return `${NOMES_MES[Number(m)-1]} de ${a}`;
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
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function dataFmt(iso) { return iso ? iso.split("-").reverse().join("/") : "—"; }
function hoje() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function addDias(iso, n) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function ehVencida(l) {
  if (l.tipo !== "despesa" || l.pago) return false;
  const venc = l.dataVencimento || l.data;
  return venc && venc < hoje();
}
function getVar(v) {
  return getComputedStyle(document.body).getPropertyValue(v).trim();
}

/* ── recorrentes: gerar parcelas virtuais ─── */
/*
  Um lançamento recorrente tem:
    recorrente: true
    data:       "YYYY-MM-DD"  (início)
    dataFim:    "YYYY-MM"     (fim, opcional)
    diaVenc:    número 1-31   (dia de vencimento, opcional)
  
  Ele não gera múltiplos registros no array — gera parcelas virtuais
  na hora de calcular/exibir, até 36 meses a partir de hoje.
*/
const HORIZONTE_MESES = 36; // quanto gerar para frente

function parcelasDeRecorrente(l) {
  if (!l.recorrente) return [l];
  const inicio = mesDe(l.data);
  const fim    = l.dataFim || addMeses(mesAtual(), HORIZONTE_MESES);
  const dia    = l.diaVenc ? String(l.diaVenc).padStart(2, "0") : l.data.slice(8);
  const parcelas = [];
  let ym = inicio;
  while (ym <= fim) {
    const dataP = `${ym}-${diaDoMes(ym, Number(dia))}`;
    // verifica se existe pagamento manual para esta parcela
    const pago = !!(l.pagamentos && l.pagamentos[ym]);
    parcelas.push({ ...l, _virtual: true, _ym: ym, data: dataP, pago });
    ym = addMeses(ym, 1);
  }
  return parcelas;
}

function todosLancamentos() {
  // expande recorrentes em parcelas virtuais; normais passam direto
  return lancamentos.flatMap(parcelasDeRecorrente);
}

/* ── cálculos de mês ─────────────────────── */
function doMes(ym) {
  const list = todosLancamentos().filter(l => mesDe(l.data) === ym);
  const rec  = list.filter(l => l.tipo === "receita").reduce((s,l) => s + Number(l.valor), 0);
  const des  = list.filter(l => l.tipo === "despesa").reduce((s,l) => s + Number(l.valor), 0);
  const pend = list.filter(l => l.tipo === "despesa" && !l.pago);
  const hj   = hoje();
  const venc = pend.filter(l => (l.dataVencimento || l.data) < hj);
  const pagosDes = list.filter(l => l.tipo === "despesa" && l.pago).length;
  const totalDes = list.filter(l => l.tipo === "despesa").length;
  return {
    receita:       rec,
    despesa:       des,
    saldo:         rec - des,
    pendenteValor: pend.reduce((s,l) => s + Number(l.valor), 0),
    pendenteQtd:   pend.length,
    vencidasValor: venc.reduce((s,l) => s + Number(l.valor), 0),
    vencidasQtd:   venc.length,
    pagoPct:       totalDes ? Math.round(pagosDes / totalDes * 100) : 0,
  };
}

function deltaStr(atual, anterior) {
  if (!anterior) return '<span class="delta-neu">— vs mês anterior</span>';
  const pct   = ((atual - anterior) / anterior * 100).toFixed(1).replace(".", ",");
  const cls   = atual >= anterior ? "delta-up"  : "delta-down";
  const sinal = atual >= anterior ? "↑" : "↓";
  return `<span class="${cls}">${sinal} ${pct}% vs mês anterior</span>`;
}

function despesasPorCat(ym) {
  const mapa = {};
  todosLancamentos()
    .filter(l => l.tipo === "despesa" && mesDe(l.data) === ym)
    .forEach(l => { const c = l.categoria || "Outros"; mapa[c] = (mapa[c] || 0) + Number(l.valor); });
  return mapa;
}

/* ── navegação ───────────────────────────── */
document.querySelectorAll(".nav-item[data-page]").forEach(btn =>
  btn.addEventListener("click", e => { e.preventDefault(); irPara(btn.dataset.page); })
);
document.querySelectorAll(".link-btn[data-page]").forEach(btn =>
  btn.addEventListener("click", e => { e.preventDefault(); irPara(btn.dataset.page); })
);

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
function ymAtivo() { return monthFilter.value || mesAtual(); }
monthFilter.addEventListener("input", () => {
  monthLabel.textContent = nomeMesLongo(monthFilter.value);
  renderDashboard();
});

/* ── dashboard ───────────────────────────── */
function renderDashboard() {
  const ym  = ymAtivo();
  const ymP = addMeses(ym, -1);
  const r   = doMes(ym);
  const rP  = doMes(ymP);

  document.getElementById("mcReceita").textContent  = brl(r.receita);
  document.getElementById("mcDespesa").textContent  = brl(r.despesa);
  document.getElementById("mcSaldo").textContent    = brl(r.saldo);
  document.getElementById("mcAPagar").textContent   = brl(r.pendenteValor);
  document.getElementById("mcVencidas").textContent = brl(r.vencidasValor);

  document.getElementById("mcReceitaDelta").innerHTML  = deltaStr(r.receita,       rP.receita);
  document.getElementById("mcDespesaDelta").innerHTML  = deltaStr(r.despesa,       rP.despesa);
  document.getElementById("mcSaldoDelta").innerHTML    = deltaStr(r.saldo,         rP.saldo);
  document.getElementById("mcAPagarSub").textContent   = `${r.pendenteQtd} conta(s)`;
  document.getElementById("mcVencidasSub").textContent =
    r.vencidasQtd > 0 ? `${r.vencidasQtd} vencida(s)` : "Tudo em dia!";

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

/* sparklines */
function drawSparkline(id, dados, cor) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (dados.length < 2) return;
  const mn = Math.min(...dados), mx = Math.max(...dados);
  const range = mx - mn || 1;
  const pts = dados.map((v, i) => ({
    x: (i / (dados.length - 1)) * W,
    y: H - ((v - mn) / range) * (H * .8) - H * .1,
  }));
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  pts.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
  ctx.strokeStyle = cor;
  ctx.lineWidth   = 1.5;
  ctx.lineJoin    = "round";
  ctx.stroke();
}

/* gráfico de linhas – período configurável */
let periodoMeses = 0; // 0 = mês atual
document.querySelectorAll(".period").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".period").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    periodoMeses = Number(btn.dataset.meses);
    renderChartLinha();
  });
});

function renderChartLinha() {
  const ym    = ymAtivo();
  // periodoMeses=0 → só o mês ativo; >0 → últimos N meses até ym
  const meses = periodoMeses === 0 ? [ym] : mesesAte(ym, periodoMeses);
  const labels = meses.map(nomeMes);
  const rec = meses.map(m => doMes(m).receita);
  const des = meses.map(m => doMes(m).despesa);
  const sal = meses.map(m => doMes(m).saldo);

  destruir("chartLinha");
  charts.chartLinha = new Chart(document.getElementById("chartLinha"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Receitas", data: rec, borderColor: "#22c55e", backgroundColor: "rgba(34,197,94,.08)",  tension: .4, fill: true, pointRadius: meses.length > 24 ? 2 : 4, pointHoverRadius: 6 },
        { label: "Despesas", data: des, borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,.08)",  tension: .4, fill: true, pointRadius: meses.length > 24 ? 2 : 4, pointHoverRadius: 6 },
        { label: "Saldo",    data: sal, borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,.08)", tension: .4, fill: true, pointRadius: meses.length > 24 ? 2 : 4, pointHoverRadius: 6 },
      ],
    },
    options: {
      responsive: true,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", labels: { color: getVar("--muted"), boxWidth: 10, usePointStyle: true, pointStyle: "circle" } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${brl(ctx.raw)}` } },
      },
      scales: {
        x: { ticks: { color: getVar("--muted"), font: { size: 11 }, maxTicksLimit: 18 }, grid: { color: getVar("--border") } },
        y: { ticks: { color: getVar("--muted"), font: { size: 11 }, callback: v => brlK(v) }, grid: { color: getVar("--border") } },
      },
    },
  });
}

/* donut */
const CAT_CORES = ["#f59e0b","#3b82f6","#a855f7","#22c55e","#8b949e","#ef4444","#06b6d4","#ec4899"];

function renderDonut(ym) {
  const mapa  = despesasPorCat(ym);
  const cats  = Object.entries(mapa).sort((a, b) => b[1] - a[1]);
  const total = cats.reduce((s, [, v]) => s + v, 0);

  document.getElementById("donutTotal").textContent = "R$ " + Math.round(total).toLocaleString("pt-BR");

  destruir("chartDonut");
  if (cats.length) {
    charts.chartDonut = new Chart(document.getElementById("chartDonut"), {
      type: "doughnut",
      data: {
        labels: cats.map(([k]) => k),
        datasets: [{ data: cats.map(([, v]) => v), backgroundColor: CAT_CORES, borderWidth: 2, borderColor: getVar("--panel") }],
      },
      options: {
        cutout: "72%",
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${brl(ctx.raw)}` } },
        },
      },
    });
  }

  document.getElementById("catList").innerHTML = cats.slice(0, 6).map(([k, v], i) => `
    <li class="cat-item">
      <span class="cat-dot" style="background:${CAT_CORES[i % CAT_CORES.length]}"></span>
      <span class="cat-name">${esc(k)}</span>
      <span class="cat-pct">${total ? (v / total * 100).toFixed(1).replace(".", ",") : "0"}%</span>
    </li>`).join("");
}

/* próximas contas – ícones SVG por categoria */
const BILL_ICON_MAP = {
  casa:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  aluguel:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  energia:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  luz:         `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  internet:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`,
  agua:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`,
  transporte:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  saude:       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  alimentacao: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>`,
  lazer:       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>`,
  educacao:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
};
const BILL_ICON_DEFAULT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="9" y1="7" x2="15" y2="7"/><line x1="9" y1="11" x2="15" y2="11"/><line x1="9" y1="15" x2="13" y2="15"/></svg>`;

function iconCat(cat, desc) {
  const texto = ((cat || "") + " " + (desc || "")).toLowerCase();
  const chave = Object.keys(BILL_ICON_MAP).find(k => texto.includes(k));
  return chave ? BILL_ICON_MAP[chave] : BILL_ICON_DEFAULT;
}

function renderProximas(ym) {
  const hj     = hoje();
  const ymNext = addMeses(ym, 1);
  const bills  = todosLancamentos()
    .filter(l => l.tipo === "despesa" && !l.pago &&
                 (mesDe(l.data) === ym || mesDe(l.data) === ymNext))
    .sort((a, b) => a.data.localeCompare(b.data))
    .slice(0, 5);

  const ul = document.getElementById("nextBills");
  document.getElementById("nextBillsEmpty").hidden = bills.length > 0;

  ul.innerHTML = bills.map(l => {
    const dataRef = l.dataVencimento || l.data;
    const venc = dataRef < hj;
    const soon = !venc && dataRef <= addDias(hj, 7);
    const cls  = venc ? "overdue" : soon ? "soon" : "ok";
    const bg   = venc ? "rgba(239,68,68,.18)" : soon ? "rgba(245,158,11,.18)" : "rgba(59,130,246,.15)";
    const cor  = venc ? "var(--red)" : soon ? "var(--amber)" : "var(--blue)";
    const recTag = l.recorrente
      ? `<span class="badge-recorrente" title="Recorrente">↻</span>` : "";
    return `
    <li class="bill-item">
      <div class="bill-icon" style="background:${bg};color:${cor}">${iconCat(l.categoria, l.descricao)}</div>
      <div class="bill-info">
        <div class="bill-desc">${esc(l.descricao)}${recTag}</div>
        <div class="bill-due">Vencimento: ${dataFmt(l.data)}</div>
      </div>
      <span class="bill-val ${cls}">${brl(l.valor)}</span>
      <span class="badge ${venc ? "vencida" : "pendente"}">${venc ? "Vencida" : "Pendente"}</span>
    </li>`;
  }).join("");
}

/* ── receitas ────────────────────────────── */
function renderReceitas() {
  const busca = (document.getElementById("filtroReceitaBusca")?.value || "").toLowerCase();
  const lista = todosLancamentos()
    .filter(l => l.tipo === "receita")
    .filter(l => !busca ||
      (l.descricao||"").toLowerCase().includes(busca) ||
      (l.categoria||"").toLowerCase().includes(busca))
    .sort((a, b) => b.data.localeCompare(a.data));

  document.querySelector("#tabelaReceitas tbody").innerHTML = lista.map(l => `
    <tr>
      <td>${dataFmt(l.data)}</td>
      <td>${esc(l.descricao)}</td>
      <td>${esc(l.categoria || "—")}</td>
      <td class="num tipo-receita">${brl(l.valor)}</td>
      <td><span class="badge recebido">Recebido</span></td>
      <td class="col-actions"><div class="row-actions">
        <button class="btn-mini editar" data-edit="${l.id}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          Editar
        </button>
        <button class="btn-mini del" data-del="${l.id}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          Excluir
        </button>
      </div></td>
    </tr>`).join("");
  document.getElementById("emptyReceitas").hidden = lista.length > 0;
}

/* ── despesas ────────────────────────────── */
function popularFiltroMes() {
  const sel    = document.getElementById("filtroDespesaMes");
  const atual  = sel.value;
  // meses únicos de todos os lançamentos (incluindo virtuais)
  const meses  = [...new Set(
    todosLancamentos().filter(l => l.tipo === "despesa").map(l => mesDe(l.data))
  )].sort().reverse();
  sel.innerHTML = `<option value="">Todos os meses</option>` +
    meses.map(ym => `<option value="${ym}">${nomeMesLongo(ym)}</option>`).join("");
  if (atual && meses.includes(atual)) sel.value = atual;
}

function renderDespesas() {
  const busca  = (document.getElementById("filtroDespesaBusca")?.value  || "").toLowerCase();
  const status = document.getElementById("filtroDespesaStatus")?.value  || "";
  const mesFil = document.getElementById("filtroDespesaMes")?.value     || "";
  const hj     = hoje();

  const lista = todosLancamentos()
    .filter(l => l.tipo === "despesa")
    .filter(l => !mesFil || mesDe(l.data) === mesFil)
    .filter(l => {
      if (!status) return true;
      const venc = ehVencida(l);
      if (status === "vencida")  return venc;
      if (status === "pago")     return !!l.pago;
      if (status === "pendente") return !l.pago && !venc;
      return true;
    })
    .filter(l => !busca ||
      (l.descricao||"").toLowerCase().includes(busca) ||
      (l.categoria||"").toLowerCase().includes(busca))
    .sort((a, b) => a.data.localeCompare(b.data));

  // resumo
  const totDes  = lista.reduce((s, l) => s + Number(l.valor), 0);
  const totPago = lista.filter(l => l.pago).reduce((s, l)   => s + Number(l.valor), 0);
  const totPend = lista.filter(l => !l.pago).reduce((s, l)  => s + Number(l.valor), 0);
  const totVenc = lista.filter(ehVencida).reduce((s, l)      => s + Number(l.valor), 0);

  document.getElementById("despesasSummary").innerHTML = `
    <div class="dsm-card"><span class="dsm-label">Total</span><span class="dsm-value tipo-despesa">${brl(totDes)}</span></div>
    <div class="dsm-card"><span class="dsm-label">Pago</span><span class="dsm-value" style="color:var(--green)">${brl(totPago)}</span></div>
    <div class="dsm-card"><span class="dsm-label">Pendente</span><span class="dsm-value" style="color:var(--amber)">${brl(totPend)}</span></div>
    <div class="dsm-card"><span class="dsm-label">Vencidas</span><span class="dsm-value" style="color:var(--red)">${brl(totVenc)}</span></div>`;

  const SVG_CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
  const SVG_EDIT  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
  const SVG_DEL   = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`;

  document.querySelector("#tabelaDespesas tbody").innerHTML = lista.map(l => {
    const venc     = ehVencida(l);
    const badgeCls = venc ? "vencida"  : l.pago ? "pago"  : "pendente";
    const badgeTxt = venc ? "Vencida"  : l.pago ? "Pago"  : "Pendente";
    const recTag   = l.recorrente ? ` <span class="badge-recorrente" title="Recorrente">↻</span>` : "";
    // para virtuais, o data-toggle carrega "id::ym" para saber qual mês pagar
    const toggleId = l._virtual ? `${l.id}::${l._ym}` : l.id;
    // virtuais não podem ser editados/excluídos individualmente — edita o registro mãe
    return `
    <tr>
      <td>${dataFmt(l.data)}</td>
      <td>${esc(l.descricao)}${recTag}</td>
      <td>${esc(l.categoria || "—")}</td>
      <td class="num tipo-despesa">${brl(l.valor)}</td>
      <td><span class="badge ${badgeCls}">${badgeTxt}</span></td>
      <td class="col-actions"><div class="row-actions">
        <button class="btn-mini ${l.pago ? "reabrir" : "pagar"}" data-toggle="${toggleId}">
          ${SVG_CHECK} ${l.pago ? "Reabrir" : "Pagar"}
        </button>
        <button class="btn-mini editar" data-edit="${l.id}">
          ${SVG_EDIT} Editar
        </button>
        <button class="btn-mini del" data-del="${l.id}" ${l._virtual ? `data-vdel="${l._ym}"` : ""}>
          ${SVG_DEL} Excluir
        </button>
      </div></td>
    </tr>`;
  }).join("");
  document.getElementById("emptyDespesas").hidden = lista.length > 0;
}

/* ── filtros ─────────────────────────────── */
document.getElementById("filtroReceitaBusca").addEventListener("input", renderReceitas);
document.getElementById("filtroDespesaBusca").addEventListener("input", renderDespesas);
document.getElementById("filtroDespesaStatus").addEventListener("change", renderDespesas);
document.getElementById("filtroDespesaMes").addEventListener("change", renderDespesas);

/* ── delegação de ações ──────────────────── */
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-toggle],[data-edit],[data-del]");
  if (!btn) return;

  if (btn.dataset.toggle) {
    // pode ser "id" ou "id::ym" (recorrente)
    const [id, ym] = btn.dataset.toggle.split("::");
    const l = lancamentos.find(x => x.id === id);
    if (!l) return;
    if (l.recorrente && ym) {
      // alterna pagamento da parcela do mês ym
      if (!l.pagamentos) l.pagamentos = {};
      l.pagamentos[ym] = !l.pagamentos[ym];
    } else {
      l.pago = !l.pago;
    }
    salvar(); renderTudo();

  } else if (btn.dataset.edit) {
    const l = lancamentos.find(x => x.id === btn.dataset.edit);
    if (l) abrirModal(l.tipo, l);

  } else if (btn.dataset.del) {
    const id   = btn.dataset.del;
    const vym  = btn.dataset.vdel; // se vier, é exclusão de parcela de recorrente
    const l    = lancamentos.find(x => x.id === id);
    if (!l) return;

    if (l.recorrente && vym) {
      // pergunta se quer encerrar a partir deste mês ou excluir tudo
      const opcao = confirm(
        `"${l.descricao}" é recorrente.\n\nOK = encerrar a partir de ${nomeMesLongo(vym)}\nCancelar = excluir a despesa inteira`
      );
      if (opcao) {
        // encerra: define dataFim como mês anterior ao clicado
        l.dataFim = addMeses(vym, -1);
        salvar(); renderTudo();
      } else {
        if (confirm(`Excluir TODAS as parcelas de "${l.descricao}"?`)) {
          lancamentos = lancamentos.filter(x => x.id !== id);
          salvar(); renderTudo();
        }
      }
    } else {
      if (confirm(`Excluir "${l.descricao}" (${dataFmt(l.data)})?`)) {
        lancamentos = lancamentos.filter(x => x.id !== id);
        salvar(); renderTudo();
      }
    }
  }
});

/* ── modal de lançamento ─────────────────── */
const overlay  = document.getElementById("modalOverlay");
const formLanc = document.getElementById("formLancamento");
const modalTit = document.getElementById("modalTitulo");
const btnSave  = document.getElementById("btnModalSave");

// toggle recorrente
document.getElementById("fRecorrente").addEventListener("change", function () {
  const sim = this.checked;
  // se recorrente, esconde seletor "repetir por X meses"
  document.getElementById("labelRepetir").style.display = sim ? "none" : "";
  // dataFim fica visível sempre (para encerrar futuramente)
  document.getElementById("labelDataFim").querySelector("span").innerHTML =
    sim
      ? `Data de fim <span class="optional">(opcional — deixe em branco para sem fim)</span>`
      : `Data de fim <span class="optional">(opcional)</span>`;
});

function abrirModal(tipo, lanc = null) {
  const editando = !!lanc;

  document.getElementById("fId").value        = lanc?.id ?? "";
  document.getElementById("fTipo").value      = tipo;
  document.getElementById("fDescricao").value = lanc?.descricao ?? "";
  document.getElementById("fValor").value     = lanc?.valor     ?? "";
  document.getElementById("fCategoria").value = lanc?.categoria ?? "";
  document.getElementById("fPago").checked    = !!lanc?.pago;
  document.getElementById("fPagoLabel").textContent =
    tipo === "receita" ? "Já recebido" : "Já está pago";

  // mostra seção correta
  const isDes = tipo === "despesa";
  document.getElementById("secaoDespesa").style.display = isDes ? "" : "none";
  document.getElementById("secaoReceita").style.display = isDes ? "none" : "";

  if (isDes) {
    const rec = !!lanc?.recorrente;
    document.getElementById("fRecorrente").checked = rec;
    document.getElementById("fData").value         = lanc?.data     ?? ymAtivo() + "-01";
    document.getElementById("fDiaVenc").value       = lanc?.diaVenc  ?? "";
    document.getElementById("fDataFim").value       = lanc?.dataFim  ? (lanc.dataFim.length === 7 ? lanc.dataFim + "-01" : lanc.dataFim) : "";
    document.getElementById("fRepetir").value       = "1";
    document.getElementById("labelRepetir").style.display = rec ? "none" : "";
  } else {
    document.getElementById("fDataReceita").value = lanc?.data ?? ymAtivo() + "-01";
  }

  // datalist categorias
  const cats = [...new Set(lancamentos.map(l => l.categoria).filter(Boolean))];
  document.getElementById("categorias").innerHTML =
    cats.map(c => `<option value="${esc(c)}"></option>`).join("");

  modalTit.textContent = editando
    ? `Editar ${isDes ? "despesa" : "receita"}`
    : `Nova ${isDes ? "despesa" : "receita"}`;
  btnSave.className    = `btn-action ${isDes ? "despesa" : "receita"}`;
  btnSave.textContent  = editando ? "Salvar" : "Adicionar";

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
  const id   = document.getElementById("fId").value;
  const tipo = document.getElementById("fTipo").value;

  let dados;
  if (tipo === "despesa") {
    const rec      = document.getElementById("fRecorrente").checked;
    const dataVal  = document.getElementById("fData").value;
    const diaVenc  = document.getElementById("fDiaVenc").value;
    const dataFimV = document.getElementById("fDataFim").value;
    if (!document.getElementById("fDescricao").value.trim() || !document.getElementById("fValor").value || !dataVal) return;
    dados = {
      tipo,
      descricao:  document.getElementById("fDescricao").value.trim(),
      valor:      parseFloat(document.getElementById("fValor").value),
      data:       dataVal,
      categoria:  document.getElementById("fCategoria").value.trim(),
      pago:       document.getElementById("fPago").checked,
      recorrente: rec,
      diaVenc:    diaVenc ? Number(diaVenc) : null,
      dataFim:    dataFimV ? mesDe(dataFimV) : null,
    };
  } else {
    const dataVal = document.getElementById("fDataReceita").value;
    if (!document.getElementById("fDescricao").value.trim() || !document.getElementById("fValor").value || !dataVal) return;
    dados = {
      tipo,
      descricao: document.getElementById("fDescricao").value.trim(),
      valor:     parseFloat(document.getElementById("fValor").value),
      data:      dataVal,
      categoria: document.getElementById("fCategoria").value.trim(),
      pago:      document.getElementById("fPago").checked,
    };
  }

  if (id) {
    const l = lancamentos.find(x => x.id === id);
    if (l) {
      // preserva pagamentos de recorrente ao editar
      const pagamentos = l.pagamentos;
      Object.assign(l, dados);
      if (dados.recorrente && pagamentos) l.pagamentos = pagamentos;
    }
  } else {
    if (tipo === "despesa" && !dados.recorrente) {
      // lançamentos avulsos com repetição
      const repetir = Number(document.getElementById("fRepetir").value);
      const ymBase  = mesDe(dados.data);
      const diaBase = Number(dados.data.slice(8));
      for (let i = 0; i < repetir; i++) {
        lancamentos.push({
          id: uid(), ...dados,
          data: `${addMeses(ymBase, i)}-${diaDoMes(addMeses(ymBase, i), diaBase)}`,
          recorrente: false,
        });
      }
    } else {
      lancamentos.push({ id: uid(), ...dados });
    }
  }

  salvar();
  fecharModal();
  renderTudo();
});

/* ── modal de configurações ──────────────── */
const modalConfig = document.getElementById("modalConfig");

document.getElementById("btnEditProfile").addEventListener("click", () => {
  modalConfig.hidden = false;
});
document.getElementById("modalConfigClose").addEventListener("click", () => {
  modalConfig.hidden = true;
});
document.getElementById("btnConfigCancel").addEventListener("click", () => {
  modalConfig.hidden = true;
});
modalConfig.addEventListener("click", e => {
  if (e.target === modalConfig) modalConfig.hidden = true;
});
document.getElementById("btnSalvarPerfil").addEventListener("click", () => {
  atualizarNome(document.getElementById("cfgNome").value);
  modalConfig.hidden = true;
});

/* ── tema ────────────────────────────────── */
function aplicarTema(tema) {
  const validos = ["escuro","claro","azul","verde","roxo"];
  if (!validos.includes(tema)) tema = "escuro";
  document.body.dataset.theme = tema;
  localStorage.setItem(THEME_KEY, tema);
  document.querySelectorAll(".swatch").forEach(s =>
    s.classList.toggle("active", s.dataset.theme === tema));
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
  document.getElementById("headerNome").textContent  = nome;
  document.getElementById("sidebarNome").textContent = nome;
  document.getElementById("sidebarAvatar").textContent =
    nome.split(" ").slice(0, 2).map(p => p[0]).join("").toUpperCase().slice(0, 2);
  const inp = document.getElementById("cfgNome");
  if (inp) inp.value = nome;
}

/* ── backup ──────────────────────────────── */
function baixar(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a"); a.href = url; a.download = nome; a.click();
  URL.revokeObjectURL(url);
}
document.getElementById("btnExportJson").addEventListener("click", () =>
  baixar(`backup-financeiro-${mesAtual()}.json`,
         JSON.stringify({ lancamentos }, null, 2), "application/json"));

document.getElementById("btnImportJson").addEventListener("click", () =>
  document.getElementById("fileImport").click());

document.getElementById("fileImport").addEventListener("change", e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const dados = JSON.parse(reader.result);
      if (!Array.isArray(dados.lancamentos)) throw new Error("formato inválido");
      if (!confirm(`Importar ${dados.lancamentos.length} lançamento(s)? Os dados atuais serão substituídos.`)) return;
      lancamentos = dados.lancamentos; salvar(); renderTudo();
    } catch (err) { alert("Arquivo inválido: " + err.message); }
  };
  reader.readAsText(file); e.target.value = "";
});

document.getElementById("btnApagarTudo").addEventListener("click", () => {
  if (confirm("Apagar TODOS os dados? Isso não pode ser desfeito.")) {
    lancamentos = []; salvar(); renderTudo(); modalConfig.hidden = true;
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
  popularFiltroMes();
  renderDespesas();
}

/* ── boot ────────────────────────────────── */
carregar();
atualizarNome(localStorage.getItem(NOME_KEY));
aplicarTema(localStorage.getItem(THEME_KEY) || "escuro");
monthFilter.value      = mesAtual();
monthLabel.textContent = nomeMesLongo(mesAtual());
renderTudo();
