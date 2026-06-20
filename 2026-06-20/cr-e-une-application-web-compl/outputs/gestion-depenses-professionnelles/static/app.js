const STORAGE_KEY = "depensesPro:data";
const QUEUE_KEY = "depensesPro:queue";

function readJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch (_error) {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getServerData() {
  const script = document.getElementById("serverData");
  if (!script) return null;
  try {
    return JSON.parse(script.textContent);
  } catch (_error) {
    return null;
  }
}

function getLocalData() {
  return readJSON(STORAGE_KEY, { avances: [], depenses: [], totals: {} });
}

function saveLocalData(data) {
  writeJSON(STORAGE_KEY, data);
}

function mergeById(localRows, serverRows) {
  const rows = [...serverRows, ...localRows.filter((row) => String(row.id || "").startsWith("local-"))];
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function hydrateLocalData() {
  const serverData = getServerData();
  if (!serverData) return getLocalData();

  const localData = getLocalData();
  const data = {
    avances: mergeById(localData.avances || [], serverData.avances || []),
    depenses: mergeById(localData.depenses || [], serverData.depenses || []),
    totals: serverData.totals || {},
  };
  data.totals = calculateTotals(data);
  saveLocalData(data);
  return data;
}

function calculateTotals(data) {
  const totalAvances = (data.avances || []).reduce((sum, item) => sum + Number(item.montant || 0), 0);
  const depensesEntreprise = (data.depenses || [])
    .filter((item) => item.moyen_paiement === "Argent entreprise")
    .reduce((sum, item) => sum + Number(item.montant || 0), 0);
  const depensesPersonnelles = (data.depenses || [])
    .filter((item) => item.moyen_paiement === "Argent personnel")
    .reduce((sum, item) => sum + Number(item.montant || 0), 0);

  return {
    total_avances: totalAvances,
    depenses_entreprise: depensesEntreprise,
    depenses_personnelles: depensesPersonnelles,
    remboursement: depensesPersonnelles,
    solde_entreprise: totalAvances - depensesEntreprise,
  };
}

function setTodayOnEmptyDateInputs() {
  const today = new Date().toISOString().slice(0, 10);
  document.querySelectorAll('input[type="date"]').forEach((input) => {
    if (!input.value && input.closest("form")?.method?.toLowerCase() === "post") {
      input.value = today;
    }
  });
}

function setupModals() {
  document.querySelectorAll("[data-open-modal]").forEach((button) => {
    button.addEventListener("click", () => {
      const modal = document.getElementById(button.dataset.openModal);
      if (modal) modal.showModal();
    });
  });

  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", () => {
      button.closest("dialog")?.close();
    });
  });

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
}

function formatDH(value) {
  return `${Number(value || 0).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} DH`;
}

function formatDateFR(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function updateTotals(data) {
  const totals = calculateTotals(data);
  data.totals = totals;
  Object.entries(totals).forEach(([key, value]) => {
    const element = document.querySelector(`[data-total="${key}"]`);
    if (element) element.textContent = formatDH(value);
  });
  saveLocalData(data);
}

function renderAvances(data) {
  const list = document.getElementById("avancesList");
  if (!list) return;
  const avances = data.avances || [];
  list.innerHTML = avances.length
    ? avances
        .map(
          (avance) => `
            <div class="list-row ${String(avance.id || "").startsWith("local-") ? "pending-row" : ""}">
              <div>
                <strong>${formatDateFR(avance.date)}</strong>
                <span>${avance.commentaire || "Sans commentaire"}</span>
              </div>
              <b>${formatDH(avance.montant)}</b>
            </div>
          `
        )
        .join("")
    : '<p class="empty">Aucune avance enregistrée.</p>';
}

function renderDepenses(data) {
  const body = document.getElementById("depensesTableBody");
  if (!body) return;
  const depenses = data.depenses || [];
  body.innerHTML = depenses.length
    ? depenses
        .map(
          (depense) => `
            <tr class="${String(depense.id || "").startsWith("local-") ? "pending-row" : ""}">
              <td>${formatDateFR(depense.date)}</td>
              <td>${depense.designation}</td>
              <td>${depense.categorie}</td>
              <td><span class="badge">${depense.moyen_paiement}</span></td>
              <td class="amount">${formatDH(depense.montant)}</td>
              <td><span class="muted">${depense.justificatif || "Aucun"}</span></td>
            </tr>
          `
        )
        .join("")
    : '<tr><td colspan="6" class="empty">Aucune dépense trouvée.</td></tr>';
}

function monthlyRowsFromData(data) {
  const grouped = {};
  (data.depenses || []).forEach((item) => {
    const month = String(item.date || "").slice(0, 7);
    if (!month) return;
    grouped[month] = grouped[month] || { mois: month, entreprise: 0, personnel: 0 };
    if (item.moyen_paiement === "Argent entreprise") grouped[month].entreprise += Number(item.montant || 0);
    if (item.moyen_paiement === "Argent personnel") grouped[month].personnel += Number(item.montant || 0);
  });
  return Object.values(grouped).sort((a, b) => a.mois.localeCompare(b.mois));
}

function drawMonthlyChart(rowsOverride) {
  const canvas = document.getElementById("monthlyChart");
  if (!canvas) return;

  const rows = rowsOverride || JSON.parse(canvas.dataset.rows || "[]");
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
  context.lineWidth = 1;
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
    const entrepriseHeight = (Number(row.entreprise) / roundedMax) * chartHeight;
    const personnelHeight = (Number(row.personnel) / roundedMax) * chartHeight;
    const baseY = padding.top + chartHeight;

    context.fillStyle = "#0f2742";
    context.fillRect(x - barWidth - 3, baseY - entrepriseHeight, barWidth, entrepriseHeight);

    context.fillStyle = "#1f6fb2";
    context.fillRect(x + 3, baseY - personnelHeight, barWidth, personnelHeight);

    context.fillStyle = "#172033";
    context.textAlign = "center";
    context.fillText(row.mois, x, cssHeight - 24);
  });

  context.textAlign = "left";
  context.fillStyle = "#0f2742";
  context.fillRect(padding.left, 8, 12, 12);
  context.fillStyle = "#172033";
  context.fillText("Argent entreprise", padding.left + 18, 19);
  context.fillStyle = "#1f6fb2";
  context.fillRect(padding.left + 160, 8, 12, 12);
  context.fillStyle = "#172033";
  context.fillText("Argent personnel", padding.left + 178, 19);
}

function renderLocalState(data) {
  updateTotals(data);
  renderAvances(data);
  renderDepenses(data);
  drawMonthlyChart(monthlyRowsFromData(data));
}

function formDataToObject(form) {
  const payload = {};
  new FormData(form).forEach((value, key) => {
    if (value instanceof File) {
      payload[key] = value.name || "";
    } else {
      payload[key] = value;
    }
  });
  return payload;
}

function addQueuedRequest(form, payload) {
  const queue = readJSON(QUEUE_KEY, []);
  queue.push({ url: form.action, type: form.dataset.offlineType, payload });
  writeJSON(QUEUE_KEY, queue);
}

function saveOfflineForm(form) {
  const type = form.dataset.offlineType;
  const payload = formDataToObject(form);
  const data = getLocalData();

  if (type === "avance") {
    data.avances.unshift({
      id: `local-${Date.now()}`,
      date: payload.date,
      montant: Number(payload.montant || 0),
      commentaire: payload.commentaire || "",
    });
  }

  if (type === "depense") {
    data.depenses.unshift({
      id: `local-${Date.now()}`,
      date: payload.date,
      designation: payload.designation || "",
      categorie: payload.categorie || "",
      montant: Number(payload.montant || 0),
      moyen_paiement: payload.moyen_paiement || "Argent personnel",
      justificatif: payload.justificatif ? "En attente de synchronisation" : "",
    });
  }

  addQueuedRequest(form, payload);
  renderLocalState(data);
  form.reset();
  setTodayOnEmptyDateInputs();
  form.closest("dialog")?.close();
}

function setupOfflineForms() {
  document.querySelectorAll("form[data-offline-type]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!navigator.onLine) {
        saveOfflineForm(form);
        updateOnlineStatus();
        return;
      }

      try {
        const response = await fetch(form.action, {
          method: "POST",
          body: new FormData(form),
          redirect: "follow",
        });
        if (!response.ok) throw new Error("Envoi refusé");
        window.location.href = "/";
      } catch (_error) {
        saveOfflineForm(form);
        updateOnlineStatus();
      }
    });
  });
}

async function flushQueue() {
  if (!navigator.onLine) return;
  const queue = readJSON(QUEUE_KEY, []);
  if (!queue.length) return;

  const remaining = [];
  for (const item of queue) {
    const formData = new FormData();
    Object.entries(item.payload).forEach(([key, value]) => formData.append(key, value));
    try {
      const response = await fetch(item.url, { method: "POST", body: formData, redirect: "follow" });
      if (!response.ok) remaining.push(item);
    } catch (_error) {
      remaining.push(item);
    }
  }
  writeJSON(QUEUE_KEY, remaining);
  if (!remaining.length) {
    const data = getLocalData();
    data.avances = data.avances.filter((item) => !String(item.id || "").startsWith("local-"));
    data.depenses = data.depenses.filter((item) => !String(item.id || "").startsWith("local-"));
    saveLocalData(data);
  }
}

function updateOnlineStatus() {
  const status = document.getElementById("offlineStatus");
  if (!status) return;
  const queue = readJSON(QUEUE_KEY, []);
  status.hidden = navigator.onLine && queue.length === 0;
  status.textContent = navigator.onLine
    ? `${queue.length} élément(s) en attente de synchronisation.`
    : "Mode hors ligne actif. Les nouvelles données sont enregistrées localement et seront synchronisées automatiquement au retour en ligne.";
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {});
  });
}

window.addEventListener("DOMContentLoaded", () => {
  const data = hydrateLocalData();
  setTodayOnEmptyDateInputs();
  setupModals();
  setupOfflineForms();
  renderLocalState(data);
  updateOnlineStatus();
  registerServiceWorker();
  flushQueue().then(updateOnlineStatus);
});

window.addEventListener("online", () => {
  flushQueue().then(updateOnlineStatus);
});
window.addEventListener("offline", updateOnlineStatus);
window.addEventListener("resize", () => drawMonthlyChart(monthlyRowsFromData(getLocalData())));
