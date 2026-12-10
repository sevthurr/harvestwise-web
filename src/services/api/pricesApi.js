import { apiGet, parseResponse } from "../../app/global/api";

export async function getPriceList(params = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.page != null) qs.set("page", String(params.page));
  if (params.page_size != null) qs.set("page_size", String(params.page_size));
  if (params.is_top10 != null) qs.set("is_top10", String(params.is_top10));
  if (params.include_supported_varieties != null) {
    qs.set("include_supported_varieties", String(params.include_supported_varieties));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return parseResponse(await apiGet(`/prices${suffix}`));
}

export async function getPriceDetail(commodityId, params = {}) {
  const qs = new URLSearchParams();
  if (params.price_type) qs.set("price_type", params.price_type);
  if (params.horizon != null) qs.set("horizon", String(params.horizon));
  if (params.records_limit != null) qs.set("records_limit", String(params.records_limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return parseResponse(await apiGet(`/prices/${commodityId}${suffix}`));
}

export async function getHistoricalAveragePrices(commodityId, params = {}) {
  const qs = new URLSearchParams();
  if (params.price_type) qs.set("price_type", params.price_type);
  if (params.frequency) qs.set("frequency", params.frequency);
  if (params.variety) qs.set("variety", params.variety);
  if (params.start_offset_days != null) qs.set("start_offset_days", String(params.start_offset_days));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return parseResponse(await apiGet(`/prices/${commodityId}/historical-averages${suffix}`));
}

export async function getPriceRecords(commodityId, params = {}) {
  const qs = new URLSearchParams();
  if (params.price_type) qs.set("price_type", params.price_type);
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.days != null) qs.set("days", String(params.days));
  if (params.include_all_varieties != null) {
    qs.set("include_all_varieties", String(params.include_all_varieties));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return parseResponse(await apiGet(`/prices/${commodityId}/records${suffix}`));
}

