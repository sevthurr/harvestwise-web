import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DFTCLayout } from "../app/global/components/layout/DFTCLayout";
import * as dftcWorkspaceQueries from "../app/global/hooks/dftcWorkspaceQueries";
import * as notificationsApi from "../services/api/notificationsApi";

let mockUser = {
  id: "USR-0024",
  role: { role_name: "DFTC" },
  position_id: "DFTC-POS-0001",
  position: "Acting Section Head",
  staff_profile: { first_name: "Dev", last_name: "SectionHead", position_id: "DFTC-POS-0001" },
};

vi.mock("../app/global/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mockUser, logout: vi.fn() }),
}));

vi.mock("../app/global/contexts/BackgroundProcessContext", () => ({
  INGESTION_QUERY_PREFIXES: [],
  useBackgroundProcess: () => ({ processState: { active: false } }),
}));

function renderLayout(initialPath = "/dftc") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <DFTCLayout />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("DFTCLayout Submit Data attention indicator", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(notificationsApi, "getUnreadCount").mockResolvedValue({ unread_count: 0 });
    vi.spyOn(dftcWorkspaceQueries, "prefetchDftcWorkspace").mockImplementation(() => {});
  });

  it("shows amber indicator for Acting Section Head when an entry is For Review (including prior dates)", async () => {
    mockUser = {
      id: "USR-0024",
      role: { role_name: "DFTC" },
      position_id: "DFTC-POS-0001",
      position: "Acting Section Head",
      staff_profile: { first_name: "Dev", last_name: "SectionHead", position_id: "DFTC-POS-0001" },
    };
    vi.spyOn(dftcWorkspaceQueries, "fetchDftcActiveDrafts").mockResolvedValue({
      entries: [
        { id: "ARD-1", data_type: "arrival_volume", reporting_date: "2026-12-01", status: "for_review" },
      ],
    });

    renderLayout("/dftc");

    await waitFor(() => {
      expect(screen.getByTestId("submit-data-attention-dot")).toBeInTheDocument();
      expect(screen.getByTestId("submit-data-mobile-attention-dot")).toBeInTheDocument();
    });
    expect(screen.getAllByTitle("Entries require your attention.").length).toBeGreaterThanOrEqual(1);
  });

  it("hides indicator for Acting Section Head when entries are only Draft or For Correction", async () => {
    mockUser = {
      id: "USR-0024",
      role: { role_name: "DFTC" },
      position_id: "DFTC-POS-0001",
      position: "Acting Section Head",
      staff_profile: { first_name: "Dev", last_name: "SectionHead", position_id: "DFTC-POS-0001" },
    };
    vi.spyOn(dftcWorkspaceQueries, "fetchDftcActiveDrafts").mockResolvedValue({
      entries: [
        { id: "DRF-1", data_type: "price", reporting_date: "2026-12-06", status: "draft" },
        { id: "ARD-1", data_type: "arrival_volume", reporting_date: "2026-12-05", status: "for_correction" },
      ],
    });

    renderLayout("/dftc");

    await waitFor(() => {
      expect(dftcWorkspaceQueries.fetchDftcActiveDrafts).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("submit-data-attention-dot")).toBeNull();
    expect(screen.queryByTestId("submit-data-mobile-attention-dot")).toBeNull();
  });

  it("shows indicator for Agri Service and Related Worker only when an entry is For Correction", async () => {
    mockUser = {
      id: "USR-0025",
      role: { role_name: "DFTC" },
      position_id: "DFTC-POS-0002",
      position: "Agri Service and Related Worker",
      staff_profile: { first_name: "Dev", last_name: "AgriWorker", position_id: "DFTC-POS-0002" },
    };
    vi.spyOn(dftcWorkspaceQueries, "fetchDftcActiveDrafts").mockResolvedValue({
      entries: [
        { id: "DRF-1", data_type: "price", reporting_date: "2026-12-05", status: "for_correction" },
      ],
    });

    renderLayout("/dftc/input");

    await waitFor(() => {
      expect(screen.getByTestId("submit-data-attention-dot")).toBeInTheDocument();
    });
  });

  it("hides indicator for Agri Service and Related Worker when entries are only Draft or For Review", async () => {
    mockUser = {
      id: "USR-0025",
      role: { role_name: "DFTC" },
      position_id: "DFTC-POS-0002",
      position: "Agri Service and Related Worker",
      staff_profile: { first_name: "Dev", last_name: "AgriWorker", position_id: "DFTC-POS-0002" },
    };
    vi.spyOn(dftcWorkspaceQueries, "fetchDftcActiveDrafts").mockResolvedValue({
      entries: [
        { id: "DRF-1", data_type: "price", reporting_date: "2026-12-06", status: "draft" },
        { id: "ARD-1", data_type: "arrival_volume", reporting_date: "2026-12-06", status: "for_review" },
      ],
    });

    renderLayout("/dftc");

    await waitFor(() => {
      expect(dftcWorkspaceQueries.fetchDftcActiveDrafts).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("submit-data-attention-dot")).toBeNull();
  });
});
