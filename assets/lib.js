const malaysiaDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const malaysiaTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const malaysiaHourMinute = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const SUBSPECIALTY_ORDER = ["Gen ORL", "Otology", "Rhinology", "Head & Neck", "Paeds ORL"];

export function formatDateTime(value) {
  return malaysiaDateTime.format(new Date(value)).replace(",", "");
}

export function formatTime(value) {
  return malaysiaTime.format(new Date(value));
}

export function formatHourMinute(value) {
  return malaysiaHourMinute.format(new Date(value));
}

export function malaysiaDateValue(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function bookingsForStatus(bookings, status) {
  const rows = bookings.filter((booking) => booking.status === status);
  if (status !== "READY") return rows;

  // Bulk changes can give several bookings the same READY time.
  return rows.sort((a, b) =>
    Date.parse(a.ready_at ?? a.updated_at ?? a.booked_at) - Date.parse(b.ready_at ?? b.updated_at ?? b.booked_at)
    || Date.parse(a.booked_at) - Date.parse(b.booked_at)
    || a.id.localeCompare(b.id)
  );
}

export function bookingRowClass(booking) {
  const usesBed = booking.procedures.some((procedure) => procedure.uses_bed);
  if (booking.patient_source === "Ward") {
    return usesBed ? "row-ward row-ward-bed" : "row-ward";
  }
  return usesBed ? "row-clinic-bed" : "";
}

export function normalizeBooking(record) {
  const procedures = (record.booking_procedures ?? [])
    .map((item) => (item.procedures ? { ...item.procedures, id: item.procedure_id } : null))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    ...record,
    procedures,
    procedureSearch: procedures.map((item) => item.name).join(" ").toLowerCase(),
  };
}

export function filterBookings(bookings, query, source) {
  const needle = query.trim().toLowerCase();
  return bookings.filter((booking) => {
    const sourceMatches = source === "All" || booking.patient_source === source;
    if (!sourceMatches) return false;
    if (!needle) return true;
    return [
      booking.doctor,
      booking.patient_name,
      booking.subspecialty,
      booking.patient_source,
      booking.notes,
      booking.remark,
      booking.status,
      booking.procedureSearch,
      ...(booking.affected_regions ?? []),
    ].some((value) => String(value ?? "").toLowerCase().includes(needle));
  });
}

export function filterAdminBookings(bookings, query, source, status) {
  return filterBookings(bookings, query, source).filter(
    (booking) => status === "All" || booking.status === status,
  );
}

export function readableError(error) {
  const message = String(error?.message ?? error ?? "");
  if (/failed to fetch|network|load failed/i.test(message)) {
    return "Connection lost. Check your internet connection and try again.";
  }
  if (/Complete all required|22023/i.test(message)) {
    return "Complete all required fields before submitting.";
  }
  if (/active procedures/i.test(message)) {
    return "The procedure list has changed. Refresh and select again.";
  }
  if (/Request ID already used|23505/i.test(message)) {
    return "This booking has already been submitted. Please check the Booking List.";
  }
  return "Unable to submit the booking. Please try again.";
}

export function malaysiaDateLabel(value = new Date()) {
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(value);
}

export function malaysiaTodayBounds(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const start = new Date(`${values.year}-${values.month}-${values.day}T00:00:00+08:00`);
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + 86_400_000).toISOString(),
  };
}

export function malaysiaMonthYear(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { month: Number(values.month), year: Number(values.year) };
}

export function monthlyStatistics(bookings, month, year) {
  const selected = bookings.filter((booking) => {
    const period = malaysiaMonthYear(booking.booked_at);
    return period.month === Number(month) && period.year === Number(year);
  });

  const subspecialtyMap = new Map(
    SUBSPECIALTY_ORDER.map((name) => [name, { name, clinic: 0, ward: 0, total: 0 }]),
  );
  const procedureMap = new Map();
  let clinic = 0;
  let ward = 0;

  selected.forEach((booking) => {
    const sourceKey = booking.patient_source === "Ward" ? "ward" : "clinic";
    if (sourceKey === "ward") ward += 1;
    else clinic += 1;

    const subspecialty = subspecialtyMap.get(booking.subspecialty);
    if (subspecialty) {
      subspecialty[sourceKey] += 1;
      subspecialty.total += 1;
    }

    const uniqueProcedures = new Map(
      booking.procedures.map((procedure) => [procedure.id ?? procedure.name, procedure.name]),
    );
    uniqueProcedures.forEach((name, key) => {
      if (!procedureMap.has(key)) procedureMap.set(key, { name, clinic: 0, ward: 0, total: 0 });
      const procedure = procedureMap.get(key);
      procedure[sourceKey] += 1;
      procedure.total += 1;
    });
  });

  return {
    total: selected.length,
    clinic,
    ward,
    subspecialties: [...subspecialtyMap.values()],
    procedures: [...procedureMap.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
  };
}

export function millisecondsUntilMalaysiaMidnight(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const nextMidnightUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day) + 1,
    -8,
  );
  return Math.max(1000, nextMidnightUtc - now.getTime());
}
