const STORAGE_KEY = "depensesProGithub:data";

const defaultData = {
  avances: [],
  depenses: []
};

function loadData() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || defaultData;
  } catch (_error) {
    return defaultData;
  }
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function formatDH(value) {
  return `${Number(value || 0).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} DH`;
}

function formatDateFR(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function setToday() {
  const today = new Date().toISOString().slice(0, 10);
  document.querySelectorAll('input[type="date"]').forEach((input) => {
    if (!input.value && input.closest("form")?.id !== "filtersForm") input.value = today;
  });
}

function calculateTotals(data) {
  const totalAvances = data.avances.reduce((sum, item) => sum + Number(item.montant || 0), 0);
  const depensesEntreprise = data.depenses
    .filter((item) => item.moyen_paiement === "Argent entreprise")
    .reduce((sum, item) => sum + Number(item.montant || 0), 0);
  const depensesPersonnelles = data.depenses
    .filter((item) => item.moyen_paiement === "Argent personnel")
    .reduce((sum, item) => sum + Number(item.montant || 0), 0);

  return {
    total_avances: totalAvances,
    depenses_entreprise: depensesEntreprise,
    depenses_personnelles: depensesPersonnelles,
    remboursement: depensesPersonnelles,
    solde_entreprise: totalAvances - depensesEntreprise
  };
}

function updateTotals(data) {
  const totals = calculateTotals(data);
  Object.entries(totals).forEach(([key, value]) => {
    const element = document.querySelector(`[data-total="${key}"]`);
    if (element) element.textContent = formatDH(value);
  });
}

function renderAvances(data) {
  const list = document.getElementById("avancesList");
  list.innerHTML = data.avances.length
    ? data.avances
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map((avance) => `
        <div class="list-row">
          <div>
            <strong>${formatDateFR(avance.date)}</strong>
            <span>${avance.commentaire || "Sans commentaire"}</span>
          </div>
          <b>${formatDH(avance.montant)}</b>
        </div>
      `)
      .join("")
    : '<p class="empty">Aucune avance enregistrée.</p>';
}

function getFilteredDepenses(data) {
  const filters = new FormData(document.getElementById("filtersForm"));
  const q = String(filters.get("q") || "").trim().toLowerCase();
  const dateDebut = filters.get("date_debut");
  const dateFin = filters.get("date_fin");
  const categorie = filters.get("categorie");
  const moyen = filters.get("moyen");

  return data.depenses.filter((item) => {
    const matchesSearch = !q || item.designation.toLowerCase().includes(q) || item.categorie.toLowerCase().includes(q);
    const matchesStart = !dateDebut || item.date >= dateDebut;
    const matchesEnd = !dateFin || item.date <= dateFin;
    const matchesCategory = !categorie || item.categorie === categorie;
    const matchesPayment = !moyen || item.moyen_paiement === moyen;
    return matchesSearch && matchesStart && matchesEnd && matchesCategory && matchesPayment;
  });
}

function updateCategoryFilter(data) {
  const select = document.getElementById("categoryFilter");
  const current = select.value;
  const categories = [...new Set(data.depenses.map((item) => item.categorie).filter(Boolean))].sort();
  select.innerHTML = '<option value="">Toutes</option>' + categories.map((category) => `<option value="${category}">${category}</option>`).join("");
  select.value = categories.includes(current) ? current : "";
}

function renderDepenses(data) {
  const body = document.getElementById("depensesTableBody");
  const rows = getFilteredDepenses(data).sort((a, b) => String(b.date).localeCompare(String(a.date)));

  body.innerHTML = rows.length
    ? rows.map((item) => `
      <tr>
        <td>${formatDateFR(item.date)}</td>
        <td>${item.designation}</td>
        <td>${item.categorie}</td>
        <td><span class="badge">${item.moyen_paiement}</span></td>
        <td class="amount">${formatDH(item.montant)}</td>
        <td><span class="muted">${item.justificatif || "Aucun"}</span></td>
        <td><button class="button danger" data-delete="${item.id}" type="button">Supprimer</button></td>
      </tr>
    `).join("")
    : '<tr><td colspan="7" class="empty">Aucune dépense trouvée.</td></tr>';

  const totalEntreprise = rows
    .filter((item) => item.moyen_paiement === "Argent entreprise")
    .reduce((sum, item) => sum + Number(item.montant || 0), 0);
  const totalPersonnel = rows
    .filter((item) => item.moyen_paiement === "Argent personnel")
    .reduce((sum, item) => sum + Number(item.montant || 0), 0);

  document.querySelector('[data-report="entreprise"]').textContent = formatDH(totalEntreprise);
  document.querySelector('[data-report="personnel"]').textContent = formatDH(totalPersonnel);
  document.querySelector('[data-report="remboursement"]').textContent = formatDH(totalPersonnel);
}

function monthlyRows(data) {
  const grouped = {};
  data.depenses.forEach((item) => {
    const month = String(item.date || "").slice(0, 7);
    if (!month) return;
    grouped[month] = grouped[month] || { mois: month, entreprise: 0, personnel: 0 };
    if (item.moyen_paiement === "Argent entreprise") grouped[month].entreprise += Number(item.montant || 0);
    if (item.moyen_paiement === "Argent personnel") grouped[month].personnel += Number(item.montant || 0);
  });
  return Object.values(grouped).sort((a, b) => a.mois.localeCompare(b.mois));
}

function drawMonthlyChart(data) {
  const canvas = document.getElementById("monthlyChart");
  const rows = monthlyRows(data);
  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth;
  const cssHeight = Math.max(260, Math.round(cssWidth * 0.32));
  canvas.width = cssWidth * ratio;
  canvas.height = cssHeight * ratio;
  context.scale(ratio, ratio);
  context.clearRect(0, 0, cssWidth, cssHeight);

  const padding = { top: 24, right: 22, bottom: 54, left: 70 };
  const chartWidth = cssWidth - padding.left - padding.right;
  const chartHeight = cssHeight - padding.top - padding.bottom;
  context.font = "13px Arial";
  context.fillStyle = "#67758a";

  if (!rows.length) {
    context.textAlign = "center";
    context.fillText("Aucune dépense à afficher pour le moment.", cssWidth / 2, cssHeight / 2);
    return;
  }

  const max = Math.max(...rows.map((row) => Number(row.entreprise) + Number(row.personnel)), 1);
  const roundedMax = Math.ceil(max / 100) * 100 || max;

  context.strokeStyle = "#d8dee9";
  context.textAlign = "right";
  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + chartHeight - (chartHeight * i) / 4;
    context.beginPath();
    context.moveTo(padding.left, y);
    context.lineTo(cssWidth - padding.right, y);
    context.stroke();
    context.fillText(formatDH((roundedMax * i) / 4), padding.left - 8, y + 4);
  }

  const groupWidth = chartWidth / rows.length;
  const barWidth = Math.min(34, groupWidth / 3);

  rows.forEach((row, index) => {
    const x = padding.left + index * groupWidth + groupWidth / 2;
    const baseY = padding.top + chartHeight;
    const entrepriseHeight = (Number(row.entreprise) / roundedMax) * chartHeight;
    const personnelHeight = (Number(row.personnel) / roundedMax) * chartHeight;

    context.fillStyle = "#0f2742";
    context.fillRect(x - barWidth - 3, baseY - entrepriseHeight, barWidth, entrepriseHeight);
    context.fillStyle = "#1f6fb2";
    context.fillRect(x + 3, baseY - personnelHeight, barWidth, personnelHeight);
    context.fillStyle = "#172033";
    context.textAlign = "center";
    context.fillText(row.mois, x, cssHeight - 24);
  });
}

function render() {
  const data = loadData();
  updateCategoryFilter(data);
  updateTotals(data);
  renderAvances(data);
  renderDepenses(data);
  drawMonthlyChart(data);
}

function setupForms() {
  document.getElementById("avanceForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const data = loadData();
    data.avances.push({
      id: crypto.randomUUID(),
      date: formData.get("date"),
      montant: Number(formData.get("montant") || 0),
      commentaire: String(formData.get("commentaire") || "")
    });
    saveData(data);
    form.reset();
    setToday();
    render();
  });

  document.getElementById("depenseForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("justificatif");
    const data = loadData();
    data.depenses.push({
      id: crypto.randomUUID(),
      date: formData.get("date"),
      designation: String(formData.get("designation") || ""),
      categorie: String(formData.get("categorie") || ""),
      montant: Number(formData.get("montant") || 0),
      moyen_paiement: String(formData.get("moyen_paiement") || "Argent personnel"),
      justificatif: file && file.name ? file.name : ""
    });
    saveData(data);
    form.reset();
    setToday();
    render();
  });

  document.getElementById("filtersForm").addEventListener("submit", (event) => {
    event.preventDefault();
    render();
  });

  document.getElementById("depensesTableBody").addEventListener("click", (event) => {
    const button = event.target.closest("[data-delete]");
    if (!button) return;
    const data = loadData();
    data.depenses = data.depenses.filter((item) => item.id !== button.dataset.delete);
    saveData(data);
    render();
  });
}

function exportCSV() {
  const data = loadData();
  const rows = getFilteredDepenses(data);
  const csvRows = [
    ["Date", "Désignation", "Catégorie", "Paiement", "Montant DH", "Justificatif"],
    ...rows.map((item) => [formatDateFR(item.date), item.designation, item.categorie, item.moyen_paiement, item.montant, item.justificatif || ""])
  ];
  const csv = csvRows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(";")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "depenses-professionnelles.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function setupPWA() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    });
  }

  const status = document.getElementById("connectionStatus");
  const updateStatus = () => {
    status.classList.toggle("online", navigator.onLine);
    status.textContent = navigator.onLine
      ? "Application prête. Les données sont sauvegardées sur cet appareil."
      : "Mode hors ligne actif. Vous pouvez continuer à saisir vos dépenses.";
  };
  window.addEventListener("online", updateStatus);
  window.addEventListener("offline", updateStatus);
  updateStatus();
}

window.addEventListener("DOMContentLoaded", () => {
  setToday();
  setupForms();
  setupPWA();
  document.getElementById("exportCsvButton").addEventListener("click", exportCSV);
  document.getElementById("printButton").addEventListener("click", () => window.print());
  render();
});

window.addEventListener("resize", render);
