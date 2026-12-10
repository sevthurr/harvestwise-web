import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DFTCProfile from "../app/dftc/pages/DFTCProfile";
import { DFTCLayout } from "../app/global/components/layout/DFTCLayout";
import AdminSystemManagement from "../app/admin/pages/AdminSystemManagement";
import * as AuthContext from "../app/global/contexts/AuthContext";

const promptInstall = vi.hoisted(() => vi.fn().mockResolvedValue({ outcome: "accepted" }));

vi.mock("../app/global/hooks/usePWAInstall", () => ({
  usePWAInstall: () => ({ isInstalled: false, promptInstall }),
}));

vi.mock("../app/global/contexts/NotificationStreamContext", () => ({
  useNotificationEvent: vi.fn(),
}));

vi.mock("../app/global/contexts/BackgroundProcessContext", () => ({
  INGESTION_QUERY_PREFIXES: [],
  useBackgroundProcess: () => ({ processState: {} }),
}));

vi.mock("../app/global/hooks/dftcWorkspaceQueries", () => ({
  prefetchDftcTrends: vi.fn(),
  prefetchDftcWorkspace: vi.fn(),
}));

function renderWithProviders(ui) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>{ui}</BrowserRouter>
    </QueryClientProvider>
  );
}

describe("DFTC Profile & User Creation Specifications", () => {
  it("DFTCProfile transfers Position to Work Information, removes Account status, Last login, Phone, and unverified email badge", () => {
    vi.spyOn(AuthContext, "useAuth").mockReturnValue({
      user: {
        id: "usr-dftc-1",
        first_name: "Maria",
        last_name: "Santos",
        middle_name: "Maria",
        suffix: null,
        email: "dftc@harvestwise.test",
        email_verified_at: null,
        phone: "+639170000001",
        phone_verified_at: null,
        role: "DFTC",
        position: "Data Analyst",
        is_active: true,
        last_login_at: "2026-10-23T23:44:00Z",
      },
    });

    renderWithProviders(<DFTCProfile />);

    // Position is in Work Information, not Personal Information
    const positionElements = screen.getAllByText("Position");
    expect(positionElements.length).toBeGreaterThan(0);
    expect(screen.getByText("Data Analyst")).toBeInTheDocument();
    expect(screen.getAllByText("Maria").length).toBeGreaterThan(0);

    // Work Information has Organization and Position, but NOT Account status or Last login
    expect(screen.getByText("Work Information")).toBeInTheDocument();
    expect(screen.getByText("Organization")).toBeInTheDocument();
    expect(screen.queryByText("Account status")).not.toBeInTheDocument();
    expect(screen.queryByText("Last login")).not.toBeInTheDocument();

    // No Phone Number
    expect(screen.queryByText("Phone Number")).not.toBeInTheDocument();
    expect(screen.queryByText("+639170000001")).not.toBeInTheDocument();

    // Email has no "Not verified" badge
    expect(screen.getByText("dftc@harvestwise.test")).toBeInTheDocument();
    expect(screen.queryByText("Not verified")).not.toBeInTheDocument();
  });

  it("offers app installation from the DFTC profile dropdown", async () => {
    vi.spyOn(AuthContext, "useAuth").mockReturnValue({
      user: { first_name: "Maria", last_name: "Santos", role: "DFTC" },
      logout: vi.fn(),
    });

    renderWithProviders(<DFTCLayout />);

    await userEvent.click(screen.getByRole("button", { name: /Maria Santos/i }));
    await userEvent.click(screen.getByRole("button", { name: "Get the App" }));

    expect(promptInstall).toHaveBeenCalledOnce();
  });
});
