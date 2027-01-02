import { createClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import {
  bookingRowClass,
  bookingsForStatus,
  filterBookings,
  formatDateTime,
  formatTime,
  malaysiaDateLabel,
  malaysiaDateValue,
  malaysiaMonthYear,
  malaysiaTodayBounds,
  millisecondsUntilMalaysiaMidnight,
  normalizeBooking,
  readableError,
} from "./lib.js?v=1.4.1";

const SUPABASE_URL = "https://wpssewipanzmsygmhior.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_b8ZgFXg5fheb5WV-nIe5MQ_ZKRpquAt";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 5 } },
});

const LIVE_REFRESH_DELAY = 900;
const OFFLINE_REFRESH_DELAY = 60000;
const STAFF_STATUS_ORDER = ["READY", "NEW", "DONE"];
const ADMIN_STATUS_ORDER = ["NEW", "READY", "DONE", "CANCEL"];

const state = {
  activeView: "booking",
  procedures: [],
  selectedProcedureIds: new Set(),
  bookings: [],
  activeFilter: "All",
  searchQuery: "",
  pendingRequestId: null,
  listLoaded: false,
  listDay: "",
  listRequestId: 0,
  realtimeChannel: null,
  realtimeStatus: "connecting",
  realtimeStarting: false,
  apiStatus: "unknown",
  catalogLoaded: false,
  fallbackTimer: null,
  refreshTimer: null,
  pendingRefreshes: new Set(),
  midnightTimer: null,
  adminBookings: [],
  adminProcedures: [],
  adminSession: null,
  adminVerified: false,
  adminLoaded: false,
  adminSummary: { total: 0, new_count: 0, ready_count: 0, done_count: 0, cancel_count: 0 },
  adminSearchQuery: "",
  adminSourceFilter: "All",
  adminDateMode: "today",
  adminSelectedDate: malaysiaDateValue(),
  adminPage: 1,
  adminPageSize: 100,
  adminFilteredCount: 0,
  adminRequestId: 0,
  adminPageContext: "",
  adminQueryTimer: null,
  bulkSaving: false,
  pendingDeleteId: null,
  pendingCancellation: null,
  cancellationSaving: false,
  cancellationRequests: [],
  cancellationRequestId: 0,
  reviewingCancellationIds: new Set(),
  adminSection: "bookings",
  statsMonth: malaysiaMonthYear(new Date()).month,
  statsYear: malaysiaMonthYear(new Date()).year,
  statsData: null,
  statsLoadedKey: "",
  statsLoadingKey: "",
  statsVersion: 0,
  statsYearsRequest: null,
  statsRequestId: 0,
};

const elements = {
  views: document.querySelectorAll(".view"),
  viewButtons: document.querySelectorAll("[data-view]"),
  navLinks: document.querySelectorAll(".nav-link"),
  form: document.querySelector("#booking-form"),
  submitButton: document.querySelector("#submit-button"),
  procedureSearch: document.querySelector("#procedure-search"),
  procedureOptions: document.querySelector("#procedure-options"),
  selectedProcedures: document.querySelector("#selected-procedures"),
  notes: document.querySelector("#notes"),
  notesCount: document.querySelector("#notes-count"),
  todayDate: document.querySelector("#today-date"),
  listDateDescription: document.querySelector("#list-date-description"),
  listLoading: document.querySelector("#list-loading"),
  listError: document.querySelector("#list-error"),
  emptyState: document.querySelector("#empty-state"),
  noResultsState: document.querySelector("#no-results-state"),
  bookingResults: document.querySelector("#booking-results"),
  staffGroupTemplate: document.querySelector("#staff-booking-group-template"),
  bookingSearch: document.querySelector("#booking-search"),
  filterButtons: document.querySelectorAll("[data-filter]"),
  refreshButton: document.querySelector("#refresh-button"),
  connectionPill: document.querySelector("#connection-pill"),
  connectionLabel: document.querySelector("#connection-label"),
  lastUpdated: document.querySelector("#last-updated"),
  totalCount: document.querySelector("#total-count"),
  clinicCount: document.querySelector("#clinic-count"),
  wardCount: document.querySelector("#ward-count"),
  navCount: document.querySelector("#nav-count"),
  toastRegion: document.querySelector("#toast-region"),
  adminEntry: document.querySelector(".admin-entry"),
  adminLoginPanel: document.querySelector("#admin-login-panel"),
  adminLoginForm: document.querySelector("#admin-login-form"),
  adminEmail: document.querySelector("#admin-email"),
  adminPassword: document.querySelector("#admin-password"),
  togglePassword: document.querySelector("#toggle-password"),
  adminLoginButton: document.querySelector("#admin-login-button"),
  adminLoginError: document.querySelector("#admin-login-error"),
  adminDashboard: document.querySelector("#admin-dashboard"),
  adminAccountEmail: document.querySelector("#admin-account-email"),
  adminLogout: document.querySelector("#admin-logout"),
  adminSearch: document.querySelector("#admin-search"),
  adminSourceFilter: document.querySelector("#admin-source-filter"),
  adminDateMode: document.querySelector("#admin-date-mode"),
  adminDatePicker: document.querySelector("#admin-date-picker"),
  adminDateFilter: document.querySelector("#admin-date-filter"),
  adminRefresh: document.querySelector("#admin-refresh"),
  adminLoading: document.querySelector("#admin-loading"),
  adminError: document.querySelector("#admin-error"),
  adminEmpty: document.querySelector("#admin-empty"),
  adminNoResults: document.querySelector("#admin-no-results"),
  adminResults: document.querySelector("#admin-results"),
  adminGroupsRoot: document.querySelector("#admin-booking-groups"),
  adminGroupTemplate: document.querySelector("#admin-booking-group-template"),
  adminPagePrevious: document.querySelector("#admin-page-previous"),
  adminPageNext: document.querySelector("#admin-page-next"),
  adminPageInfo: document.querySelector("#admin-page-info"),
  adminLastUpdated: document.querySelector("#admin-last-updated"),
  adminTotalCount: document.querySelector("#admin-total-count"),
  adminNewCount: document.querySelector("#admin-new-count"),
  adminReadyCount: document.querySelector("#admin-ready-count"),
  adminDoneCount: document.querySelector("#admin-done-count"),
  adminCancelCount: document.querySelector("#admin-cancel-count"),
  adminCancellations: document.querySelector("#admin-cancellations"),
  adminCancellationList: document.querySelector("#admin-cancellation-list"),
  cancellationAnnouncement: document.querySelector("#cancellation-announcement"),
  cancellationDialog: document.querySelector("#cancellation-dialog"),
  cancellationForm: document.querySelector("#cancellation-form"),
  cancellationTitle: document.querySelector("#cancellation-dialog-title"),
  cancellationCopy: document.querySelector("#cancellation-dialog-copy"),
  cancellationReasonField: document.querySelector("#cancellation-reason-field"),
  cancellationReason: document.querySelector("#cancellation-reason"),
  cancellationError: document.querySelector("#cancellation-dialog-error"),
  cancellationBack: document.querySelector("#cancellation-back"),
  cancellationConfirm: document.querySelector("#cancellation-confirm"),
  deleteDialog: document.querySelector("#delete-dialog"),
  deleteDialogCopy: document.querySelector("#delete-dialog-copy"),
  confirmDelete: document.querySelector("#confirm-delete"),
  adminBookingsTab: document.querySelector("#admin-bookings-tab"),
  adminStatsTab: document.querySelector("#admin-stats-tab"),
  adminBookingsPanel: document.querySelector("#admin-bookings-panel"),
  adminStatsPanel: document.querySelector("#admin-stats-panel"),
  statsMonth: document.querySelector("#stats-month"),
  statsYear: document.querySelector("#stats-year"),
  statsPeriodLabel: document.querySelector("#stats-period-label"),
  statsPrint: document.querySelector("#stats-print"),
  printReport: document.querySelector("#monthly-print-report"),
  statsTotal: document.querySelector("#stats-total"),
  statsClinic: document.querySelector("#stats-clinic"),
  statsWard: document.querySelector("#stats-ward"),
  statsClinicPercent: document.querySelector("#stats-clinic-percent"),
  statsWardPercent: document.querySelector("#stats-ward-percent"),
  statsEmpty: document.querySelector("#stats-empty"),
  statsContent: document.querySelector("#stats-content"),
  subspecialtyStatsBody: document.querySelector("#subspecialty-stats-body"),
  procedureStatsList: document.querySelector("#procedure-stats-list"),
};

const matchingCount = document.querySelector("#matching-count");
const readyJump = document.querySelector("#ready-jump");
const readyPlain = document.querySelector("#ready-plain");
const staffFeedback = createSummaryFeedback("staff", elements.lastUpdated);
const adminFeedback = createSummaryFeedback("admin", elements.adminLastUpdated);

// Keep the last successful snapshot separate from the in-flight request.
function createSummaryFeedback(view, time) {
  const root = document.querySelector("#" + view + "-overview");
  const status = root.querySelector(".overview-status");
  const retry = root.querySelector(".overview-retry");
  const counts = root.querySelectorAll("strong");
  let confirmed = null;
  let warning = "";

  function setPhase(phase, previous = false) {
    const loading = phase === "loading";
    root.dataset.phase = phase;
    root.setAttribute("aria-busy", String(loading));
    time.parentElement.hidden = !confirmed || (loading && !warning);
    retry.hidden = !warning;
    retry.disabled = loading;
    if (loading || !confirmed) counts.forEach(count => { count.textContent = "—"; });
    if (confirmed && phase === "failed") {
      counts.forEach((count, index) => { count.textContent = confirmed.counts[index]; });
      time.textContent = previous ? formatDateTime(confirmed.at) : formatTime(confirmed.at);
    }
    status.textContent = warning || (loading ? "Loading…" : "");
  }

  return {
    retry,
    get isConfirmed() { return root.dataset.phase === "confirmed"; },
    loading: () => setPhase("loading"),
    failed(previous) {
      warning = previous ? "Refresh failed · Previous results" : "Refresh failed";
      setPhase("failed", previous);
    },
    reset() {
      confirmed = null;
      warning = "";
      time.textContent = "";
      setPhase("loading");
    },
    confirm() {
      warning = "";
      const at = new Date();
      confirmed = { counts: Array.from(counts, count => count.textContent), at };
      time.dateTime = at.toISOString();
      time.textContent = formatTime(at);
      setPhase("confirmed");
    },
  };
}

const staffGroups = createStatusGroups(elements.bookingResults, elements.staffGroupTemplate, STAFF_STATUS_ORDER);
const adminGroups = createStatusGroups(elements.adminGroupsRoot, elements.adminGroupTemplate, ADMIN_STATUS_ORDER);

function createStatusGroups(container, template, order) {
  const groups = new Map();
  for (const status of order) {
    const collapsible = status === "DONE" || status === "CANCEL";
    const section = document.createElement(collapsible ? "details" : "section");
    section.className = `booking-status-group group-${status.toLowerCase()}`;
    section.dataset.status = status;
    if (collapsible) section.open = true;

    const heading = document.createElement(collapsible ? "summary" : "h2");
    heading.className = "booking-status-heading";
    if (status === "READY" && template === elements.staffGroupTemplate) heading.tabIndex = -1;
    const title = document.createElement("span");
    title.className = "booking-status-title";
    title.textContent = status;
    const count = document.createElement("span");
    count.className = "booking-status-count";
    count.textContent = "0";
    count.setAttribute("aria-label", "0 bookings displayed");
    heading.append(title, count);

    const content = document.createElement("div");
    content.append(template.content.cloneNode(true));
    const body = content.querySelector("tbody");
    const cards = content.querySelector(".booking-cards");
    const empty = document.createElement("p");
    empty.className = "booking-status-empty";
    empty.textContent = `No ${status.toLowerCase()} bookings` + (template === elements.adminGroupTemplate ? " on this page" : "");
    section.append(heading, content, empty);
    container.append(section);
    const group = { section, heading, count, content, body, cards, empty };
    groups.set(status, group);
    const toolbar = content.querySelector(".bulk-toolbar");
    if (toolbar) bindBulkGroup(group, status, toolbar);
    setGroupCount(group, 0);
  }
  return groups;
}

function setGroupCount(group, count) {
  const scope = group.bulk ? " on this page" : "";
  group.count.textContent = count + scope;
  group.count.setAttribute("aria-label", count + (count === 1 ? " booking" : " bookings") + scope);
  group.content.hidden = count === 0;
  group.empty.hidden = count !== 0;
  if (group.bulk) updateBulkControls(group);
}

function setView(viewName, updateHistory = true, loadList = true) {
  const resolved = ["booking", "list", "admin"].includes(viewName) ? viewName : "booking";
  state.activeView = resolved;
  elements.views.forEach((view) => {
    const active = view.id === `${resolved}-view`;
    view.classList.toggle("active", active);
    view.hidden = !active;
  });
  elements.navLinks.forEach((button) => {
    button.classList.toggle("active", button.dataset.view === resolved);
  });
  elements.adminEntry.classList.toggle("active", resolved === "admin");
  if (updateHistory) history.replaceState(null, "", `#${resolved}`);
  elements.navCount.hidden = resolved !== "list" || state.bookings.length === 0;
  if (resolved === "list" && loadList) {
    if (!state.listLoaded) showListState("loading");
    scheduleLiveRefresh("staff");
  }
  if (resolved === "admin") prepareAdminView();
  updateConnection();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateConnection() {
  const status = !navigator.onLine || state.apiStatus === "offline" ? "offline"
    : state.realtimeStatus === "online" ? "online"
    : state.realtimeStatus === "connecting" ? "connecting"
    : state.apiStatus === "online" ? "fallback" : "offline";
  elements.connectionPill.classList.toggle("online", status === "online");
  elements.connectionPill.classList.toggle("offline", status === "offline");
  elements.connectionLabel.textContent =
    status === "online" ? "Live" : status === "offline" ? "Offline"
      : status === "fallback" ? "Auto refresh" : "Connecting";
  elements.connectionPill.title = status === "fallback"
    ? "Realtime unavailable. Open booking lists refresh every 60 seconds."
    : status === "offline" ? "Connection unavailable. Trying to reconnect." : "";
  scheduleConnectionFallback();
}

function recordApiStatus(available) {
  state.apiStatus = available ? "online" : "offline";
  updateConnection();
}

function scheduleConnectionFallback() {
  const needsRecovery = state.realtimeStatus !== "online" || state.apiStatus === "offline";
  if (!needsRecovery || document.hidden || !navigator.onLine) {
    window.clearTimeout(state.fallbackTimer);
    state.fallbackTimer = null;
    return;
  }
  if (state.fallbackTimer !== null) return;
  state.fallbackTimer = window.setTimeout(() => {
    state.fallbackTimer = null;
    if (document.hidden || !navigator.onLine) return;
    if (state.realtimeStatus !== "online") void startRealtime();
    if (!state.catalogLoaded || (state.apiStatus === "offline"
      && state.activeView !== "list" && !state.adminVerified)) {
      void loadProcedureCatalog().catch(() => {});
    }
    if (state.activeView === "list") scheduleLiveRefresh("staff");
    if (state.adminVerified && state.activeView === "admin") {
      state.statsVersion += 1;
      scheduleLiveRefresh("admin", "cancellations");
    }
    scheduleConnectionFallback();
  }, OFFLINE_REFRESH_DELAY);
}

async function loadProcedureCatalog() {
  const { data, error } = await supabase.rpc("procedure_catalog");
  if (error) {
    recordApiStatus(false);
    throw error;
  }
  state.catalogLoaded = true;
  recordApiStatus(true);
  state.procedures = data ?? [];
  renderProcedureOptions();
}

function renderProcedureOptions() {
  const query = elements.procedureSearch.value.trim().toLowerCase();
  const matches = state.procedures.filter((procedure) => procedure.name.toLowerCase().includes(query));
  elements.procedureOptions.replaceChildren();

  if (!matches.length) {
    const empty = document.createElement("div");
    empty.className = "option-empty";
    empty.textContent = "No procedures found";
    elements.procedureOptions.append(empty);
    return;
  }

  matches.forEach((procedure) => {
    const selected = state.selectedProcedureIds.has(procedure.id);
    const option = document.createElement("button");
    option.type = "button";
    option.className = "procedure-option";
    option.dataset.id = procedure.id;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(selected));

    const name = document.createElement("span");
    name.textContent = procedure.name;
    const check = document.createElement("span");
    check.className = "option-check";
    check.textContent = selected ? "✓" : "";
    option.append(name, check);
    option.addEventListener("click", () => toggleProcedure(procedure.id));
    elements.procedureOptions.append(option);
  });
}

function renderSelectedProcedures() {
  elements.selectedProcedures.replaceChildren();
  state.procedures
    .filter((procedure) => state.selectedProcedureIds.has(procedure.id))
    .forEach((procedure) => {
      const chip = document.createElement("span");
      chip.className = "selected-chip";
      const text = document.createElement("span");
      text.textContent = procedure.name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${procedure.name}`);
      remove.textContent = "×";
      remove.addEventListener("click", () => toggleProcedure(procedure.id));
      chip.append(text, remove);
      elements.selectedProcedures.append(chip);
    });
}

function toggleProcedure(id) {
  if (state.selectedProcedureIds.has(id)) state.selectedProcedureIds.delete(id);
  else state.selectedProcedureIds.add(id);
  renderSelectedProcedures();
  renderProcedureOptions();
  clearFieldError("procedures");
  elements.procedureSearch.focus();
}

function openProcedureOptions() {
  elements.procedureOptions.hidden = false;
  elements.procedureSearch.setAttribute("aria-expanded", "true");
  renderProcedureOptions();
}

function closeProcedureOptions() {
  elements.procedureOptions.hidden = true;
  elements.procedureSearch.setAttribute("aria-expanded", "false");
}

function fieldContainer(name) {
  const error = document.querySelector(`[data-error-for="${name}"]`);
  return error?.closest(".field");
}

function setFieldError(name, message) {
  const error = document.querySelector(`[data-error-for="${name}"]`);
  if (!error) return;
  error.textContent = message;
  fieldContainer(name)?.classList.add("invalid");
}

function clearFieldError(name) {
  const error = document.querySelector(`[data-error-for="${name}"]`);
  if (!error) return;
  error.textContent = "";
  fieldContainer(name)?.classList.remove("invalid");
}

function validateForm(formData) {
  document.querySelectorAll(".field-error").forEach((error) => {
    error.textContent = "";
    error.closest(".field")?.classList.remove("invalid");
  });

  const errors = [];
  const required = [
    ["doctor", formData.doctor, "Enter the doctor's name."],
    ["patientName", formData.patientName, "Enter the patient's name."],
    ["subspecialty", formData.subspecialty, "Select a subspecialty."],
    ["patientSource", formData.patientSource, "Select Clinic or Ward."],
  ];
  required.forEach(([name, value, message]) => {
    if (!value) {
      setFieldError(name, message);
      errors.push(name);
    }
  });
  if (!formData.procedureIds.length) {
    setFieldError("procedures", "Select at least one procedure.");
    errors.push("procedures");
  }
  if (!formData.affectedRegions.length) {
    setFieldError("affectedRegions", "Select at least one affected region.");
    errors.push("affectedRegions");
  }
  return errors;
}

function collectFormData() {
  const formData = new FormData(elements.form);
  return {
    doctor: String(formData.get("doctor") ?? "").trim(),
    patientName: String(formData.get("patientName") ?? "").trim(),
    subspecialty: String(formData.get("subspecialty") ?? ""),
    patientSource: String(formData.get("patientSource") ?? ""),
    procedureIds: [...state.selectedProcedureIds],
    affectedRegions: formData.getAll("affectedRegion").map(String),
    notes: String(formData.get("notes") ?? "").trim(),
  };
}

async function submitBooking(event) {
  event.preventDefault();
  const formData = collectFormData();
  const errors = validateForm(formData);
  if (errors.length) {
    fieldContainer(errors[0])?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  state.pendingRequestId ||= crypto.randomUUID();
  setSubmitting(true);
  const { error } = await supabase.rpc("create_booking", {
    p_request_id: state.pendingRequestId,
    p_doctor: formData.doctor,
    p_patient_name: formData.patientName,
    p_subspecialty: formData.subspecialty,
    p_procedure_ids: formData.procedureIds,
    p_affected_regions: formData.affectedRegions,
    p_patient_source: formData.patientSource,
    p_notes: formData.notes,
  });

  if (error) {
    setSubmitting(false);
    showToast("Booking not submitted", readableError(error), "error");
    return;
  }

  state.pendingRequestId = null;
  recordApiStatus(true);
  elements.form.reset();
  state.selectedProcedureIds.clear();
  renderSelectedProcedures();
  renderProcedureOptions();
  elements.notesCount.textContent = "0";
  setSubmitting(false);
  showToast("Booking submitted", "The new booking has been recorded with NEW status.");
  setView("list", true, false);
  handleBookingChange();
  await loadProcedureCatalog().catch((error) => console.warn("Unable to refresh procedures", error.message));
}

function setSubmitting(isSubmitting) {
  elements.submitButton.disabled = isSubmitting;
  elements.submitButton.classList.toggle("loading", isSubmitting);
  elements.submitButton.setAttribute("aria-busy", String(isSubmitting));
}

async function fetchBookings({ silent = false } = {}) {
  const requestId = ++state.listRequestId;
  elements.refreshButton.classList.add("loading");
  staffFeedback.loading();
  renderFilterSummary();
  if (!silent && !state.listLoaded) showListState("loading");

  const columns = [
    "id",
    "booked_at",
    "doctor",
    "patient_name",
    "subspecialty",
    "affected_regions",
    "patient_source",
    "notes",
    "status",
    "ready_at",
    "cancellation_requested",
    "revision",
    "booking_procedures(procedure_id,procedures(name,uses_bed))",
  ].join(",");

  const today = malaysiaTodayBounds();
  try {
    const { data, error } = await supabase
      .from("bookings")
      .select(columns)
      .gte("booked_at", today.start)
      .lt("booked_at", today.end)
      .order("booked_at", { ascending: false });
    if (requestId !== state.listRequestId) return;
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Missing booking list");
    state.bookings = data.filter(item => STAFF_STATUS_ORDER.includes(item.status)).map(normalizeBooking);
    state.listDay = today.start;
    state.listLoaded = true;
    recordApiStatus(true);
    updateSummary();
    elements.refreshButton.classList.remove("loading");
    staffFeedback.confirm();
    renderBookings();
  } catch {
    if (requestId !== state.listRequestId) return;
    recordApiStatus(false);
    elements.refreshButton.classList.remove("loading");
    staffFeedback.failed(state.listDay && state.listDay !== today.start);
    if (state.listLoaded) {
      renderFilterSummary(filterBookings(state.bookings, state.searchQuery, state.activeFilter));
    } else {
      showListState("error");
    }
  }
}

function updateSummary() {
  const total = state.bookings.length;
  const clinic = state.bookings.filter((booking) => booking.patient_source === "Clinic").length;
  const ward = state.bookings.filter(booking => booking.patient_source === "Ward").length;
  elements.totalCount.textContent = String(total);
  elements.clinicCount.textContent = String(clinic);
  elements.wardCount.textContent = String(ward);
  elements.navCount.textContent = String(total);
  elements.navCount.hidden = state.activeView !== "list" || total === 0;
}

function showListState(kind) {
  elements.listLoading.hidden = kind !== "loading";
  elements.listError.hidden = kind !== "error";
  elements.emptyState.hidden = kind !== "empty";
  elements.noResultsState.hidden = kind !== "no-results";
  elements.bookingResults.hidden = kind !== "results";
}

function renderFilterSummary(filtered = []) {
  const loading = elements.refreshButton.classList.contains("loading") || !state.listLoaded;
  const count = filtered.length;
  const ready = filtered.filter(row => row.status === "READY").length;
  const canJump = !loading && ready > 0;
  matchingCount.textContent = loading ? "— matching bookings" : count + (count === 1 ? " matching booking" : " matching bookings");
  readyJump.hidden = !canJump;
  readyPlain.hidden = canJump;
  if (canJump) readyJump.textContent = ready + " ready";
  else readyPlain.textContent = loading ? "— ready" : "0 ready";
}

function renderBookings() {
  if (!state.listLoaded) return;
  const filtered = filterBookings(state.bookings, state.searchQuery, state.activeFilter);
  renderFilterSummary(filtered);
  if (!state.bookings.length) {
    showListState("empty");
    return;
  }
  if (!filtered.length) {
    showListState("no-results");
    return;
  }

  showListState("results");
  for (const [status, group] of staffGroups) {
    const bookings = bookingsForStatus(filtered, status);
    group.body.replaceChildren(...bookings.map(createTableRow));
    group.cards.replaceChildren(...bookings.map(createBookingCard));
    setGroupCount(group, bookings.length);
  }
}

function createTagList(values) {
  const list = document.createElement("div");
  list.className = "cell-list";
  values.forEach((value) => {
    const tag = document.createElement("span");
    tag.className = "cell-tag";
    tag.textContent = value;
    list.append(tag);
  });
  return list;
}

function statusBadge(status) {
  const badge = document.createElement("span");
  badge.className = `status-badge status-${status.toLowerCase()}`;
  badge.textContent = status;
  return badge;
}

function createStaffCancellationControl(booking) {
  if (booking.status !== "NEW" && booking.status !== "READY") return "";
  if (booking.cancellation_requested) {
    const pending = document.createElement("span");
    pending.className = "cancellation-pending";
    pending.textContent = "Cancellation requested";
    return pending;
  }
  const button = document.createElement("button");
  button.className = "request-cancel-button";
  button.type = "button";
  button.textContent = "Request Cancel";
  button.setAttribute("aria-label", `Request cancellation for ${booking.patient_name}`);
  button.addEventListener("click", () => openCancellationDialog({ type: "staff", booking }));
  return button;
}

function textCell(value, className = "") {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  cell.textContent = value || "—";
  return cell;
}

function createPersonStack(patientName, doctorName) {
  const stack = document.createElement("div");
  stack.className = "person-stack";
  [["Patient Name", patientName, "patient"], ["Doctor", doctorName, "doctor"]].forEach(([label, value, type]) => {
    const box = document.createElement("div");
    box.className = `person-box person-box-${type}`;
    const labelNode = document.createElement("span");
    labelNode.textContent = label;
    const valueNode = document.createElement("strong");
    valueNode.textContent = value || "—";
    box.append(labelNode, valueNode);
    stack.append(box);
  });
  return stack;
}

function createPersonCell(patientName, doctorName, admin = false) {
  const cell = document.createElement("td");
  cell.className = admin ? "locked-cell person-stack-cell" : "person-stack-cell";
  if (admin) cell.dataset.label = "Patient / Doctor";
  cell.append(createPersonStack(patientName, doctorName));
  return cell;
}

function createTableRow(booking) {
  const row = document.createElement("tr");
  row.className = bookingRowClass(booking);
  const patientCell = textCell(booking.patient_name, "staff-person-cell");
  const doctorCell = textCell(booking.doctor, "staff-person-cell");
  const procedureCell = document.createElement("td");
  procedureCell.className = "procedure-cell";
  procedureCell.append(createTagList(booking.procedures.map((item) => item.name)));
  const regionCell = document.createElement("td");
  regionCell.append(createTagList(booking.affected_regions));
  const notesCell = document.createElement("td");
  const notesText = document.createElement("span");
  notesText.className = "staff-notes-text";
  notesText.textContent = booking.notes || "—";
  notesText.title = booking.notes || "";
  notesCell.append(notesText);
  const statusCell = document.createElement("td");
  statusCell.append(statusBadge(booking.status), createStaffCancellationControl(booking));
  row.append(
    textCell(formatDateTime(booking.booked_at)),
    patientCell,
    doctorCell,
    createStackedCell(booking.subspecialty, booking.patient_source, "Subspecialty / Source", "Source"),
    procedureCell,
    regionCell,
    notesCell,
    statusCell,
  );
  return row;
}

function cardItem(label, value) {
  const wrapper = document.createElement("div");
  wrapper.className = "card-item";
  const labelNode = document.createElement("span");
  labelNode.textContent = label;
  const valueNode = document.createElement("strong");
  valueNode.textContent = value || "—";
  wrapper.append(labelNode, valueNode);
  return wrapper;
}

function createBookingCard(booking) {
  const card = document.createElement("article");
  card.className = `booking-card ${bookingRowClass(booking)}`.trim();
  const head = document.createElement("div");
  head.className = "card-head";
  const identity = document.createElement("div");
  identity.className = "card-identity";
  const meta = document.createElement("p");
  meta.className = "card-timestamp";
  meta.textContent = formatDateTime(booking.booked_at);
  identity.append(createPersonStack(booking.patient_name, booking.doctor), meta);
  head.append(identity, statusBadge(booking.status));

  const body = document.createElement("div");
  body.className = "card-body";
  body.append(
    cardItem("Subspecialty", booking.subspecialty),
    cardItem("Source", booking.patient_source),
    cardItem("Affected Region", booking.affected_regions.join(", ")),
    cardItem("Notes", booking.notes),
  );

  const procedure = document.createElement("div");
  procedure.className = "card-procedure";
  const label = document.createElement("span");
  label.textContent = "Procedure";
  procedure.append(label, createTagList(booking.procedures.map((item) => item.name)));
  card.append(head, body, procedure);
  const cancellation = createStaffCancellationControl(booking);
  if (cancellation) {
    const footer = document.createElement("div");
    footer.className = "card-cancellation";
    footer.append(cancellation);
    card.append(footer);
  }
  return card;
}

async function prepareAdminView() {
  if (state.adminVerified && state.adminSession) {
    showAdminDashboard();
    await Promise.all([
      state.adminSection === "statistics"
        ? fetchMonthlyStatistics({ silent: Boolean(state.statsData) })
        : fetchAdminBookings({ silent: state.adminLoaded }),
      fetchCancellationRequests(),
    ]);
    return;
  }
  showAdminLogin();
}

function showAdminLogin() {
  window.clearTimeout(state.adminQueryTimer);
  state.adminRequestId += 1;
  state.adminLoaded = false;
  state.adminPageContext = "";
  adminFeedback.reset();
  elements.adminRefresh.classList.remove("loading");
  elements.adminLoginPanel.hidden = false;
  elements.adminDashboard.hidden = true;
  state.cancellationRequestId += 1;
  state.cancellationRequests = [];
  renderCancellationRequests();
  clearBulkSelections();
}

function showAdminDashboard() {
  elements.adminLoginPanel.hidden = true;
  elements.adminDashboard.hidden = false;
  elements.adminAccountEmail.textContent = state.adminSession?.user?.email ?? "orlprosedur@gmail.com";
}

function setAdminLoginLoading(loading) {
  elements.adminLoginButton.disabled = loading;
  elements.adminLoginButton.classList.toggle("loading", loading);
  elements.adminLoginButton.setAttribute("aria-busy", String(loading));
}

async function verifyAdminSession(session) {
  if (!session) {
    state.adminSession = null;
    state.adminVerified = false;
    state.adminLoaded = false;
    showAdminLogin();
    return false;
  }

  const { data, error } = await supabase.rpc("is_admin");
  if (error || data !== true) {
    await supabase.auth.signOut();
    state.adminSession = null;
    state.adminVerified = false;
    state.adminLoaded = false;
    showAdminLogin();
    return false;
  }

  state.adminSession = session;
  state.adminVerified = true;
  showAdminDashboard();
  return true;
}

async function handleAdminLogin(event) {
  event.preventDefault();
  elements.adminLoginError.textContent = "";
  if (!elements.adminPassword.value) {
    elements.adminLoginError.textContent = "Enter the Admin password.";
    elements.adminPassword.focus();
    return;
  }

  setAdminLoginLoading(true);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: elements.adminEmail.value,
    password: elements.adminPassword.value,
  });

  if (error || !(await verifyAdminSession(data.session))) {
    elements.adminLoginError.textContent = "Invalid email or password.";
    setAdminLoginLoading(false);
    return;
  }

  elements.adminPassword.value = "";
  setAdminLoginLoading(false);
  showToast("Admin logged in", "Historical records can now be managed.");
  await prepareAdminView();
}

async function handleAdminLogout() {
  elements.adminLogout.disabled = true;
  await supabase.auth.signOut();
  state.adminSession = null;
  state.adminVerified = false;
  state.adminLoaded = false;
  state.adminBookings = [];
  state.adminPageContext = "";
  state.statsData = null;
  state.statsLoadedKey = "";
  state.statsLoadingKey = "";
  state.statsRequestId += 1;
  state.statsYearsRequest = null;
  elements.adminLogout.disabled = false;
  showAdminLogin();
  showToast("Admin logged out", "Management access has been closed on this device.");
}

async function loadAdminProcedureCatalog() {
  const { data, error } = await supabase
    .from("procedures")
    .select("id,name,uses_bed,active,display_order")
    .order("name", { ascending: true });
  if (error) throw error;
  const usageRank = new Map(state.procedures.map((procedure, index) => [procedure.id, index]));
  state.adminProcedures = (data ?? []).sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.active && b.active) {
      return (usageRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (usageRank.get(b.id) ?? Number.MAX_SAFE_INTEGER);
    }
    return a.name.localeCompare(b.name);
  });
}

function adminPageContext() {
  return JSON.stringify([
    state.adminPage, state.adminSearchQuery, state.adminSourceFilter,
    state.adminDateMode, state.adminSelectedDate,
  ]);
}

async function fetchAdminBookings({ silent = false, resetPage = false } = {}) {
  if (!state.adminVerified) return;
  if (state.adminDateMode === "today") {
    const today = malaysiaDateValue();
    if (today !== state.adminSelectedDate) {
      state.adminSelectedDate = today;
      elements.adminDateFilter.value = today;
      resetPage = true;
    }
  }
  window.clearTimeout(state.adminQueryTimer);
  if (resetPage) state.adminPage = 1;
  const context = adminPageContext();
  if (context !== state.adminPageContext) clearBulkSelections();
  const requestId = ++state.adminRequestId;
  adminFeedback.loading();
  if (!silent || context !== state.adminPageContext) showAdminState("loading");
  elements.adminRefresh.classList.add("loading");

  try {
    const { data, error } = await supabase.rpc("admin_booking_page", {
      p_page: state.adminPage,
      p_page_size: state.adminPageSize,
      p_query: state.adminSearchQuery,
      p_source: state.adminSourceFilter,
      p_date: state.adminDateMode === "all" ? null : state.adminSelectedDate,
    });
    if (error) throw error;
    if (requestId !== state.adminRequestId || !state.adminVerified || context !== adminPageContext()) return;
    if (!state.adminProcedures.length) await loadAdminProcedureCatalog();
    if (requestId !== state.adminRequestId || !state.adminVerified || context !== adminPageContext()) return;

    // Older servers returned date-wide totals even for a filtered page.
    const summary = data?.summary;
    const count = data?.filtered_count;
    const statuses = [summary?.new_count, summary?.ready_count, summary?.done_count, summary?.cancel_count];
    if (!Array.isArray(data?.records) || !Number.isSafeInteger(count) || summary?.total !== count
      || !statuses.every(n => Number.isSafeInteger(n) && n >= 0)
      || statuses.reduce((total, n) => total + n, 0) !== count) {
      throw new Error("Incomplete booking summary");
    }
    recordApiStatus(true);
    state.adminFilteredCount = count;
    const totalPages = Math.max(1, Math.ceil(state.adminFilteredCount / state.adminPageSize));
    if (state.adminPage > totalPages) {
      state.adminPage = totalPages;
      return fetchAdminBookings({ silent: true });
    }
    state.adminBookings = (data?.records ?? []).map(normalizeBooking);
    state.adminPageContext = context;
    state.adminSummary = summary;
    state.adminLoaded = true;
    updateAdminSummary();
    renderAdminBookings();
    adminFeedback.confirm();
  } catch (error) {
    if (requestId !== state.adminRequestId || !state.adminVerified || context !== adminPageContext()) return;
    recordApiStatus(false);
    const previous = state.adminLoaded && context !== state.adminPageContext;
    adminFeedback.failed(previous);
    if (!state.adminLoaded || previous) showAdminState("error");
    else if (!elements.adminLoading.hidden || !elements.adminError.hidden) renderAdminBookings();
  } finally {
    if (requestId === state.adminRequestId) elements.adminRefresh.classList.remove("loading");
  }
}

function updateAdminSummary() {
  elements.adminTotalCount.textContent = String(state.adminSummary.total);
  elements.adminNewCount.textContent = String(state.adminSummary.new_count);
  elements.adminReadyCount.textContent = String(state.adminSummary.ready_count);
  elements.adminDoneCount.textContent = String(state.adminSummary.done_count);
  elements.adminCancelCount.textContent = String(state.adminSummary.cancel_count);
}

function setAdminSection(section) {
  const previousSection = state.adminSection;
  state.adminSection = section === "statistics" ? "statistics" : "bookings";
  const showStats = state.adminSection === "statistics";
  elements.adminBookingsPanel.hidden = showStats;
  elements.adminStatsPanel.hidden = !showStats;
  elements.adminBookingsTab.classList.toggle("active", !showStats);
  elements.adminStatsTab.classList.toggle("active", showStats);
  elements.adminBookingsTab.setAttribute("aria-selected", String(!showStats));
  elements.adminStatsTab.setAttribute("aria-selected", String(showStats));
  if (showStats) {
    fetchMonthlyStatistics({ silent: Boolean(state.statsData) });
  } else if (previousSection !== state.adminSection) {
    fetchAdminBookings({ silent: state.adminLoaded });
  }
}

async function populateStatsYears(currentYear) {
  const { data, error } = await supabase.rpc("admin_statistics_years");
  if (error) throw error;
  if (!state.adminVerified) return;
  const years = new Set([currentYear, state.statsYear, ...(data ?? [])].map(Number));
  const sortedYears = [...years].sort((a, b) => b - a);
  elements.statsYear.replaceChildren(
    ...sortedYears.map((year) => {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = String(year);
      return option;
    }),
  );
  elements.statsYear.value = String(state.statsYear);
  elements.statsMonth.value = String(state.statsMonth);
}

function loadStatsYears() {
  const year = malaysiaMonthYear(new Date()).year;
  if (state.statsYearsRequest?.year === year) return state.statsYearsRequest.promise;
  const request = { year, promise: populateStatsYears(year) };
  state.statsYearsRequest = request;
  request.promise.catch(() => {
    if (state.statsYearsRequest === request) state.statsYearsRequest = null;
  });
  return request.promise;
}

function percentage(value, total) {
  return total ? Math.round((value / total) * 100) : 0;
}

async function fetchMonthlyStatistics({ silent = false } = {}) {
  if (!state.adminVerified || state.activeView !== "admin"
    || state.adminSection !== "statistics" || document.hidden) return;
  const yearsRequest = loadStatsYears().catch(() => {
    if (state.adminVerified && !elements.statsYear.options.length) {
      elements.statsYear.add(new Option(String(state.statsYear), String(state.statsYear)));
    }
  });
  const period = `${state.statsYear}-${state.statsMonth}`;
  const key = `${period}:${state.statsVersion}`;
  if (state.statsLoadedKey === key || state.statsLoadingKey === key) return;
  elements.statsPrint.disabled = true;
  state.statsLoadingKey = key;
  const requestId = ++state.statsRequestId;
  if (!silent) elements.statsPeriodLabel.textContent = "Loading…";
  const [{ data, error }] = await Promise.all([
    supabase.rpc("admin_monthly_statistics", {
      p_year: state.statsYear,
      p_month: state.statsMonth,
    }),
    yearsRequest,
  ]);
  if (requestId !== state.statsRequestId) return;
  state.statsLoadingKey = "";
  if (!state.adminVerified || period !== `${state.statsYear}-${state.statsMonth}`) return;
  if (error) {
    recordApiStatus(false);
    elements.statsPeriodLabel.textContent = "Unable to load statistics";
    showToast("Unable to load statistics", readableError(error), "error");
    return;
  }
  recordApiStatus(true);
  state.statsData = data;
  state.statsLoadedKey = key;
  renderMonthlyStatistics();
}

function renderMonthlyStatistics() {
  const statistics = state.statsData ?? {
    total: 0,
    clinic: 0,
    ward: 0,
    subspecialties: [],
    procedures: [],
  };
  const monthName = elements.statsMonth.options[elements.statsMonth.selectedIndex]?.textContent ?? "";
  elements.statsPeriodLabel.textContent = `${monthName} ${state.statsYear}`;
  elements.statsPrint.disabled = !state.statsData;
  elements.statsTotal.textContent = String(statistics.total);
  elements.statsClinic.textContent = String(statistics.clinic);
  elements.statsWard.textContent = String(statistics.ward);
  elements.statsClinicPercent.textContent = `${percentage(statistics.clinic, statistics.total)}% of cases`;
  elements.statsWardPercent.textContent = `${percentage(statistics.ward, statistics.total)}% of cases`;
  elements.statsEmpty.hidden = statistics.total !== 0;
  elements.statsContent.hidden = statistics.total === 0;

  elements.subspecialtyStatsBody.replaceChildren(
    ...statistics.subspecialties.map((item) => {
      const row = document.createElement("tr");
      [item.name, item.clinic, item.ward, item.total].forEach((value, index) => {
        const cell = document.createElement(index === 0 ? "th" : "td");
        cell.textContent = String(value);
        if (index === 0) cell.scope = "row";
        row.append(cell);
      });
      return row;
    }),
  );

  elements.procedureStatsList.replaceChildren();
  const maximum = Math.max(1, ...statistics.procedures.map((item) => item.total));
  statistics.procedures.forEach((item) => {
    const row = document.createElement("div");
    row.className = "procedure-stat-row";
    const heading = document.createElement("div");
    heading.className = "procedure-stat-heading";
    const name = document.createElement("strong");
    name.textContent = item.name;
    const total = document.createElement("span");
    total.textContent = `${item.total} case${item.total === 1 ? "" : "s"}`;
    heading.append(name, total);

    const track = document.createElement("div");
    track.className = "procedure-bar-track";
    const stack = document.createElement("div");
    stack.className = "procedure-bar-stack";
    stack.style.width = `${(item.total / maximum) * 100}%`;
    const clinic = document.createElement("span");
    clinic.className = "procedure-bar-clinic";
    clinic.style.width = `${percentage(item.clinic, item.total)}%`;
    const ward = document.createElement("span");
    ward.className = "procedure-bar-ward";
    ward.style.width = `${percentage(item.ward, item.total)}%`;
    stack.append(clinic, ward);
    track.append(stack);

    const split = document.createElement("div");
    split.className = "procedure-stat-split";
    const clinicCount = document.createElement("span");
    clinicCount.textContent = `Clinic ${item.clinic}`;
    const wardCount = document.createElement("span");
    wardCount.textContent = `Ward ${item.ward}`;
    split.append(clinicCount, wardCount);
    row.append(heading, track, split);
    elements.procedureStatsList.append(row);
  });
}

function printMonthlyStatistics() {
  const period = `${state.statsYear}-${state.statsMonth}:`;
  if (!state.adminVerified || !state.statsData || !state.statsLoadedKey.startsWith(period)
    || elements.statsPrint.disabled || state.statsLoadingKey) return;

  const statistics = state.statsData;
  const heading = document.createElement("h1");
  heading.textContent = "ORL Procedure - Monthly Statistics";
  const date = document.createElement("p");
  date.textContent = elements.statsPeriodLabel.textContent;
  elements.printReport.replaceChildren(heading, date);

  const subspecialties = createPrintSection("Cases by Subspecialty");
  subspecialties.append(createPrintTable("Subspecialty", [
    ...statistics.subspecialties,
    { name: "Total bookings", clinic: statistics.clinic, ward: statistics.ward, total: true },
  ]));

  const procedures = createPrintSection("Cases by Procedure");
  const procedureRows = statistics.procedures.length
    ? statistics.procedures
    : [{ name: "No procedures", clinic: 0, ward: 0 }];
  const tables = document.createElement("div");
  if (procedureRows.length > 52) {
    // Keep long lists legible on one A4 sheet without dropping any rows.
    tables.className = "print-procedure-columns";
    const middle = Math.ceil(procedureRows.length / 2);
    tables.append(
      createPrintTable("Procedure", procedureRows.slice(0, middle)),
      createPrintTable("Procedure", procedureRows.slice(middle)),
    );
  } else {
    tables.append(createPrintTable("Procedure", procedureRows));
  }
  procedures.append(tables);
  elements.printReport.append(subspecialties, procedures);
  document.body.classList.add("printing-monthly-statistics");
  window.print();
}

function createPrintSection(title) {
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = title;
  section.append(heading);
  return section;
}

function createPrintTable(label, items) {
  const table = document.createElement("table");
  const headers = table.createTHead().insertRow();
  for (const name of [label, "Clinic", "Ward"]) {
    const header = document.createElement("th");
    header.scope = "col";
    header.textContent = name;
    headers.append(header);
  }
  const body = table.createTBody();
  for (const { name, clinic, ward, total } of items) {
    const row = body.insertRow();
    if (total === true) row.className = "print-total-row";
    const rowHeading = document.createElement("th");
    rowHeading.scope = "row";
    rowHeading.textContent = name;
    row.append(rowHeading, textCell(String(clinic)), textCell(String(ward)));
  }
  return table;
}

function showAdminState(kind) {
  elements.adminLoading.hidden = kind !== "loading";
  elements.adminError.hidden = kind !== "error";
  elements.adminEmpty.hidden = kind !== "empty";
  elements.adminNoResults.hidden = kind !== "no-results";
  elements.adminResults.hidden = kind !== "results";
}

function renderAdminBookings() {
  if (!state.adminBookings.length) {
    for (const group of adminGroups.values()) setGroupCount(group, 0);
  }
  if (state.adminSummary.total === 0 && !state.adminSearchQuery.trim() && state.adminSourceFilter === "All") {
    showAdminState("empty");
    return;
  }
  if (!state.adminBookings.length) {
    showAdminState("no-results");
    return;
  }

  showAdminState("results");
  for (const [status, group] of adminGroups) {
    const bookings = bookingsForStatus(state.adminBookings, status);
    group.body.replaceChildren(...bookings.map(createAdminRow));
    setGroupCount(group, bookings.length);
  }
  updateAdminPagination();
}

function bindBulkGroup(group, status, toolbar) {
  const action = toolbar.querySelector(".bulk-status-select");
  action.add(new Option("Change status", ""));
  for (const value of ADMIN_STATUS_ORDER.filter((value) => value !== status)) {
    action.add(new Option(`Set to ${value.charAt(0)}${value.slice(1).toLowerCase()}`, value));
  }
  group.bulk = {
    toolbar,
    action,
    selected: new Map(),
    count: toolbar.querySelector(".bulk-count"),
    apply: toolbar.querySelector(".bulk-apply"),
    clear: toolbar.querySelector(".bulk-clear"),
    selectAll: group.content.querySelector(".bulk-all-check"),
  };
  const bulk = group.bulk;
  bulk.selectAll.setAttribute("aria-label", `Select all ${status} bookings on this page`);
  bulk.selectAll.addEventListener("change", () => {
    if (!bulkSelectionAvailable()) return;
    bulk.selected.clear();
    if (bulk.selectAll.checked) {
      for (const row of group.body.rows) {
        if (row.classList.contains("saving")) continue;
        bulk.selected.set(row.dataset.bookingId, Number(row.dataset.revision));
      }
    }
    updateBulkControls(group);
  });
  bulk.action.addEventListener("change", () => updateBulkControls(group));
  bulk.clear.addEventListener("click", () => {
    bulk.selected.clear();
    bulk.action.value = "";
    updateBulkControls(group);
  });
  bulk.apply.addEventListener("click", async () => {
    updateBulkControls(group);
    if (bulk.apply.disabled) return;
    const change = {
      type: "bulk",
      fromStatus: status,
      status: action.value,
      context: state.adminPageContext,
      bookings: [...bulk.selected].map(([id, revision]) => ({ id, revision })),
    };
    if (change.status === "CANCEL") {
      openCancellationDialog(change);
      return;
    }
    try {
      await saveBulkStatus(change, null);
    } catch (error) {
      showToast("Status update failed", cancellationErrorMessage(error), "error");
    }
  });
}

function bulkSelectionAvailable() {
  return state.adminVerified && !state.bulkSaving && state.adminPageContext === adminPageContext();
}

function updateBulkControls(group) {
  const { bulk, body } = group;
  const available = bulkSelectionAvailable();
  const rows = [...body.rows];
  const eligible = new Map(rows
    .filter((row) => !row.classList.contains("saving"))
    .map((row) => [row.dataset.bookingId, Number(row.dataset.revision)]));
  if (!state.bulkSaving) {
    for (const [id, revision] of bulk.selected) {
      if (eligible.get(id) !== revision) bulk.selected.delete(id);
    }
  }
  for (const row of rows) {
    const checkbox = row.querySelector(".bulk-row-check");
    checkbox.checked = bulk.selected.has(row.dataset.bookingId);
    checkbox.disabled = !available || !eligible.has(row.dataset.bookingId);
  }
  const count = bulk.selected.size;
  bulk.toolbar.hidden = count === 0;
  bulk.count.textContent = `${count} selected`;
  bulk.selectAll.checked = eligible.size > 0 && count === eligible.size;
  bulk.selectAll.indeterminate = count > 0 && !bulk.selectAll.checked;
  bulk.selectAll.disabled = !available || eligible.size === 0;
  bulk.action.disabled = !available;
  bulk.apply.disabled = !available || !count || !bulk.action.value;
  bulk.clear.disabled = !available;
}

function clearBulkSelections() {
  for (const group of adminGroups.values()) {
    group.bulk.selected.clear();
    group.bulk.action.value = "";
    updateBulkControls(group);
  }
}

async function saveBulkStatus(change, reason) {
  if (!bulkSelectionAvailable() || change.context !== state.adminPageContext) {
    throw { code: "PT409", message: "The displayed bookings changed. Select the bookings again." };
  }
  const group = adminGroups.get(change.fromStatus);
  const ids = new Set(change.bookings.map((booking) => booking.id));
  const rows = [...group.body.rows].filter((row) => ids.has(row.dataset.bookingId));
  const revisions = new Map(change.bookings.map((booking) => [booking.id, booking.revision]));
  if (rows.length !== ids.size || rows.some((row) => row.classList.contains("saving")
    || Number(row.dataset.revision) !== revisions.get(row.dataset.bookingId))) {
    throw { code: "PT409", message: "A selected booking changed. Select the bookings again." };
  }
  state.bulkSaving = true;
  const controls = rows.flatMap((row) => [...row.querySelectorAll("button, select, textarea, input")]);
  rows.forEach((row) => row.classList.add("saving"));
  controls.forEach((control) => { control.disabled = true; });
  for (const item of adminGroups.values()) updateBulkControls(item);
  try {
    const { data, error } = await supabase.rpc("admin_bulk_set_booking_status", {
      p_bookings: change.bookings,
      p_from_status: change.fromStatus,
      p_status: change.status,
      p_reason: reason,
    });
    if (error) {
      if (error.code === "PT409") await fetchAdminBookings({ silent: true });
      throw error;
    }
    group.bulk.selected.clear();
    group.bulk.action.value = "";
    state.statsVersion += 1;
    scheduleLiveRefresh("staff");
    await fetchAdminBookings({ silent: true });
    showToast("Status updated", `${data} booking${Number(data) === 1 ? "" : "s"} set to ${change.status}.`);
  } finally {
    rows.forEach((row) => row.classList.remove("saving"));
    controls.forEach((control) => { control.disabled = false; });
    state.bulkSaving = false;
    for (const item of adminGroups.values()) updateBulkControls(item);
  }
}

function moveAdminBookingRow(booking, row) {
  if (!row.isConnected) return;
  const destination = adminGroups.get(booking.status);
  const bookings = bookingsForStatus(state.adminBookings, booking.status);
  const nextId = bookings[bookings.indexOf(booking) + 1]?.id;
  const nextRow = [...destination.body.rows].find((item) => item.dataset.bookingId === nextId);
  destination.body.insertBefore(row, nextRow ?? null);
  for (const group of adminGroups.values()) {
    setGroupCount(group, group.body.rows.length);
  }
}

function createLockedCell(value) {
  const cell = textCell(value);
  cell.classList.add("locked-cell");
  return cell;
}

function createStackedCell(primaryValue, secondaryValue, primaryLabel, secondaryLabel) {
  const cell = document.createElement("td");
  cell.className = "locked-cell admin-stacked-cell";
  cell.dataset.label = primaryLabel;
  const primary = document.createElement("strong");
  primary.className = "admin-cell-primary";
  primary.textContent = primaryValue;
  const secondary = document.createElement("span");
  secondary.className = "admin-cell-secondary";
  secondary.textContent = `${secondaryLabel}: ${secondaryValue}`;
  cell.append(primary, secondary);
  return cell;
}

function updateAdminPagination() {
  const totalPages = Math.max(1, Math.ceil(state.adminFilteredCount / state.adminPageSize));
  elements.adminPageInfo.textContent = `Page ${state.adminPage} of ${totalPages} · ${state.adminFilteredCount} records`;
  elements.adminPagePrevious.disabled = state.adminPage <= 1;
  elements.adminPageNext.disabled = state.adminPage >= totalPages;
}

function createAdminRow(booking) {
  const row = document.createElement("tr");
  row.className = bookingRowClass(booking);
  row.dataset.bookingId = booking.id;
  row.dataset.revision = String(booking.revision);
  const selection = document.createElement("td");
  selection.className = "bulk-select-cell";
  selection.dataset.label = "Select";
  const checkbox = document.createElement("input");
  checkbox.className = "bulk-row-check";
  checkbox.type = "checkbox";
  checkbox.setAttribute("aria-label", `Select booking for ${booking.patient_name}`);
  checkbox.addEventListener("change", () => {
    const group = adminGroups.get(booking.status);
    if (bulkSelectionAvailable() && checkbox.checked) group.bulk.selected.set(booking.id, booking.revision);
    else group.bulk.selected.delete(booking.id);
    updateBulkControls(group);
  });
  selection.append(checkbox);

  const procedureCell = document.createElement("td");
  procedureCell.className = "procedure-cell";
  procedureCell.dataset.label = "Procedure";
  procedureCell.append(createAdminProcedureEditor(booking, row));

  const regionCell = document.createElement("td");
  regionCell.className = "locked-cell";
  regionCell.dataset.label = "Region";
  regionCell.append(createTagList(booking.affected_regions));

  const notesCell = document.createElement("td");
  notesCell.dataset.label = "Notes";
  const notesInput = document.createElement("textarea");
  notesInput.className = "admin-notes-input";
  notesInput.value = booking.notes;
  notesInput.maxLength = 4000;
  notesInput.rows = 1;
  notesInput.setAttribute("aria-label", `Edit notes for ${booking.patient_name}`);
  notesInput.dataset.original = booking.notes;
  notesInput.addEventListener("blur", async () => {
    if (notesInput.value === notesInput.dataset.original) return;
    const saved = await updateAdminBooking(booking.id, { notes: notesInput.value }, row);
    if (saved) notesInput.dataset.original = notesInput.value;
    else notesInput.value = notesInput.dataset.original;
  });
  notesCell.append(notesInput);

  const remarkCell = document.createElement("td");
  remarkCell.dataset.label = "Remark";
  const remarkInput = document.createElement("textarea");
  remarkInput.className = "admin-notes-input admin-remark-input";
  remarkInput.value = booking.remark ?? "";
  remarkInput.maxLength = 4000;
  remarkInput.rows = 1;
  remarkInput.placeholder = "Admin remark";
  remarkInput.setAttribute("aria-label", `Edit remark for ${booking.patient_name}`);
  remarkInput.dataset.original = booking.remark ?? "";
  remarkInput.addEventListener("blur", async () => {
    if (remarkInput.value === remarkInput.dataset.original) return;
    const saved = await updateAdminBooking(booking.id, { remark: remarkInput.value }, row);
    if (saved) remarkInput.dataset.original = remarkInput.value;
    else remarkInput.value = remarkInput.dataset.original;
  });
  remarkCell.append(remarkInput);

  const statusCell = document.createElement("td");
  statusCell.className = "admin-actions-cell";
  statusCell.dataset.label = "Status / Delete";
  const actionRow = document.createElement("div");
  actionRow.className = "admin-action-row";
  const statusWrap = document.createElement("div");
  statusWrap.className = "admin-status-select-wrap";
  const statusSelect = document.createElement("select");
  statusSelect.className = `admin-status-select admin-status-${booking.status.toLowerCase()}`;
  statusSelect.setAttribute("aria-label", `Status for ${booking.patient_name}`);
  ["NEW", "READY", "DONE", "CANCEL"].forEach((status) => {
    const option = document.createElement("option");
    option.value = status;
    option.textContent = status;
    option.selected = status === booking.status;
    statusSelect.append(option);
  });
  statusSelect.addEventListener("change", async () => {
    const nextStatus = statusSelect.value;
    if (nextStatus === booking.status) return;
    const saved = await updateAdminBooking(booking.id, { status: nextStatus }, row);
    if (saved) {
      statusSelect.className = `admin-status-select admin-status-${nextStatus.toLowerCase()}`;
      statusSelect.blur();
      moveAdminBookingRow(booking, row);
    } else statusSelect.value = booking.status;
  });
  statusWrap.append(statusSelect);

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "delete-row-button";
  deleteButton.setAttribute("aria-label", `Delete booking for ${booking.patient_name}`);
  deleteButton.title = "Delete booking";
  deleteButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-3h4l1 3m-9 0 1 14h10l1-14" /></svg>';
  deleteButton.addEventListener("click", () => openDeleteDialog(booking.id));
  actionRow.append(statusWrap, deleteButton);
  statusCell.append(actionRow);

  const timestampCell = createLockedCell(formatDateTime(booking.booked_at));
  timestampCell.dataset.label = "Timestamp";
  const patientCell = createLockedCell(booking.patient_name);
  patientCell.dataset.label = "Patient";
  patientCell.classList.add("admin-person-cell");
  const doctorCell = createLockedCell(booking.doctor);
  doctorCell.dataset.label = "Doctor";
  doctorCell.classList.add("admin-person-cell");

  row.append(
    selection,
    timestampCell,
    patientCell,
    doctorCell,
    createStackedCell(booking.subspecialty, booking.patient_source, "Subspecialty / Source", "Source"),
    procedureCell,
    regionCell,
    notesCell,
    remarkCell,
    statusCell,
  );
  return row;
}

function createAdminProcedureEditor(booking, row) {
  const wrapper = document.createElement("div");
  wrapper.className = "procedure-editor-anchor";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "editable-procedure";
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-label", `Edit procedures for ${booking.patient_name}`);
  trigger.append(createTagList(booking.procedures.map((item) => item.name)));

  const editor = document.createElement("div");
  editor.className = "procedure-editor";
  editor.hidden = true;
  const search = document.createElement("input");
  search.type = "search";
  search.className = "procedure-editor-search";
  search.placeholder = "Search procedure";
  search.setAttribute("aria-label", "Search procedure options");
  const options = document.createElement("div");
  options.className = "procedure-editor-options";
  const selected = new Set(booking.procedures.map((procedure) => procedure.id));
  let optionsReady = false;

  const renderOptions = () => {
    const query = search.value.trim().toLowerCase();
    options.replaceChildren();
    state.adminProcedures
      .filter((procedure) => procedure.name.toLowerCase().includes(query))
      .forEach((procedure) => {
        const label = document.createElement("label");
        label.className = "procedure-editor-option";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = procedure.id;
        checkbox.checked = selected.has(procedure.id);
        checkbox.disabled = !procedure.active && !selected.has(procedure.id);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) selected.add(procedure.id);
          else selected.delete(procedure.id);
        });
        const name = document.createElement("span");
        name.textContent = procedure.active ? procedure.name : `${procedure.name} (archived)`;
        label.append(checkbox, name);
        options.append(label);
      });
  };
  search.addEventListener("input", renderOptions);

  const actions = document.createElement("div");
  actions.className = "procedure-editor-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save";

  const positionEditor = () => {
    if (editor.hidden) return;
    const triggerRect = trigger.getBoundingClientRect();
    const viewportGap = 12;
    const preferredWidth = 320;
    const width = Math.min(preferredWidth, window.innerWidth - (viewportGap * 2));
    const left = Math.min(
      Math.max(viewportGap, triggerRect.left),
      window.innerWidth - width - viewportGap,
    );
    editor.style.width = `${width}px`;
    editor.style.left = `${left}px`;
    const editorHeight = Math.min(editor.scrollHeight, window.innerHeight - (viewportGap * 2));
    const spaceBelow = window.innerHeight - triggerRect.bottom - viewportGap;
    const top = spaceBelow >= editorHeight
      ? triggerRect.bottom + 6
      : Math.max(viewportGap, triggerRect.top - editorHeight - 6);
    editor.style.top = `${top}px`;
  };

  const closeOnOutsideClick = (event) => {
    if (!wrapper.contains(event.target)) close();
  };
  const closeOnTableScroll = () => close();
  const close = () => {
    editor.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    window.removeEventListener("resize", positionEditor);
    elements.adminResults.removeEventListener("scroll", closeOnTableScroll);
    document.removeEventListener("click", closeOnOutsideClick);
  };
  editor.closeEditor = close;
  cancel.addEventListener("click", close);
  save.addEventListener("click", async () => {
    if (!selected.size) {
      showToast("Procedure required", "Select at least one procedure.", "error");
      return;
    }
    const saved = await updateAdminBooking(booking.id, { procedureIds: [...selected] }, row);
    if (saved) {
      trigger.replaceChildren(createTagList(booking.procedures.map((procedure) => procedure.name)));
      close();
    }
  });
  actions.append(cancel, save);
  editor.append(search, options, actions);

  trigger.addEventListener("click", () => {
    document.querySelectorAll(".procedure-editor:not([hidden])").forEach((openEditor) => {
      if (openEditor !== editor) openEditor.closeEditor?.();
    });
    const opening = editor.hidden;
    if (!opening) {
      close();
      return;
    }
    editor.hidden = false;
    if (!optionsReady) {
      renderOptions();
      optionsReady = true;
    }
    trigger.setAttribute("aria-expanded", String(!editor.hidden));
    positionEditor();
    window.addEventListener("resize", positionEditor);
    elements.adminResults.addEventListener("scroll", closeOnTableScroll);
    document.addEventListener("click", closeOnOutsideClick);
    search.focus({ preventScroll: true });
  });
  wrapper.append(trigger, editor);
  return wrapper;
}

async function updateAdminBooking(bookingId, patch, row) {
  const booking = state.adminBookings.find((item) => item.id === bookingId);
  if (!booking || row.classList.contains("saving")) return false;
  const controls = [...row.querySelectorAll("button,select,textarea,input")];
  row.classList.remove("save-error");
  row.classList.add("saving");
  controls.forEach((control) => { control.disabled = true; });

  const { data, error } = await supabase.rpc("update_booking", {
    p_booking_id: booking.id,
    p_expected_revision: booking.revision,
    p_procedure_ids: patch.procedureIds ?? null,
    p_notes: Object.hasOwn(patch, "notes") ? patch.notes : null,
    p_remark: Object.hasOwn(patch, "remark") ? patch.remark : null,
    p_status: patch.status ?? null,
  });

  if (error) {
    row.classList.add("save-error");
    row.classList.remove("saving");
    controls.forEach((control) => { control.disabled = false; });
    showToast(
      "Changes not saved",
      /changed|40001/i.test(String(error.message))
        ? "The record was changed on another device. The list will be refreshed."
        : readableError(error),
      "error",
    );
    void fetchAdminBookings({ silent: true });
    return false;
  }

  const previousStatus = booking.status;
  booking.revision = data;
  row.dataset.revision = String(data);
  if (Object.hasOwn(patch, "notes")) booking.notes = patch.notes;
  if (Object.hasOwn(patch, "remark")) booking.remark = patch.remark;
  if (patch.status) {
    booking.status = patch.status;
    booking.ready_at = patch.status === "READY" && previousStatus !== "READY"
      ? new Date().toISOString()
      : patch.status === "READY" ? booking.ready_at : null;
  }
  if (patch.procedureIds) {
    const procedureIds = new Set(patch.procedureIds);
    booking.procedures = state.adminProcedures
      .filter((procedure) => procedureIds.has(procedure.id))
      .map((procedure) => ({ ...procedure }))
      .sort((a, b) => a.name.localeCompare(b.name));
    booking.procedureSearch = booking.procedures.map((procedure) => procedure.name).join(" ").toLowerCase();
  }

  row.classList.remove("saving", "save-error", "row-ward", "row-ward-bed", "row-clinic-bed");
  bookingRowClass(booking).split(" ").filter(Boolean).forEach((className) => row.classList.add(className));
  controls.forEach((control) => { control.disabled = false; });
  updateBulkControls(adminGroups.get(previousStatus));

  if (patch.status && previousStatus !== patch.status && state.adminPageContext === adminPageContext()
    && adminFeedback.isConfirmed) {
    const summaryKey = { NEW: "new_count", READY: "ready_count", DONE: "done_count", CANCEL: "cancel_count" };
    state.adminSummary[summaryKey[previousStatus]] = Math.max(0, state.adminSummary[summaryKey[previousStatus]] - 1);
    state.adminSummary[summaryKey[patch.status]] += 1;
    updateAdminSummary();
  }
  handleBookingChange();
  showToast("Changes saved", "The booking has been updated.");
  return true;
}

function openDeleteDialog(bookingId) {
  const booking = state.adminBookings.find((item) => item.id === bookingId);
  if (!booking) return;
  state.pendingDeleteId = bookingId;
  elements.deleteDialogCopy.textContent = `Are you sure you want to delete the booking for ${booking.patient_name}? It will be removed from the list and statistics.`;
  elements.deleteDialog.showModal();
}

async function deleteAdminBooking() {
  const booking = state.adminBookings.find((item) => item.id === state.pendingDeleteId);
  if (!booking) return;
  elements.confirmDelete.disabled = true;
  const { error } = await supabase.rpc("delete_booking", {
    p_booking_id: booking.id,
    p_expected_revision: booking.revision,
  });
  elements.confirmDelete.disabled = false;
  if (error) {
    showToast("Unable to delete booking", readableError(error), "error");
    elements.deleteDialog.close();
    await fetchAdminBookings({ silent: true });
    return;
  }
  state.pendingDeleteId = null;
  elements.deleteDialog.close();
  handleBookingChange();
  showToast("Booking deleted", "The record is hidden and can still be restored.");
}

function cancellationErrorMessage(error) {
  return ["22023", "PT409"].includes(error?.code) ? error.message : readableError(error);
}

function openCancellationDialog(action) {
  if (elements.cancellationDialog.open) return;
  state.pendingCancellation = action;
  const needsReason = action.type !== "approve";
  elements.cancellationForm.reset();
  elements.cancellationReasonField.hidden = !needsReason;
  elements.cancellationReason.required = needsReason;
  elements.cancellationError.hidden = true;
  if (action.type === "staff") {
    elements.cancellationTitle.textContent = "Request Cancellation";
    elements.cancellationCopy.textContent = `Ask Admin to review the cancellation for ${action.booking.patient_name}.`;
    elements.cancellationConfirm.textContent = "Send Request";
  } else if (action.type === "bulk") {
    const total = action.bookings.length;
    elements.cancellationTitle.textContent = `Cancel ${total} booking${total === 1 ? "" : "s"}?`;
    elements.cancellationCopy.textContent = "The selected bookings will move to CANCEL.";
    elements.cancellationConfirm.textContent = "Confirm Cancellation";
  } else {
    elements.cancellationTitle.textContent = "Approve Cancellation?";
    elements.cancellationCopy.textContent = `${action.request.patient_name}'s booking will move to CANCEL.`;
    elements.cancellationConfirm.textContent = "Approve Cancellation";
  }
  elements.cancellationDialog.showModal();
  (needsReason ? elements.cancellationReason : elements.cancellationBack).focus();
}

async function submitCancellationDialog(event) {
  event.preventDefault();
  const action = state.pendingCancellation;
  if (!action || state.cancellationSaving) return;
  const reason = elements.cancellationReason.value.trim();
  const errorMessage = elements.cancellationError;
  errorMessage.hidden = true;
  if (action.type !== "approve" && !reason) {
    errorMessage.textContent = "Enter a cancellation reason.";
    errorMessage.hidden = false;
    elements.cancellationReason.focus();
    return;
  }
  state.cancellationSaving = true;
  elements.cancellationConfirm.disabled = true;
  elements.cancellationBack.disabled = true;
  elements.cancellationReason.disabled = true;
  try {
    if (action.type === "staff") {
      const { error } = await supabase.rpc("request_booking_cancellation", {
        p_booking_id: action.booking.id,
        p_reason: reason,
      });
      if (error) {
        if (error.code === "PT409") scheduleLiveRefresh("staff");
        throw error;
      }
      const booking = state.bookings.find((item) => item.id === action.booking.id);
      if (booking) booking.cancellation_requested = true;
      renderBookings();
      showToast("Cancellation requested", "Admin can now review the booking.");
    } else if (action.type === "bulk") {
      await saveBulkStatus(action, reason);
    } else {
      await resolveCancellationRequest(action.request, true);
    }
    elements.cancellationDialog.close();
  } catch (error) {
    errorMessage.textContent = cancellationErrorMessage(error);
    errorMessage.hidden = false;
  } finally {
    state.cancellationSaving = false;
    elements.cancellationConfirm.disabled = false;
    elements.cancellationBack.disabled = false;
    elements.cancellationReason.disabled = false;
  }
}

async function fetchCancellationRequests() {
  if (!state.adminVerified || state.activeView !== "admin") return;
  const requestId = ++state.cancellationRequestId;
  const { data, error } = await supabase.rpc("admin_pending_cancellations");
  if (requestId !== state.cancellationRequestId || !state.adminVerified || state.activeView !== "admin") return;
  if (error) {
    elements.cancellationAnnouncement.textContent = "Unable to check cancellation requests.";
    return;
  }
  const alreadyPending = new Set(state.cancellationRequests.map((request) => request.id));
  const requests = data ?? [];
  const newCount = requests.filter((request) => !alreadyPending.has(request.id)).length;
  state.cancellationRequests = requests;
  renderCancellationRequests();
  if (newCount) {
    const message = `${newCount} new cancellation request${newCount === 1 ? "" : "s"}.`;
    elements.cancellationAnnouncement.textContent = message;
    showToast("Cancellation requested", message);
  }
}

function renderCancellationRequests() {
  elements.adminCancellations.hidden = !state.cancellationRequests.length;
  elements.adminCancellationList.replaceChildren(...state.cancellationRequests.map((request) => {
    const card = document.createElement("article");
    card.className = "cancellation-request";
    const details = document.createElement("div");
    const patient = document.createElement("strong");
    patient.textContent = request.patient_name;
    const meta = document.createElement("p");
    meta.className = "cancellation-meta";
    meta.textContent = [request.doctor, request.procedures.join(", "), request.status, formatDateTime(request.requested_at)]
      .filter(Boolean).join(" · ");
    const reason = document.createElement("p");
    reason.className = "cancellation-reason";
    reason.textContent = request.reason;
    details.append(patient, meta, reason);

    const actions = document.createElement("div");
    actions.className = "cancellation-review-actions";
    for (const approve of [true, false]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary-button compact-button";
      button.disabled = state.reviewingCancellationIds.has(request.id);
      button.textContent = approve ? "Approve Cancellation" : "Reject Request";
      button.addEventListener("click", async () => {
        if (approve) {
          openCancellationDialog({ type: "approve", request });
          return;
        }
        try {
          await resolveCancellationRequest(request, false);
        } catch (error) {
          showToast("Unable to reject request", cancellationErrorMessage(error), "error");
        }
      });
      actions.append(button);
    }
    card.append(details, actions);
    return card;
  }));
}

async function resolveCancellationRequest(request, approve) {
  if (!state.adminVerified || state.reviewingCancellationIds.has(request.id)) return;
  state.reviewingCancellationIds.add(request.id);
  renderCancellationRequests();
  try {
    const { error } = await supabase.rpc("admin_resolve_cancellation", {
      p_request_id: request.id,
      p_approve: approve,
    });
    if (error) {
      if (error.code === "PT409") scheduleLiveRefresh("cancellations", "admin");
      throw error;
    }
    state.cancellationRequestId += 1;
    state.cancellationRequests = state.cancellationRequests.filter((item) => item.id !== request.id);
    if (approve) handleBookingChange();
    showToast(approve ? "Cancellation approved" : "Cancellation rejected",
      approve ? "The booking has moved to CANCEL." : "The booking keeps its current status.");
  } finally {
    state.reviewingCancellationIds.delete(request.id);
    renderCancellationRequests();
  }
}

function handleBookingChange() {
  state.statsVersion += 1;
  scheduleLiveRefresh("staff", "admin");
}

function scheduleLiveRefresh(...views) {
  views.forEach((view) => state.pendingRefreshes.add(view));
  if (state.refreshTimer !== null || document.hidden || !state.pendingRefreshes.size) return;
  state.refreshTimer = window.setTimeout(flushLiveRefresh, LIVE_REFRESH_DELAY);
}

async function flushLiveRefresh() {
  try {
    if (document.hidden) return;
    const refreshStaff = state.pendingRefreshes.delete("staff");
    const refreshAdmin = state.pendingRefreshes.delete("admin");
    const refreshCancellations = state.pendingRefreshes.delete("cancellations");
    const requests = [];
    if (refreshStaff && state.activeView === "list") {
      requests.push(fetchBookings({ silent: state.listLoaded }));
    }
    if (refreshAdmin && state.adminVerified && state.activeView === "admin") {
      if (state.adminSection === "statistics") {
        requests.push(fetchMonthlyStatistics({ silent: Boolean(state.statsData) }));
      } else if (adminIsEditing()) {
        state.pendingRefreshes.add("admin");
      } else {
        requests.push(fetchAdminBookings({ silent: state.adminLoaded }));
      }
    }
    if (refreshCancellations) requests.push(fetchCancellationRequests());
    await Promise.allSettled(requests);
  } finally {
    state.refreshTimer = null;
    scheduleLiveRefresh();
  }
}

function adminIsEditing() {
  const focused = document.activeElement;
  return elements.deleteDialog.open
    || elements.cancellationDialog.open
    || state.bulkSaving
    || Boolean(elements.adminGroupsRoot.querySelector(".saving, .procedure-editor:not([hidden])"))
    || (focused && elements.adminGroupsRoot.contains(focused) && focused.matches("input, textarea, select"));
}

async function startRealtime() {
  if (state.realtimeStarting || !navigator.onLine) return;
  state.realtimeStarting = true;
  const previous = state.realtimeChannel;
  state.realtimeChannel = null;
  if (state.realtimeStatus === "online") state.realtimeStatus = "connecting";
  updateConnection();
  try {
    if (previous) await supabase.removeChannel(previous);
    const channel = supabase
      .channel("booking-updates")
      .on("broadcast", { event: "bookings-changed" }, handleBookingChange)
      .on("broadcast", { event: "cancellations-changed" }, () => {
        if (state.adminVerified && state.activeView === "admin") scheduleLiveRefresh("cancellations");
      });
    state.realtimeChannel = channel;
    channel.subscribe((status) => {
      if (state.realtimeChannel !== channel) return;
      if (status === "SUBSCRIBED") {
        state.realtimeStatus = "online";
        updateConnection();
        handleBookingChange();
        if (state.adminVerified && state.activeView === "admin") scheduleLiveRefresh("cancellations");
      }
      if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
        state.realtimeStatus = "offline";
        updateConnection();
      }
    });
  } catch {
    state.realtimeStatus = "offline";
    updateConnection();
  } finally {
    state.realtimeStarting = false;
  }
}

function scheduleMidnightReset() {
  window.clearTimeout(state.midnightTimer);
  state.midnightTimer = window.setTimeout(() => {
    updateDateLabels();
    handleBookingChange();
    scheduleMidnightReset();
  }, millisecondsUntilMalaysiaMidnight() + 1500);
}

function updateDateLabels() {
  const label = malaysiaDateLabel();
  elements.todayDate.textContent = label;
  elements.listDateDescription.textContent = `${label} · updates automatically`;
}

function showToast(title, message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "error" : ""}`.trim();
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  const symbol = document.createElement("span");
  symbol.className = "toast-symbol";
  symbol.textContent = type === "error" ? "!" : "✓";
  const copy = document.createElement("div");
  const heading = document.createElement("strong");
  heading.textContent = title;
  const description = document.createElement("span");
  description.textContent = message;
  copy.append(heading, description);
  toast.append(symbol, copy);
  elements.toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 5200);
}

function bindEvents() {
  elements.viewButtons.forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });
  elements.form.addEventListener("submit", submitBooking);

  elements.procedureSearch.addEventListener("focus", openProcedureOptions);
  elements.procedureSearch.addEventListener("input", () => {
    openProcedureOptions();
    renderProcedureOptions();
  });
  elements.procedureSearch.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeProcedureOptions();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      elements.procedureOptions.querySelector("button")?.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (!document.querySelector("#procedure-select").contains(event.target)) closeProcedureOptions();
  });

  elements.form.addEventListener("input", (event) => {
    if (event.target.name) clearFieldError(event.target.name);
    if (event.target.name === "affectedRegion") clearFieldError("affectedRegions");
  });
  elements.notes.addEventListener("input", () => {
    elements.notesCount.textContent = String(elements.notes.value.length);
  });

  elements.bookingSearch.addEventListener("input", () => {
    state.searchQuery = elements.bookingSearch.value;
    renderBookings();
  });
  elements.filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.activeFilter = button.dataset.filter;
      elements.filterButtons.forEach(item => {
        item.classList.toggle("active", item === button);
        item.setAttribute("aria-pressed", String(item === button));
      });
      renderBookings();
    });
  });
  readyJump.addEventListener("click", () => {
    const target = staffGroups.get("READY").heading;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: "instant" });
  });
  staffFeedback.retry.addEventListener("click", () => fetchBookings({ silent: state.listLoaded }));
  elements.refreshButton.addEventListener("click", () => fetchBookings({ silent: state.listLoaded }));
  elements.adminLoginForm.addEventListener("submit", handleAdminLogin);
  elements.togglePassword.addEventListener("click", () => {
    const showing = elements.adminPassword.type === "text";
    elements.adminPassword.type = showing ? "password" : "text";
    elements.togglePassword.textContent = showing ? "Show" : "Hide";
    elements.togglePassword.setAttribute("aria-label", showing ? "Show password" : "Hide password");
  });
  elements.adminLogout.addEventListener("click", handleAdminLogout);
  elements.adminBookingsTab.addEventListener("click", () => setAdminSection("bookings"));
  elements.adminStatsTab.addEventListener("click", () => setAdminSection("statistics"));
  elements.statsMonth.addEventListener("change", () => {
    state.statsMonth = Number(elements.statsMonth.value);
    state.statsLoadedKey = "";
    fetchMonthlyStatistics();
  });
  elements.statsYear.addEventListener("change", () => {
    state.statsYear = Number(elements.statsYear.value);
    state.statsLoadedKey = "";
    fetchMonthlyStatistics();
  });
  elements.statsPrint.addEventListener("click", printMonthlyStatistics);
  window.addEventListener("afterprint", () => {
    document.body.classList.remove("printing-monthly-statistics");
    elements.printReport.replaceChildren();
  });
  elements.cancellationForm.addEventListener("submit", submitCancellationDialog);
  elements.cancellationBack.addEventListener("click", () => elements.cancellationDialog.close());
  elements.cancellationDialog.addEventListener("cancel", (event) => {
    if (state.cancellationSaving) event.preventDefault();
  });
  elements.cancellationDialog.addEventListener("close", () => {
    state.pendingCancellation = null;
    elements.cancellationForm.reset();
    elements.cancellationError.hidden = true;
  });
  elements.adminSearch.addEventListener("input", () => {
    state.adminSearchQuery = elements.adminSearch.value;
    if (state.adminPageContext !== adminPageContext()) clearBulkSelections();
    adminFeedback.loading();
    window.clearTimeout(state.adminQueryTimer);
    state.adminQueryTimer = window.setTimeout(() => fetchAdminBookings({ silent: true, resetPage: true }), 320);
  });
  elements.adminSourceFilter.addEventListener("change", () => {
    state.adminSourceFilter = elements.adminSourceFilter.value;
    fetchAdminBookings({ silent: true, resetPage: true });
  });
  elements.adminDateMode.addEventListener("change", () => {
    state.adminDateMode = elements.adminDateMode.value;
    if (state.adminDateMode === "today") {
      state.adminSelectedDate = malaysiaDateValue();
      elements.adminDateFilter.value = state.adminSelectedDate;
    }
    elements.adminDatePicker.hidden = state.adminDateMode !== "date";
    fetchAdminBookings({ silent: true, resetPage: true });
    if (state.adminDateMode === "date") elements.adminDateFilter.focus();
  });
  elements.adminDateFilter.addEventListener("change", () => {
    if (!elements.adminDateFilter.value) return;
    state.adminSelectedDate = elements.adminDateFilter.value;
    fetchAdminBookings({ silent: true, resetPage: true });
  });
  elements.adminPagePrevious.addEventListener("click", () => {
    if (state.adminPage <= 1) return;
    state.adminPage -= 1;
    fetchAdminBookings({ silent: true });
  });
  elements.adminPageNext.addEventListener("click", () => {
    const totalPages = Math.max(1, Math.ceil(state.adminFilteredCount / state.adminPageSize));
    if (state.adminPage >= totalPages) return;
    state.adminPage += 1;
    fetchAdminBookings({ silent: true });
  });
  elements.adminRefresh.addEventListener("click", () => {
    fetchAdminBookings({ silent: state.adminLoaded });
    state.statsVersion += 1;
  });
  adminFeedback.retry.addEventListener("click", () => fetchAdminBookings({ silent: state.adminLoaded }));
  elements.confirmDelete.addEventListener("click", (event) => {
    event.preventDefault();
    deleteAdminBooking();
  });
  window.addEventListener("hashchange", () => setView(location.hash.slice(1), false));
  window.addEventListener("online", () => {
    state.apiStatus = "unknown";
    state.realtimeStatus = "connecting";
    void startRealtime();
    handleBookingChange();
    if (!state.catalogLoaded || state.activeView === "booking") {
      void loadProcedureCatalog().catch(() => {});
    }
  });
  window.addEventListener("offline", () => {
    state.realtimeStatus = "offline";
    recordApiStatus(false);
  });
  document.addEventListener("visibilitychange", () => {
    updateConnection();
    if (document.visibilityState === "visible") {
      updateDateLabels();
      handleBookingChange();
      if (state.adminVerified && state.activeView === "admin") scheduleLiveRefresh("cancellations");
    }
  });
}

async function initialise() {
  elements.adminDateFilter.value = state.adminSelectedDate;
  elements.statsMonth.value = String(state.statsMonth);
  bindEvents();
  updateDateLabels();
  setView(location.hash.slice(1), false);
  scheduleMidnightReset();
  startRealtime();

  supabase.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(async () => {
      if (!session) {
        state.adminSession = null;
        state.adminVerified = false;
        state.adminLoaded = false;
        if (location.hash === "#admin") showAdminLogin();
        return;
      }
      if (!state.adminVerified || state.adminSession?.access_token !== session.access_token) {
        await verifyAdminSession(session);
      }
    }, 0);
  });

  try {
    const [{ data: sessionData }] = await Promise.all([
      supabase.auth.getSession(),
      loadProcedureCatalog(),
    ]);
    if (sessionData.session && (state.adminVerified || await verifyAdminSession(sessionData.session))
      && state.activeView === "admin") {
      await prepareAdminView();
    }
  } catch (error) {
    recordApiStatus(false);
    showToast("Unable to load the system", readableError(error), "error");
  }
}

initialise();
