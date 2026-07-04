const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRcG4vwMfzcXx-L1BubkjtLJbJZUcygBLJd_TNseTX-M0s9oK522gWuLf3_flyydwb6ySFgnlUozBSG/pub?output=csv";

const state = {
  longData: [],
  months: [],
  regions: [],
  categories: [],
  selectedRegions: [],
  selectedCategory: "All",
  selectedSubcategory: "All",
  crossRegion: null,
  trendGrain: "monthly",
  drillCategory: null,
  dateFrom: null,
  dateTo: null,
  categoryToSubcategories: new Map(),
};

const dom = {
  appState: document.getElementById("app-state"),
  dashboard: document.getElementById("dashboard"),
  dataStatus: document.getElementById("data-status"),
  dateFrom: document.getElementById("date-from"),
  dateTo: document.getElementById("date-to"),
  regionFilter: document.getElementById("region-filter"),
  categoryFilter: document.getElementById("category-filter"),
  subcategoryFilter: document.getElementById("subcategory-filter"),
  resetFilters: document.getElementById("reset-filters"),
  trendSegments: [...document.querySelectorAll(".segment")],
  kpiTotal: document.getElementById("kpi-total"),
  kpiRegion: document.getElementById("kpi-region"),
  kpiCategory: document.getElementById("kpi-category"),
  kpiTotalDetail: document.getElementById("kpi-total-detail"),
  kpiRegionDetail: document.getElementById("kpi-region-detail"),
  kpiCategoryDetail: document.getElementById("kpi-category-detail"),
  regionCrossfilterPill: document.getElementById("region-crossfilter-pill"),
  offenceBack: document.getElementById("offence-back"),
  offenceTitle: document.getElementById("offence-title"),
};

init();

async function init() {
  bindEvents();

  try {
    const rows = await fetchAndParseCsv();
    const { longData, months, regions, categories, categoryToSubcategories } = transformRows(rows);

    if (!longData.length) {
      throw new Error("The CSV loaded successfully but did not produce any usable rows.");
    }

    const rangeLabel = months.length
      ? `${months[0].label} to ${months[months.length - 1].label}`
      : "published sheet";

    state.longData = longData;
    state.months = months;
    state.regions = regions;
    state.categories = categories;
    state.categoryToSubcategories = categoryToSubcategories;
    state.dateFrom = months[0]?.key ?? null;
    state.dateTo = months[months.length - 1]?.key ?? null;

    populateFilterOptions();
    updateSubcategoryOptions();
    renderDashboard();
    showDashboard();
    dom.dataStatus.textContent = `Loaded ${formatNumber(longData.length)} monthly records across ${rangeLabel}`;
  } catch (error) {
    showError(error);
  }
}

function bindEvents() {
  dom.dateFrom.addEventListener("change", () => {
    state.dateFrom = dom.dateFrom.value;
    if (state.dateFrom > state.dateTo) {
      state.dateTo = state.dateFrom;
      dom.dateTo.value = state.dateTo;
    }
    renderDashboard();
  });

  dom.dateTo.addEventListener("change", () => {
    state.dateTo = dom.dateTo.value;
    if (state.dateTo < state.dateFrom) {
      state.dateFrom = state.dateTo;
      dom.dateFrom.value = state.dateFrom;
    }
    renderDashboard();
  });

  dom.regionFilter.addEventListener("change", () => {
    state.selectedRegions = [...dom.regionFilter.selectedOptions].map((option) => option.value);
    renderDashboard();
  });

  dom.categoryFilter.addEventListener("change", () => {
    state.selectedCategory = dom.categoryFilter.value;
    state.selectedSubcategory = "All";
    state.drillCategory = null;
    updateSubcategoryOptions();
    renderDashboard();
  });

  dom.subcategoryFilter.addEventListener("change", () => {
    state.selectedSubcategory = dom.subcategoryFilter.value;
    renderDashboard();
  });

  dom.resetFilters.addEventListener("click", () => {
    state.selectedRegions = [];
    state.selectedCategory = "All";
    state.selectedSubcategory = "All";
    state.crossRegion = null;
    state.drillCategory = null;
    state.trendGrain = "monthly";
    state.dateFrom = state.months[0]?.key ?? null;
    state.dateTo = state.months[state.months.length - 1]?.key ?? null;
    populateFilterOptions();
    updateSubcategoryOptions();
    syncTrendButtons();
    renderDashboard();
  });

  dom.trendSegments.forEach((button) => {
    button.addEventListener("click", () => {
      state.trendGrain = button.dataset.grain;
      syncTrendButtons();
      renderDashboard();
    });
  });

  dom.offenceBack.addEventListener("click", () => {
    state.drillCategory = null;
    renderDashboard();
  });
}

async function fetchAndParseCsv() {
  const response = await fetch(CSV_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`The CSV request failed with status ${response.status}.`);
  }

  const csvText = await response.text();
  const parsed = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
    transformHeader: (header) => header.trim(),
  });

  if (parsed.errors?.length && !parsed.data?.length) {
    throw new Error("The CSV could not be parsed.");
  }

  return parsed.data;
}

function transformRows(rows) {
  const longData = [];
  const monthHeaders = [];

  if (!rows.length) {
    return { longData, months: [], regions: [], categories: [] };
  }

  const firstRowKeys = Object.keys(rows[0]);
  const dimensionKeys = firstRowKeys.slice(0, 3);
  const dateColumns = firstRowKeys.slice(3).filter((key) => parseMonthLabel(key));

  for (const column of dateColumns) {
    const parsedMonth = parseMonthLabel(column);
    if (parsedMonth) {
      monthHeaders.push({
        key: formatMonthKey(parsedMonth),
        sourceKey: column,
        date: parsedMonth,
        label: formatMonth(parsedMonth),
      });
    }
  }

  const categoryToSubcategories = new Map();

  for (const row of rows) {
    const region = normalizeText(row[dimensionKeys[0]]);
    const category = normalizeText(row[dimensionKeys[1]]);
    const subcategory = normalizeText(row[dimensionKeys[2]]) || "Unspecified";

    if (!region || !category) {
      continue;
    }

    if (!categoryToSubcategories.has(category)) {
      categoryToSubcategories.set(category, new Set());
    }
    categoryToSubcategories.get(category).add(subcategory);

    for (const month of monthHeaders) {
      const rawValue = row[month.sourceKey];
      const count = parseCount(rawValue);

      longData.push({
        region,
        category,
        subcategory,
        date: month.date,
        monthKey: month.key,
        incidentCount: count,
      });
    }
  }

  const regions = [...new Set(longData.map((item) => item.region))].sort();
  const categories = [...new Set(longData.map((item) => item.category))].sort();

  return {
    longData,
    months: monthHeaders,
    regions,
    categories,
    categoryToSubcategories,
  };
}

function populateFilterOptions() {
  dom.dateFrom.innerHTML = state.months.map((month) => optionHtml(month.key, month.label, month.key === state.dateFrom)).join("");
  dom.dateTo.innerHTML = state.months.map((month) => optionHtml(month.key, month.label, month.key === state.dateTo)).join("");
  dom.regionFilter.innerHTML = state.regions.map((region) => optionHtml(region, region, state.selectedRegions.includes(region))).join("");
  dom.categoryFilter.innerHTML = [optionHtml("All", "All categories", state.selectedCategory === "All")]
    .concat(state.categories.map((category) => optionHtml(category, category, state.selectedCategory === category)))
    .join("");
}

function updateSubcategoryOptions() {
  const subcategories = state.selectedCategory === "All"
    ? [...new Set(state.longData.map((item) => item.subcategory))].sort()
    : [...(state.categoryToSubcategories.get(state.selectedCategory) || new Set())].sort();

  if (!subcategories.includes(state.selectedSubcategory)) {
    state.selectedSubcategory = "All";
  }

  dom.subcategoryFilter.innerHTML = [optionHtml("All", "All subcategories", state.selectedSubcategory === "All")]
    .concat(subcategories.map((subcategory) => optionHtml(subcategory, subcategory, state.selectedSubcategory === subcategory)))
    .join("");
}

function renderDashboard() {
  const filtered = getFilteredData();
  const dataForRegionChart = getFilteredData({ ignoreCrossRegion: true });

  updateKpis(filtered);
  renderRegionChart(dataForRegionChart);
  renderTrendChart(filtered);
  renderOffenceChart(filtered);
  updateCrossfilterPill();
}

function getFilteredData(options = {}) {
  const { ignoreCrossRegion = false } = options;
  return state.longData.filter((item) => {
    const withinDate = (!state.dateFrom || item.monthKey >= state.dateFrom) && (!state.dateTo || item.monthKey <= state.dateTo);
    const withinRegions = !state.selectedRegions.length || state.selectedRegions.includes(item.region);
    const withinCategory = state.selectedCategory === "All" || item.category === state.selectedCategory;
    const withinSubcategory = state.selectedSubcategory === "All" || item.subcategory === state.selectedSubcategory;
    const withinCrossRegion = ignoreCrossRegion || !state.crossRegion || item.region === state.crossRegion;
    return withinDate && withinRegions && withinCategory && withinSubcategory && withinCrossRegion;
  });
}

function renderRegionChart(data) {
  const totals = aggregateBy(data, (item) => item.region);
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  const regions = sorted.map(([region]) => region).reverse();
  const counts = sorted.map(([, count]) => count).reverse();
  const hoverText = regions.map((region) => {
    const topOffences = topN(
      aggregateBy(data.filter((item) => item.region === region), (item) => item.category),
      3
    ).map(([name, count]) => `${name} (${formatNumber(count)})`);
    return `${region}<br>Top offences: ${topOffences.join(", ") || "No offences"}`;
  });

  Plotly.react("region-chart", [{
    type: "bar",
    orientation: "h",
    x: counts,
    y: regions,
    marker: {
      color: regions.map((region) => region === state.crossRegion ? "#163fb8" : "#2762ff"),
      line: { color: "#d9e2ee", width: 1 },
    },
    customdata: regions,
    hovertemplate: "%{text}<extra></extra>",
    text: hoverText,
  }], chartLayout({ margin: { l: 180, r: 24, t: 10, b: 44 }, xaxisTitle: "Incidents" }), { responsive: true, displayModeBar: false });

  const regionChart = document.getElementById("region-chart");
  regionChart.removeAllListeners?.("plotly_click");
  regionChart.on("plotly_click", (event) => {
    const region = event.points?.[0]?.customdata;
    state.crossRegion = state.crossRegion === region ? null : region;
    renderDashboard();
  });
}

function renderTrendChart(data) {
  const buckets = new Map();

  for (const item of data) {
    const key = state.trendGrain === "yearly" ? String(item.date.getFullYear()) : item.monthKey;
    if (!buckets.has(key)) {
      buckets.set(key, { label: state.trendGrain === "yearly" ? key : formatMonth(item.date), count: 0, sortDate: new Date(item.date) });
    }
    buckets.get(key).count += item.incidentCount;
  }

  const points = [...buckets.entries()]
    .sort((a, b) => a[1].sortDate - b[1].sortDate)
    .map(([, value]) => value);

  Plotly.react("trend-chart", [{
    type: "scatter",
    mode: "lines+markers",
    x: points.map((point) => point.label),
    y: points.map((point) => point.count),
    line: { color: "#2762ff", width: 3, shape: "spline", smoothing: 0.35 },
    marker: { color: "#163fb8", size: 6 },
    hovertemplate: "%{x}<br>Incidents: %{y:,}<extra></extra>",
  }], chartLayout({ margin: { l: 60, r: 20, t: 10, b: 70 }, xaxisTitle: state.trendGrain === "yearly" ? "Year" : "Month", yaxisTitle: "Incidents" }), { responsive: true, displayModeBar: false });
}

function renderOffenceChart(data) {
  const drillCategory = state.drillCategory;
  const title = drillCategory ? `Subcategory split for ${drillCategory}` : "Totals by offence category";
  dom.offenceTitle.textContent = title;
  dom.offenceBack.classList.toggle("hidden", !drillCategory);

  if (drillCategory) {
    const subcategoryData = aggregateBy(data.filter((item) => item.category === drillCategory), (item) => item.subcategory);
    const entries = [...subcategoryData.entries()].sort((a, b) => b[1] - a[1]);
    Plotly.react("offence-chart", [{
      type: "bar",
      x: entries.map(([name]) => name),
      y: entries.map(([, count]) => count),
      marker: { color: "#2762ff" },
      hovertemplate: "%{x}<br>Incidents: %{y:,}<extra></extra>",
    }], chartLayout({ margin: { l: 50, r: 20, t: 10, b: 140 }, yaxisTitle: "Incidents" }), { responsive: true, displayModeBar: false });
    return;
  }

  const categoryData = aggregateBy(data, (item) => item.category);
  const entries = [...categoryData.entries()].sort((a, b) => b[1] - a[1]);
  Plotly.react("offence-chart", [{
    type: "treemap",
    labels: entries.map(([name]) => name),
    parents: entries.map(() => "All Offences"),
    values: entries.map(([, count]) => count),
    branchvalues: "total",
    marker: { colors: entries.map(([, count], index) => index % 2 === 0 ? "#2762ff" : "#7da3ff") },
    textinfo: "label+value",
    hovertemplate: "%{label}<br>Incidents: %{value:,}<extra></extra>",
  }], chartLayout({ margin: { l: 10, r: 10, t: 10, b: 10 } }), { responsive: true, displayModeBar: false });

  const offenceChart = document.getElementById("offence-chart");
  offenceChart.removeAllListeners?.("plotly_click");
  offenceChart.on("plotly_click", (event) => {
    const category = event.points?.[0]?.label;
    if (!category || category === "All Offences") {
      return;
    }
    state.drillCategory = category;
    renderDashboard();
  });
}

function updateKpis(data) {
  const totalIncidents = data.reduce((sum, item) => sum + item.incidentCount, 0);
  const topRegion = topN(aggregateBy(data, (item) => item.region), 1)[0];
  const topCategory = topN(aggregateBy(data, (item) => item.category), 1)[0];

  dom.kpiTotal.textContent = formatNumber(totalIncidents);
  dom.kpiRegion.textContent = topRegion?.[0] ?? "-";
  dom.kpiCategory.textContent = topCategory?.[0] ?? "-";
  dom.kpiTotalDetail.textContent = `${formatNumber(data.length)} monthly records in scope`;
  dom.kpiRegionDetail.textContent = topRegion ? `${formatNumber(topRegion[1])} incidents` : "No data in scope";
  dom.kpiCategoryDetail.textContent = topCategory ? `${formatNumber(topCategory[1])} incidents` : "No data in scope";
}

function updateCrossfilterPill() {
  if (!state.crossRegion) {
    dom.regionCrossfilterPill.classList.add("hidden");
    dom.regionCrossfilterPill.textContent = "";
    return;
  }

  dom.regionCrossfilterPill.textContent = `Region focus: ${state.crossRegion}`;
  dom.regionCrossfilterPill.classList.remove("hidden");
}

function showDashboard() {
  dom.appState.classList.add("hidden");
  dom.dashboard.classList.remove("hidden");
}

function showError(error) {
  dom.appState.className = "state-card error";
  dom.appState.innerHTML = `
    <div>
      <h2>Unable to load dashboard data</h2>
      <p>${escapeHtml(error.message || "The published CSV could not be loaded right now.")}</p>
      <p>Check the Google Sheet publication settings or replace the CSV URL in <code>script.js</code>.</p>
    </div>
  `;
  dom.dataStatus.textContent = "Data load failed";
}

function aggregateBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    map.set(key, (map.get(key) || 0) + item.incidentCount);
  }
  return map;
}

function topN(map, count) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, count);
}

function chartLayout(overrides = {}) {
  return {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: "Inter, sans-serif", color: "#142033" },
    margin: { l: 50, r: 20, t: 20, b: 50 },
    xaxis: {
      gridcolor: "#e5ebf3",
      zerolinecolor: "#e5ebf3",
      title: { text: overrides.xaxisTitle || "" },
      tickangle: overrides.tickangle,
      automargin: true,
    },
    yaxis: {
      gridcolor: "#e5ebf3",
      zerolinecolor: "#e5ebf3",
      title: { text: overrides.yaxisTitle || "" },
      automargin: true,
    },
    ...overrides,
  };
}

function parseMonthLabel(value) {
  const text = normalizeText(value);
  const match = text.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (!match) {
    return null;
  }

  const monthIndex = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(match[1]);
  if (monthIndex < 0) {
    return null;
  }

  return new Date(Number(match[2]), monthIndex, 1);
}

function parseCount(value) {
  if (value === null || value === undefined) {
    return 0;
  }
  const text = String(value).trim().replace(/,/g, "");
  if (!text) {
    return 0;
  }
  const parsed = Number.parseInt(text, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function formatMonth(date) {
  return date.toLocaleDateString("en-AU", { month: "short", year: "numeric" });
}

function formatMonthKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-AU").format(value || 0);
}

function optionHtml(value, label, selected) {
  return `<option value="${escapeHtml(value)}" ${selected ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function syncTrendButtons() {
  dom.trendSegments.forEach((button) => {
    button.classList.toggle("active", button.dataset.grain === state.trendGrain);
  });
}
