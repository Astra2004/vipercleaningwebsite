const STORAGE_KEY = "viper-cleaning-state-v1";

const defaultState = {
  version: 1,
  rates: {
    serviceBase: {
      standard: 95,
      deep: 165,
      move: 195,
      turnover: 135,
      commercial: 150
    },
    sqftRate: {
      residential: 0.08,
      apartment: 0.075,
      vacation: 0.095,
      commercial: 0.07
    },
    room: 10,
    bath: 22,
    addon: {
      fridge: 35,
      oven: 35,
      windows: 55,
      laundry: 25,
      petHair: 35,
      patio: 30
    },
    condition: {
      light: 0.92,
      normal: 1,
      heavy: 1.24,
      extreme: 1.5
    },
    frequency: {
      oneTime: 1,
      weekly: 0.84,
      biweekly: 0.89,
      monthly: 0.95
    }
  },
  clients: [],
  quotes: [],
  jobs: [],
  flyers: []
};

const labels = {
  serviceType: {
    standard: "Standard clean",
    deep: "Deep clean",
    move: "Move-in / move-out",
    turnover: "Vacation turnover",
    commercial: "Commercial clean"
  },
  propertyType: {
    residential: "Residential home",
    vacation: "Vacation home / rental",
    commercial: "Commercial space",
    apartment: "Apartment / condo"
  },
  condition: {
    light: "Light upkeep",
    normal: "Normal lived-in",
    heavy: "Heavy buildup",
    extreme: "Major reset"
  },
  frequency: {
    oneTime: "One-time",
    weekly: "Weekly",
    biweekly: "Every 2 weeks",
    monthly: "Monthly"
  },
  addon: {
    fridge: "Inside fridge",
    oven: "Inside oven",
    windows: "Interior windows",
    laundry: "Laundry",
    petHair: "Pet hair detail",
    patio: "Patio touch-up"
  }
};

let state = loadState();
let currentEstimate = null;

document.addEventListener("DOMContentLoaded", () => {
  bindNavigation();
  bindEstimate();
  bindFlyers();
  bindClients();
  bindJobs();
  bindBackup();
  renderAll();
  showPanel((window.location.hash || "#dashboard").slice(1));
  registerServiceWorker();
});

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== "object") return clone(defaultState);
    return {
      ...clone(defaultState),
      ...saved,
      rates: {
        ...clone(defaultState.rates),
        ...(saved.rates || {}),
        serviceBase: { ...defaultState.rates.serviceBase, ...(saved.rates?.serviceBase || {}) },
        sqftRate: { ...defaultState.rates.sqftRate, ...(saved.rates?.sqftRate || {}) },
        addon: { ...defaultState.rates.addon, ...(saved.rates?.addon || {}) },
        condition: { ...defaultState.rates.condition, ...(saved.rates?.condition || {}) },
        frequency: { ...defaultState.rates.frequency, ...(saved.rates?.frequency || {}) }
      },
      clients: Array.isArray(saved.clients) ? saved.clients : [],
      quotes: Array.isArray(saved.quotes) ? saved.quotes : [],
      jobs: Array.isArray(saved.jobs) ? saved.jobs : [],
      flyers: Array.isArray(saved.flyers) ? saved.flyers : []
    };
  } catch {
    return clone(defaultState);
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function saveState(message = "Saved") {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  showStatus(message);
  renderAll();
}

function showStatus(message) {
  const status = document.getElementById("saveStatus");
  if (!status) return;
  status.textContent = message;
  window.clearTimeout(showStatus.timer);
  showStatus.timer = window.setTimeout(() => {
    status.textContent = "Ready";
  }, 1800);
}

function bindNavigation() {
  document.querySelectorAll("[data-target]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.target;
      history.replaceState(null, "", `#${target}`);
      showPanel(target);
    });
  });

  window.addEventListener("hashchange", () => {
    showPanel((window.location.hash || "#dashboard").slice(1));
  });
}

function showPanel(panelId) {
  const panel = document.getElementById(panelId) ? panelId : "dashboard";
  document.querySelectorAll(".app-panel").forEach((section) => {
    section.classList.toggle("is-active", section.id === panel);
  });
  document.querySelectorAll("[data-target]").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.target === panel));
  });
}

function bindEstimate() {
  const form = document.getElementById("estimateForm");
  const saveQuoteButton = document.getElementById("saveQuote");
  const saveQuoteClientButton = document.getElementById("saveQuoteClient");
  const clearButton = document.getElementById("clearEstimate");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    currentEstimate = calculateEstimate(form);
    renderEstimateResult(currentEstimate);
    saveQuoteButton.disabled = false;
    saveQuoteClientButton.disabled = false;
  });

  saveQuoteButton.addEventListener("click", () => {
    if (!currentEstimate) return;
    state.quotes.unshift({ ...currentEstimate, id: uid(), status: "Open", createdAt: nowISO() });
    saveState("Quote saved");
  });

  saveQuoteClientButton.addEventListener("click", () => {
    if (!currentEstimate) return;
    const clientId = upsertClientFromEstimate(currentEstimate);
    state.quotes.unshift({ ...currentEstimate, id: uid(), clientId, status: "Open", createdAt: nowISO() });
    saveState("Quote and client saved");
  });

  clearButton.addEventListener("click", () => {
    form.reset();
    form.elements.sqft.value = 1600;
    form.elements.bedrooms.value = 3;
    form.elements.bathrooms.value = 2;
    currentEstimate = null;
    saveQuoteButton.disabled = true;
    saveQuoteClientButton.disabled = true;
    document.getElementById("estimateResult").innerHTML = `
      <p class="eyebrow">Estimated price</p>
      <h3>No quote calculated yet.</h3>
      <p>Enter the job details and calculate a field-ready price range.</p>
    `;
  });
}

function calculateEstimate(form) {
  const formData = new FormData(form);
  const propertyType = formData.get("propertyType");
  const serviceType = formData.get("serviceType");
  const sqft = cleanNumber(formData.get("sqft"), 0);
  const bedrooms = cleanNumber(formData.get("bedrooms"), 0);
  const bathrooms = cleanNumber(formData.get("bathrooms"), 0);
  const condition = formData.get("condition");
  const frequency = formData.get("frequency");
  const addons = formData.getAll("addons");

  const base = state.rates.serviceBase[serviceType] || state.rates.serviceBase.standard;
  const sqftRate = state.rates.sqftRate[propertyType] || state.rates.sqftRate.residential;
  const roomTotal = bedrooms * state.rates.room;
  const bathTotal = bathrooms * state.rates.bath;
  const sizeTotal = sqft * sqftRate;
  const addonTotal = addons.reduce((total, addon) => total + (state.rates.addon[addon] || 0), 0);
  const conditionMultiplier = state.rates.condition[condition] || 1;
  const frequencyMultiplier = state.rates.frequency[frequency] || 1;
  const turnoverBoost = serviceType === "turnover" ? 24 : 0;
  const commercialBoost = propertyType === "commercial" ? 35 : 0;
  const rawTotal = ((base + sizeTotal + roomTotal + bathTotal + turnoverBoost + commercialBoost) * conditionMultiplier + addonTotal) * frequencyMultiplier;
  const recommended = roundToFive(Math.max(rawTotal, 85));
  const low = roundToFive(recommended * 0.92);
  const high = roundToFive(recommended * 1.12);
  const hours = Math.max(2, recommended / 58);

  return {
    clientName: stringValue(formData.get("clientName")) || "Walk-up quote",
    phone: stringValue(formData.get("phone")),
    email: stringValue(formData.get("email")),
    address: stringValue(formData.get("address")),
    propertyType,
    serviceType,
    sqft,
    bedrooms,
    bathrooms,
    condition,
    frequency,
    addons,
    notes: stringValue(formData.get("notes")),
    low,
    high,
    recommended,
    hours: Number(hours.toFixed(1)),
    breakdown: {
      base,
      sizeTotal: Math.round(sizeTotal),
      roomTotal: Math.round(roomTotal),
      bathTotal: Math.round(bathTotal),
      addonTotal: Math.round(addonTotal),
      conditionMultiplier,
      frequencyMultiplier
    }
  };
}

function renderEstimateResult(estimate) {
  const addonList = estimate.addons.length
    ? estimate.addons.map((addon) => labels.addon[addon]).join(", ")
    : "None";

  document.getElementById("estimateResult").innerHTML = `
    <p class="eyebrow">Estimated price</p>
    <div class="price-range">${currency(estimate.low)} - ${currency(estimate.high)}</div>
    <p><strong>Recommended:</strong> ${currency(estimate.recommended)} for about ${estimate.hours} labor hours.</p>
    <div class="quote-breakdown">
      <div><span>Service</span><strong>${escapeHtml(labels.serviceType[estimate.serviceType])}</strong></div>
      <div><span>Property</span><strong>${escapeHtml(labels.propertyType[estimate.propertyType])}</strong></div>
      <div><span>Size</span><strong>${estimate.sqft.toLocaleString()} sq ft</strong></div>
      <div><span>Condition</span><strong>${escapeHtml(labels.condition[estimate.condition])}</strong></div>
      <div><span>Frequency</span><strong>${escapeHtml(labels.frequency[estimate.frequency])}</strong></div>
      <div><span>Add-ons</span><strong>${escapeHtml(addonList)}</strong></div>
    </div>
    <p>Price can move after walk-through, heavy buildup, unusual access, excessive trash, or extra rooms not listed.</p>
  `;
}

function upsertClientFromEstimate(estimate) {
  const existing = state.clients.find((client) => {
    const phoneMatch = estimate.phone && client.phone === estimate.phone;
    const emailMatch = estimate.email && client.email?.toLowerCase() === estimate.email.toLowerCase();
    const nameAddressMatch = client.name?.toLowerCase() === estimate.clientName.toLowerCase() && client.address?.toLowerCase() === estimate.address.toLowerCase();
    return phoneMatch || emailMatch || nameAddressMatch;
  });

  if (existing) {
    existing.phone = existing.phone || estimate.phone;
    existing.email = existing.email || estimate.email;
    existing.address = existing.address || estimate.address;
    existing.defaultService = existing.defaultService || labels.serviceType[estimate.serviceType];
    existing.updatedAt = nowISO();
    return existing.id;
  }

  const client = {
    id: uid(),
    name: estimate.clientName,
    phone: estimate.phone,
    email: estimate.email,
    address: estimate.address,
    status: "Lead",
    defaultService: labels.serviceType[estimate.serviceType],
    notes: estimate.notes,
    createdAt: nowISO(),
    updatedAt: nowISO()
  };
  state.clients.unshift(client);
  return client.id;
}

function bindFlyers() {
  const form = document.getElementById("flyerForm");
  const search = document.getElementById("flyerSearch");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    state.flyers.unshift({
      id: uid(),
      address: stringValue(formData.get("address")),
      neighborhood: stringValue(formData.get("neighborhood")),
      status: stringValue(formData.get("status")),
      followUp: stringValue(formData.get("followUp")),
      lat: stringValue(formData.get("lat")),
      lng: stringValue(formData.get("lng")),
      notes: stringValue(formData.get("notes")),
      createdAt: nowISO()
    });
    form.reset();
    saveState("Flyer stop saved");
  });

  document.getElementById("useLocation").addEventListener("click", () => {
    if (!navigator.geolocation) {
      showStatus("GPS unavailable");
      return;
    }
    showStatus("Getting GPS");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        form.elements.lat.value = position.coords.latitude.toFixed(6);
        form.elements.lng.value = position.coords.longitude.toFixed(6);
        showStatus("GPS added");
      },
      () => showStatus("GPS blocked")
    );
  });

  document.getElementById("exportFlyers").addEventListener("click", () => {
    downloadCsv("viper-flyer-stops.csv", state.flyers);
  });

  search.addEventListener("input", renderFlyers);

  document.getElementById("flyerTableBody").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const flyer = state.flyers.find((item) => item.id === button.dataset.id);
    if (!flyer) return;
    if (button.dataset.action === "interest") flyer.status = "Interested";
    if (button.dataset.action === "booked") flyer.status = "Booked";
    if (button.dataset.action === "delete" && confirm("Delete this flyer stop?")) {
      state.flyers = state.flyers.filter((item) => item.id !== flyer.id);
    }
    saveState("Flyer updated");
  });
}

function bindClients() {
  const form = document.getElementById("clientForm");
  const search = document.getElementById("clientSearch");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    state.clients.unshift({
      id: uid(),
      name: stringValue(formData.get("name")),
      phone: stringValue(formData.get("phone")),
      email: stringValue(formData.get("email")),
      address: stringValue(formData.get("address")),
      status: stringValue(formData.get("status")),
      defaultService: stringValue(formData.get("defaultService")),
      notes: stringValue(formData.get("notes")),
      createdAt: nowISO(),
      updatedAt: nowISO()
    });
    form.reset();
    saveState("Client saved");
  });

  document.getElementById("exportClients").addEventListener("click", () => {
    downloadCsv("viper-clients.csv", state.clients);
  });

  search.addEventListener("input", renderClients);

  document.getElementById("clientTableBody").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const client = state.clients.find((item) => item.id === button.dataset.id);
    if (!client) return;
    if (button.dataset.action === "active") client.status = "Active";
    if (button.dataset.action === "recurring") client.status = "Recurring";
    if (button.dataset.action === "delete" && confirm("Delete this client? Jobs and quotes will stay in history.")) {
      state.clients = state.clients.filter((item) => item.id !== client.id);
    }
    saveState("Client updated");
  });
}

function bindJobs() {
  const form = document.getElementById("jobForm");
  const search = document.getElementById("jobSearch");
  form.elements.date.value = todayISO();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    state.jobs.unshift({
      id: uid(),
      clientId: stringValue(formData.get("clientId")),
      service: stringValue(formData.get("service")),
      date: stringValue(formData.get("date")) || todayISO(),
      amount: cleanNumber(formData.get("amount"), 0),
      status: stringValue(formData.get("status")),
      payment: stringValue(formData.get("payment")),
      notes: stringValue(formData.get("notes")),
      createdAt: nowISO(),
      updatedAt: nowISO()
    });
    form.reset();
    form.elements.date.value = todayISO();
    saveState("Job saved");
  });

  document.getElementById("exportJobs").addEventListener("click", () => {
    downloadCsv("viper-jobs.csv", state.jobs.map((job) => ({ ...job, clientName: clientName(job.clientId) })));
  });

  search.addEventListener("input", renderJobs);

  document.getElementById("jobTableBody").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const job = state.jobs.find((item) => item.id === button.dataset.id);
    if (!job) return;
    if (button.dataset.action === "paid") job.status = "Paid";
    if (button.dataset.action === "completed") job.status = "Completed";
    if (button.dataset.action === "delete" && confirm("Delete this job?")) {
      state.jobs = state.jobs.filter((item) => item.id !== job.id);
    }
    saveState("Job updated");
  });

  document.getElementById("refreshDashboard").addEventListener("click", renderDashboard);
}

function bindBackup() {
  document.getElementById("exportJson").addEventListener("click", () => {
    downloadJson("viper-cleaning-backup.json", state);
  });

  document.getElementById("importJson").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!imported || typeof imported !== "object") throw new Error("Invalid backup");
        state = {
          ...clone(defaultState),
          ...imported,
          clients: Array.isArray(imported.clients) ? imported.clients : [],
          quotes: Array.isArray(imported.quotes) ? imported.quotes : [],
          jobs: Array.isArray(imported.jobs) ? imported.jobs : [],
          flyers: Array.isArray(imported.flyers) ? imported.flyers : []
        };
        saveState("Backup imported");
      } catch {
        showStatus("Import failed");
      } finally {
        event.target.value = "";
      }
    };
    reader.readAsText(file);
  });

  document.getElementById("resetData").addEventListener("click", () => {
    if (!confirm("Reset all local Viper Cleaning data on this device?")) return;
    state = clone(defaultState);
    currentEstimate = null;
    saveState("Data reset");
  });

  document.getElementById("quoteTableBody").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const quote = state.quotes.find((item) => item.id === button.dataset.id);
    if (!quote) return;
    if (button.dataset.action === "won") {
      quote.status = "Won";
      const clientId = quote.clientId || upsertClientFromEstimate(quote);
      quote.clientId = clientId;
      state.jobs.unshift({
        id: uid(),
        clientId,
        service: labels.serviceType[quote.serviceType],
        date: todayISO(),
        amount: quote.recommended,
        status: "Scheduled",
        payment: "",
        notes: `Created from quote ${quote.id}`,
        createdAt: nowISO(),
        updatedAt: nowISO()
      });
    }
    if (button.dataset.action === "lost") quote.status = "Lost";
    if (button.dataset.action === "delete" && confirm("Delete this quote?")) {
      state.quotes = state.quotes.filter((item) => item.id !== quote.id);
    }
    saveState("Quote updated");
  });
}

function renderAll() {
  renderDashboard();
  renderFlyers();
  renderClients();
  renderJobs();
}

function renderDashboard() {
  const paidJobs = state.jobs.filter((job) => job.status === "Paid");
  const completedValue = state.jobs
    .filter((job) => job.status === "Paid" || job.status === "Completed")
    .reduce((sum, job) => sum + cleanNumber(job.amount), 0);
  const paidRevenue = paidJobs.reduce((sum, job) => sum + cleanNumber(job.amount), 0);
  const monthRevenue = paidJobs
    .filter((job) => monthKey(job.date) === monthKey(todayISO()))
    .reduce((sum, job) => sum + cleanNumber(job.amount), 0);
  const scheduledValue = state.jobs
    .filter((job) => job.status === "Scheduled" || job.status === "Completed")
    .reduce((sum, job) => sum + cleanNumber(job.amount), 0);
  const openQuotes = state.quotes.filter((quote) => quote.status === "Open");

  document.getElementById("metricGrid").innerHTML = [
    metric("Paid Revenue", currency(paidRevenue), `${currency(completedValue)} completed or paid`),
    metric("This Month", currency(monthRevenue), monthLabel(todayISO())),
    metric("Pipeline", currency(scheduledValue + openQuotes.reduce((sum, quote) => sum + cleanNumber(quote.recommended), 0)), "Scheduled jobs + open quotes"),
    metric("Clients", state.clients.length.toLocaleString(), `${state.clients.filter((client) => client.status === "Recurring").length} recurring`)
  ].join("");

  document.getElementById("openQuoteCount").textContent = `${openQuotes.length} open`;
  renderQuoteTable();
  renderRevenueChart();
  renderActivity();
}

function metric(label, value, note) {
  return `
    <article class="metric">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(String(value))}</strong>
      <small>${escapeHtml(note)}</small>
    </article>
  `;
}

function renderQuoteTable() {
  const body = document.getElementById("quoteTableBody");
  const quotes = [...state.quotes].slice(0, 20);
  if (!quotes.length) {
    body.innerHTML = `<tr><td colspan="6">No quotes saved yet.</td></tr>`;
    return;
  }
  body.innerHTML = quotes.map((quote) => `
    <tr>
      <td>
        <strong>${escapeHtml(quote.clientName)}</strong>
        <small>${escapeHtml(quote.phone || quote.email || quote.address || "")}</small>
      </td>
      <td>${escapeHtml(labels.serviceType[quote.serviceType] || quote.serviceType)}</td>
      <td>${currency(quote.low)} - ${currency(quote.high)}</td>
      <td>${statusBadge(quote.status)}</td>
      <td>${formatDate(quote.createdAt)}</td>
      <td>
        <div class="row-actions">
          ${quote.status === "Open" ? `<button class="text-button" data-action="won" data-id="${quote.id}">Book</button><button class="text-button" data-action="lost" data-id="${quote.id}">Lost</button>` : ""}
          <button class="text-button danger" data-action="delete" data-id="${quote.id}">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderRevenueChart() {
  const chart = document.getElementById("revenueChart");
  const months = lastMonths(6);
  const values = months.map((key) => {
    const total = state.jobs
      .filter((job) => job.status === "Paid" && monthKey(job.date) === key)
      .reduce((sum, job) => sum + cleanNumber(job.amount), 0);
    return { key, total };
  });
  const max = Math.max(...values.map((item) => item.total), 1);
  chart.innerHTML = values.map((item) => `
    <div class="bar-row">
      <span>${escapeHtml(shortMonth(item.key))}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, (item.total / max) * 100)}%"></div></div>
      <strong>${currency(item.total)}</strong>
    </div>
  `).join("");
}

function renderActivity() {
  const activity = [
    ...state.quotes.map((quote) => ({
      type: "Quote",
      title: `${quote.clientName} - ${labels.serviceType[quote.serviceType] || quote.serviceType}`,
      detail: `${currency(quote.recommended)} recommended`,
      date: quote.createdAt
    })),
    ...state.jobs.map((job) => ({
      type: "Job",
      title: `${clientName(job.clientId)} - ${job.service}`,
      detail: `${currency(job.amount)} ${job.status}`,
      date: job.createdAt || job.date
    })),
    ...state.flyers.map((flyer) => ({
      type: "Flyer",
      title: flyer.address,
      detail: flyer.status,
      date: flyer.createdAt
    })),
    ...state.clients.map((client) => ({
      type: "Client",
      title: client.name,
      detail: client.status,
      date: client.createdAt
    }))
  ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).slice(0, 8);

  document.getElementById("activityList").innerHTML = activity.length
    ? activity.map((item) => `
      <div class="activity-item">
        <strong>${escapeHtml(item.type)}: ${escapeHtml(item.title)}</strong>
        <span>${escapeHtml(item.detail)} - ${formatDate(item.date)}</span>
      </div>
    `).join("")
    : `<p>No activity yet.</p>`;
}

function renderFlyers() {
  const query = document.getElementById("flyerSearch")?.value.toLowerCase() || "";
  const flyers = state.flyers.filter((flyer) => searchable(flyer).includes(query));
  document.getElementById("flyerStats").innerHTML = [
    miniStat("Stops", state.flyers.length),
    miniStat("Interested", state.flyers.filter((item) => item.status === "Interested").length),
    miniStat("Follow-ups", state.flyers.filter((item) => item.status === "Follow up").length),
    miniStat("Booked", state.flyers.filter((item) => item.status === "Booked").length)
  ].join("");

  const body = document.getElementById("flyerTableBody");
  if (!flyers.length) {
    body.innerHTML = `<tr><td colspan="6">No flyer stops match this view.</td></tr>`;
    return;
  }

  body.innerHTML = flyers.map((flyer) => {
    const mapsUrl = flyer.lat && flyer.lng
      ? `https://www.google.com/maps?q=${encodeURIComponent(`${flyer.lat},${flyer.lng}`)}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(flyer.address)}`;
    return `
      <tr>
        <td><strong>${escapeHtml(flyer.address)}</strong><small>${escapeHtml(flyer.notes || "")}</small></td>
        <td>${escapeHtml(flyer.neighborhood || "")}</td>
        <td>${statusBadge(flyer.status)}</td>
        <td>${flyer.followUp ? formatDate(flyer.followUp) : ""}</td>
        <td>${formatDate(flyer.createdAt)}</td>
        <td>
          <div class="row-actions">
            <a class="text-button" href="${mapsUrl}" target="_blank" rel="noreferrer">Map</a>
            <button class="text-button" data-action="interest" data-id="${flyer.id}">Interested</button>
            <button class="text-button" data-action="booked" data-id="${flyer.id}">Booked</button>
            <button class="text-button danger" data-action="delete" data-id="${flyer.id}">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderClients() {
  const query = document.getElementById("clientSearch")?.value.toLowerCase() || "";
  const clients = state.clients.filter((client) => searchable(client).includes(query));
  document.getElementById("clientStats").innerHTML = [
    miniStat("Leads", state.clients.filter((client) => client.status === "Lead").length),
    miniStat("Active", state.clients.filter((client) => client.status === "Active").length),
    miniStat("Recurring", state.clients.filter((client) => client.status === "Recurring").length),
    miniStat("Past", state.clients.filter((client) => client.status === "Past").length)
  ].join("");

  const body = document.getElementById("clientTableBody");
  if (!clients.length) {
    body.innerHTML = `<tr><td colspan="6">No clients match this view.</td></tr>`;
    return;
  }

  body.innerHTML = clients.map((client) => {
    const revenue = state.jobs
      .filter((job) => job.clientId === client.id && job.status === "Paid")
      .reduce((sum, job) => sum + cleanNumber(job.amount), 0);
    return `
      <tr>
        <td>
          <strong>${escapeHtml(client.name)}</strong>
          <small>${escapeHtml(client.address || client.email || "")}</small>
        </td>
        <td>${statusBadge(client.status)}</td>
        <td>${escapeHtml(client.phone || "")}</td>
        <td>${escapeHtml(client.defaultService || "")}</td>
        <td>${currency(revenue)}</td>
        <td>
          <div class="row-actions">
            <button class="text-button" data-action="active" data-id="${client.id}">Active</button>
            <button class="text-button" data-action="recurring" data-id="${client.id}">Recurring</button>
            <button class="text-button danger" data-action="delete" data-id="${client.id}">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderJobs() {
  renderClientOptions();
  const query = document.getElementById("jobSearch")?.value.toLowerCase() || "";
  const jobs = state.jobs.filter((job) => `${searchable(job)} ${clientName(job.clientId).toLowerCase()}`.includes(query));
  document.getElementById("jobStats").innerHTML = [
    miniStat("Scheduled", state.jobs.filter((job) => job.status === "Scheduled").length),
    miniStat("Completed", state.jobs.filter((job) => job.status === "Completed").length),
    miniStat("Paid", state.jobs.filter((job) => job.status === "Paid").length),
    miniStat("Paid Total", currency(state.jobs.filter((job) => job.status === "Paid").reduce((sum, job) => sum + cleanNumber(job.amount), 0)))
  ].join("");

  const body = document.getElementById("jobTableBody");
  if (!jobs.length) {
    body.innerHTML = `<tr><td colspan="6">No jobs match this view.</td></tr>`;
    return;
  }

  body.innerHTML = [...jobs].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).map((job) => `
    <tr>
      <td>${formatDate(job.date)}</td>
      <td>${escapeHtml(clientName(job.clientId))}</td>
      <td>${escapeHtml(job.service)}</td>
      <td>${currency(job.amount)}</td>
      <td>${statusBadge(job.status)}</td>
      <td>
        <div class="row-actions">
          ${job.status === "Scheduled" ? `<button class="text-button" data-action="completed" data-id="${job.id}">Done</button>` : ""}
          ${job.status !== "Paid" ? `<button class="text-button" data-action="paid" data-id="${job.id}">Paid</button>` : ""}
          <button class="text-button danger" data-action="delete" data-id="${job.id}">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderClientOptions() {
  const select = document.getElementById("jobClientSelect");
  const selected = select.value;
  select.innerHTML = `<option value="">No saved client</option>` + state.clients.map((client) => `
    <option value="${client.id}">${escapeHtml(client.name)}</option>
  `).join("");
  select.value = state.clients.some((client) => client.id === selected) ? selected : "";
}

function miniStat(label, value) {
  return `
    <div class="mini-stat">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(String(value))}</strong>
    </div>
  `;
}

function statusBadge(status) {
  const normalized = String(status || "").toLowerCase();
  let tone = "gray";
  if (["paid", "booked", "won", "active", "recurring"].includes(normalized)) tone = "green";
  if (["open", "interested", "completed", "follow up"].includes(normalized)) tone = "teal";
  if (["scheduled", "flyer dropped", "lead"].includes(normalized)) tone = "gold";
  return `<span class="badge ${tone}">${escapeHtml(status || "Not set")}</span>`;
}

function clientName(clientId) {
  if (!clientId) return "No saved client";
  return state.clients.find((client) => client.id === clientId)?.name || "Deleted client";
}

function searchable(item) {
  return Object.values(item).join(" ").toLowerCase();
}

function cleanNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function stringValue(value) {
  return String(value || "").trim();
}

function roundToFive(value) {
  return Math.round(value / 5) * 5;
}

function currency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(cleanNumber(value));
}

function nowISO() {
  return new Date().toISOString();
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(date);
}

function monthKey(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return todayISO().slice(0, 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric"
  }).format(date);
}

function shortMonth(key) {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short"
  }).format(new Date(year, month - 1, 1));
}

function lastMonths(count) {
  const months = [];
  const cursor = new Date();
  cursor.setDate(1);
  for (let index = count - 1; index >= 0; index -= 1) {
    const item = new Date(cursor);
    item.setMonth(cursor.getMonth() - index);
    months.push(monthKey(item.toISOString()));
  }
  return months;
}

function uid() {
  return `vc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function downloadCsv(filename, rows) {
  const safeRows = rows.length ? rows : [{}];
  const keys = Array.from(new Set(safeRows.flatMap((row) => Object.keys(row))));
  const csv = [
    keys.join(","),
    ...rows.map((row) => keys.map((key) => csvCell(row[key])).join(","))
  ].join("\n");
  downloadFile(filename, csv, "text/csv");
}

function csvCell(value) {
  const normalized = Array.isArray(value) ? value.join("; ") : String(value ?? "");
  return `"${normalized.replaceAll('"', '""')}"`;
}

function downloadJson(filename, data) {
  downloadFile(filename, JSON.stringify(data, null, 2), "application/json");
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
  navigator.serviceWorker.register("service-worker.js").catch(() => {});
}
