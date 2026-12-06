import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost, parseResponse } from "../api";

export const DFTC_ARRIVAL_LOCATIONS_KEY = ["dftc", "arrival-locations"];

export const INITIAL_ARRIVAL_SOURCE_LOCATIONS = [
  "Agusan",
  "Arakan",
  "Balutakay",
  "Banaybanay",
  "Bankerohan",
  "Davao Oriental",
  "Kapalong",
  "Kapatagan",
  "Magsaysay",
  "Maragusan",
  "Marbel",
  "Mindoro",
  "Sto. Tomas",
  "Surallah, South Cotabato",
  "Toril Market",
];

function sortLocationsAlphabetically(items) {
  const seen = new Map();
  for (const raw of items) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, trimmed);
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

export function useDftcArrivalLocations() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: DFTC_ARRIVAL_LOCATIONS_KEY,
    queryFn: async () => {
      try {
        const res = await apiGet("/dftc/arrival-locations");
        const parsed = await parseResponse(res);
        if (Array.isArray(parsed?.locations) && parsed.locations.length > 0) {
          return parsed.locations.map((loc) => loc.name).filter(Boolean);
        }
      } catch {
        // Fall back to initial locations if offline or endpoint mocked out in tests.
      }
      return INITIAL_ARRIVAL_SOURCE_LOCATIONS;
    },
    staleTime: 60 * 1000,
  });

  const locations = useMemo(
    () =>
      sortLocationsAlphabetically(
        Array.isArray(data) && data.length > 0 ? data : INITIAL_ARRIVAL_SOURCE_LOCATIONS
      ),
    [data]
  );

  const createMutation = useMutation({
    mutationFn: async (name) => {
      const res = await apiPost("/dftc/arrival-locations", { name });
      return parseResponse(res);
    },
    onSuccess: (created) => {
      const createdName = created?.name;
      if (createdName) {
        queryClient.setQueryData(DFTC_ARRIVAL_LOCATIONS_KEY, (prev) =>
          sortLocationsAlphabetically([...(Array.isArray(prev) ? prev : INITIAL_ARRIVAL_SOURCE_LOCATIONS), createdName])
        );
      }
      queryClient.invalidateQueries({ queryKey: DFTC_ARRIVAL_LOCATIONS_KEY });
    },
  });

  return {
    locations,
    isLoading,
    createLocation: createMutation.mutateAsync,
    isCreatingLocation: createMutation.isPending,
  };
}
