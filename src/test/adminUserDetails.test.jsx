import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUserDetails from "../app/admin/pages/AdminUserDetails";

const { getUser, updateUser } = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("../services/api", () => ({
  adminApi: { getUser, updateUser },
}));

const user = {
  id: "USR-0002",
  email: "farmer@example.com",
  phone: null,
  is_active: false,
  role: { id: "ROLE-FARMER", role_name: "Farmer" },
  created_at: "2026-01-01T00:00:00Z",
  first_name: "Ana",
  last_name: "Santos",
  middle_name: null,
  suffix: null,
  position: null,
  last_login: null,
  account_status: "Inactive",
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/admin/system/user/USR-0002"]}>
        <Routes>
          <Route path="/admin/system/user/:userId" element={<AdminUserDetails />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("AdminUserDetails account status", () => {
  it("shows progress and completion while enabling an account", async () => {
    const userEventApi = userEvent.setup();
    let resolveUpdate;
    getUser.mockResolvedValue(user);
    updateUser.mockReturnValue(new Promise((resolve) => {
      resolveUpdate = resolve;
    }));

    renderPage();

    await userEventApi.click(await screen.findByRole("button", { name: "Enable account" }));
    const confirmButton = screen.getAllByRole("button", { name: "Enable account" }).at(-1);
    await userEventApi.click(confirmButton);

    expect(screen.getByRole("button", { name: "Enabling..." })).toBeDisabled();

    resolveUpdate({ ...user, is_active: true, account_status: "Active" });
    await waitFor(() => {
      expect(screen.getByText("Account enabled successfully.")).toBeInTheDocument();
      expect(screen.getAllByText("Active").length).toBeGreaterThan(0);
    });
  });
});
