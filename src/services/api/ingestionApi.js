import { apiPost, apiGet, apiFetch, parseResponse } from "../../app/global/api";

export async function uploadFile(file, dataType, overwrite = false) {
  const form = new FormData();
  form.append("file", file);
  if (dataType) {
    form.append("data_type", dataType);
  }
  form.append("overwrite", String(overwrite));
  return parseResponse(
    await apiFetch("/admin/ingestion/upload", {
      method: "POST",
      body: form,
      // The upload endpoint parses the workbook and fans out notifications before returning, so it needs the same headroom as validation rather than the 15s default.
      timeoutMs: 120000,
    })
  );
}

export async function validateFile(file, dataType, overwrite = false, options = {}) {
  const form = new FormData();
  form.append("file", file);
  if (dataType) {
    form.append("data_type", dataType);
  }
  form.append("overwrite", String(overwrite));
  return parseResponse(
    await apiFetch("/admin/ingestion/validate", {
      method: "POST",
      body: form,
      signal: options.signal,
      // Validation runs heavy DB work; give it more headroom than the global
      // 15 s default. Regular requests keep the short cap.
      timeoutMs: options.timeoutMs ?? 120000,
    })
  );
}

export async function getHistory(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return parseResponse(await apiGet(`/admin/ingestion/history${qs ? `?${qs}` : ""}`));
}

export async function getHistoryDetail(importId) {
  return parseResponse(await apiGet(`/admin/ingestion/history/${importId}`));
}

export async function getHistoryStatus(importId) {
  // Status polls happen every 15 s. Give each one 30 s so it can never race
  // against its own timeout and log a spurious TimeoutError in the console.
  return parseResponse(await apiGet(`/admin/ingestion/status/${importId}`, { timeoutMs: 30000 }));
}

export async function getHistoryRecords(importId, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return parseResponse(await apiGet(`/admin/ingestion/history/${importId}/records${qs ? `?${qs}` : ""}`));
}

export async function retryImport(payload) {
  return parseResponse(await apiPost("/admin/ingestion/retry", payload));
}

export async function syncNow() {
  return parseResponse(await apiPost("/admin/ingestion/sync", {}));
}

export async function triggerWeatherSync() {
  return parseResponse(await apiPost("/weather/sync", {}));
}

export async function triggerPsaSync() {
  return parseResponse(await apiPost("/admin/ingestion/psa/trigger/incremental", {}));
}
