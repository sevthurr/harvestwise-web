import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AdminAuditLogs from '../app/admin/pages/AdminAuditLogs';

// Language is pinned to English so assertions match the English copy the
// component renders; the Cebuano default would produce untranslated strings.
vi.mock('../app/global/contexts/LanguageContext', async () => {
  const { t, formatDate } = await import('../app/global/i18n');
  return {
    useLanguage: () => ({
      t: (key, params, fallback) => {
        const res = t(key, params, 'en');
        return res === key && fallback ? fallback : res;
      },
      formatDate: (value, options) => formatDate(value, options, 'en'),
      langCode: 'en',
      effectiveLanguage: 'en',
    }),
    LanguageProvider: ({ children }) => children,
  };
});

vi.mock('../app/global/api', () => ({
  apiGet: vi.fn().mockResolvedValue({
    items: [
      {
        id: 'LOG-0012',
        actor_name: 'Kaye Mayugba',
        action: 'import.completed',
        details: 'Imported Bankerohan-Retail-2025.xlsx (bankerohan_daily_retail) — 2772 records.',
        ip_address: '192.168.1.1',
        created_at: '2026-09-11T15:28:00Z',
      },
    ],
    total: 1,
    page: 1,
    page_size: 20,
  }),
  parseResponse: vi.fn((data) => data),
  apiPost: vi.fn().mockResolvedValue({ data: {} }),
}));

describe('AdminAuditLogs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders rows without hover effects, renders action as plain text, and includes tooltip on details', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminAuditLogs />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('LOG-0012').length).toBeGreaterThanOrEqual(1);
    });

    // Check table row has no hover:bg class
    const tableRow = container.querySelector('tbody tr');
    expect(tableRow).not.toBeNull();
    expect(tableRow?.className).not.toContain('hover:bg');

    // Check action is rendered as plain text (no badge border/bg classes)
    const actionElements = screen.getAllByText('import.completed');
    expect(actionElements.length).toBeGreaterThanOrEqual(1);
    for (const el of actionElements) {
      expect(el.className).not.toContain('border-');
      expect(el.className).not.toContain('bg-');
    }

    // Check details element has title attribute for tooltip fallback and button trigger
    const detailsButtons = screen.getAllByTitle('Imported Bankerohan-Retail-2025.xlsx (bankerohan_daily_retail) — 2772 records.');
    expect(detailsButtons.length).toBeGreaterThanOrEqual(1);
  });

  it('exposes only the namespaces the backend actually writes', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminAuditLogs />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const select = await screen.findByLabelText('Action category');
    const labels = Array.from(select.options).map((o) => o.textContent);

    expect(labels).toEqual([
      'All Actions',
      'Auth',
      'Import',
      'Config',
      'DFTC',
      'Farmer',
      'User Management',
      'Positions',
    ]);

    // Each option's value is the namespace the backend matches via ilike.
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual([
      '', 'auth', 'import', 'config', 'dftc', 'farmer', 'user', 'position',
    ]);
  });

  it('opens the PDF in an in-app preview instead of triggering a download', async () => {
    // jsdom has no object-URL implementation; the component creates one for the
    // preview and revokes it on close.
    const createObjectURL = vi.fn(() => 'blob:preview-url');
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminAuditLogs />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await screen.findAllByText('LOG-0012');

    // Open the export menu and choose Preview.
    fireEvent.click(screen.getByRole('button', { name: /Export PDF/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Preview$/i }));

    const dialog = await screen.findByRole('dialog', { name: 'PDF Preview' });
    expect(dialog).toBeTruthy();
    expect(openSpy).not.toHaveBeenCalled();

    const frame = dialog.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame.getAttribute('src')).toBe('blob:preview-url');

    // Closing the preview frees the blob URL.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-url');
  });
});
