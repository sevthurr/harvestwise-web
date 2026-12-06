import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DFTCArrivalInput from '../app/dftc/pages/DFTCArrivalInput';
import { DFTCArrivalPreview, paginateArrivalRows, ARRIVAL_FORMATS } from '../app/dftc/components/DFTCArrivalPreview';
import { buildPeriodicArrivalWorkbook } from '../app/dftc/utils/periodicReportExcel';

vi.mock('../app/global/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'USR-0024',
      name: 'Dev SectionHead',
      role: { role_name: 'DFTC' },
      position: 'Acting Section Head',
      position_id: 'DFTC-POS-0001',
    },
  }),
}));

vi.mock('../app/dftc/components/DFTCNotificationBanner', () => ({
  default: () => null,
}));

function buildMockFetch({ initialLocations = ['Agusan', 'Bankerohan', 'Surallah, South Cotabato', 'Toril Market'], draft = null } = {}) {
  const locations = [...initialLocations];
  return vi.fn(async (url, opts = {}) => {
    const method = (opts.method || 'GET').toUpperCase();
    if (url.includes('/dftc/commodities') && method === 'GET') {
      return { ok: true, status: 200, json: async () => ({ commodities: [] }) };
    }
    if (url.includes('/dftc/staff')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            { user_id: 'USR-0024', first_name: 'DEV', last_name: 'SECTIONHEAD', position_title: 'Acting Section Head' },
          ],
        }),
      };
    }
    if (url.includes('/dftc/arrival-locations') && method === 'GET') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          locations: locations.map((name, idx) => ({ id: `ASL-${idx + 1}`, name })),
        }),
      };
    }
    if (url.includes('/dftc/arrival-locations') && method === 'POST') {
      const body = JSON.parse(opts.body);
      const trimmed = (body.name || '').trim();
      if (locations.some((l) => l.toLowerCase() === trimmed.toLowerCase())) {
        return { ok: false, status: 409, json: async () => ({ detail: 'Location already exists.' }) };
      }
      locations.push(trimmed);
      return { ok: true, status: 201, json: async () => ({ id: `ASL-${locations.length}`, name: trimmed }) };
    }
    if (url.includes('/dftc/arrival-draft') && method === 'GET') {
      return { ok: true, status: 200, json: async () => draft || { id: null, version: 0, payload: {} } };
    }
    if (url.includes('/dftc/arrival-draft') && method === 'PUT') {
      return { ok: true, status: 200, json: async () => ({ id: 'ARD-0001', version: 1, payload: JSON.parse(opts.body).payload }) };
    }
    if (url.includes('/dftc/submissions/manual') && method === 'POST') {
      return { ok: true, status: 200, json: async () => ({ message: 'Saved successfully' }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });
}

function renderArrivalInput() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <DFTCArrivalInput />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('DFTCArrivalInput Other Sources Location Dropdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('disables location selector until Other Sources > 0, searches case-insensitively, navigates via keyboard, and clears on zero', async () => {
    global.fetch = buildMockFetch();
    renderArrivalInput();

    fireEvent.click(screen.getByText(/Lowland Vegetables/i));
    const otherInputs = screen.getAllByPlaceholderText('0');
    const locButtons = screen.getAllByRole('button', { name: /Other Sources location/i });

    expect(locButtons[0]).toBeDisabled();
    expect(locButtons[0]).toHaveTextContent('Select location');

    // Enter positive Other Sources on first variant
    fireEvent.change(otherInputs[1], { target: { value: '120' } });
    expect(locButtons[0]).not.toBeDisabled();
    expect(locButtons[2]).toBeDisabled(); // Independent per variant (next variant)

    // Open dropdown, search, test empty state, then select via Enter
    fireEvent.click(locButtons[0]);
    const searchInput = await screen.findByPlaceholderText('Search location...');
    fireEvent.change(searchInput, { target: { value: 'zzz_none' } });
    expect(screen.getByText('No matching locations found')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Add Location/i })).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'surallah' } });
    expect(screen.getByRole('option', { name: 'Surallah, South Cotabato' })).toBeInTheDocument();
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    expect(locButtons[0]).toHaveTextContent('Surallah, South Cotabato');

    // Combined Total remains unchanged (120 kg)
    expect(screen.getAllByText('120 kg').length).toBeGreaterThan(0);

    // Clearing Other Sources clears the selected location
    fireEvent.change(otherInputs[1], { target: { value: '0' } });
    expect(locButtons[0]).toBeDisabled();
    expect(locButtons[0]).toHaveTextContent('Select location');
  });

  it('supports + Add Location modal with prefill, duplicate guard, auto-select, and shared list update', async () => {
    global.fetch = buildMockFetch();
    renderArrivalInput();

    fireEvent.click(screen.getByText(/Lowland Vegetables/i));
    const otherInputs = screen.getAllByPlaceholderText('0');
    const locButtons = screen.getAllByRole('button', { name: /Other Sources location/i });

    fireEvent.change(otherInputs[1], { target: { value: '50' } });
    fireEvent.change(otherInputs[5], { target: { value: '75' } });

    fireEvent.click(locButtons[0]);
    const searchInput = await screen.findByPlaceholderText('Search location...');
    fireEvent.change(searchInput, { target: { value: 'Tagum' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Location/i }));

    const modalInput = await screen.findByLabelText(/Location Name/i);
    expect(modalInput).toHaveValue('Tagum');

    // Duplicate check
    fireEvent.change(modalInput, { target: { value: 'agusan' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add Location$/i }));
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();

    // Valid new location
    fireEvent.change(modalInput, { target: { value: '  Tagum City  ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add Location$/i }));

    await waitFor(() => {
      expect(locButtons[0]).toHaveTextContent('Tagum City');
    });

    // Newly added location is also available in another variant's dropdown
    fireEvent.click(locButtons[2]);
    expect(await screen.findByRole('option', { name: 'Tagum City' })).toBeInTheDocument();
  });

  it('requires location before finalization, displays in Review mode, and sends origin_province', async () => {
    const fetchMock = buildMockFetch();
    global.fetch = fetchMock;
    renderArrivalInput();

    fireEvent.click(screen.getByText(/Lowland Vegetables/i));
    const otherInputs = screen.getAllByPlaceholderText('0');
    fireEvent.change(otherInputs[1], { target: { value: '200' } });

    // Enter Review mode without location
    fireEvent.click(screen.getByRole('button', { name: /Review Entered Data/i }));
    expect(await screen.findByText('Add Arrival Volume — Review')).toBeInTheDocument();
    expect(screen.getByText('Location required')).toBeInTheDocument();

    // Attempting to Save blocks with validation message
    fireEvent.click(screen.getByRole('button', { name: /Save DFTC Arrival Volume/i }));
    expect(screen.getByText(/Select an Other Sources location for/i)).toBeInTheDocument();
    expect(screen.queryByText('Confirm Finalize & Save Arrival Volume')).toBeNull();

    // Go back, select location, and finalize
    fireEvent.click(screen.getByRole('button', { name: /Back to entry/i }));
    const locButtons = screen.getAllByRole('button', { name: /Other Sources location/i });
    fireEvent.click(locButtons[0]);
    fireEvent.click(await screen.findByRole('option', { name: 'Agusan' }));

    fireEvent.click(screen.getByRole('button', { name: /Review Entered Data/i }));
    expect(await screen.findByText('Agusan')).toBeInTheDocument();

    const encodedByTrigger = document.getElementById('encoded-by-select');
    fireEvent.click(encodedByTrigger);
    fireEvent.click((await screen.findAllByText(/DEV SECTIONHEAD/i))[0]);

    fireEvent.click(screen.getByRole('button', { name: /Save DFTC Arrival Volume/i }));
    expect(await screen.findByText('Confirm Finalize & Save Arrival Volume')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Finalize & Save/i }));

    await waitFor(() => {
      const manualCall = fetchMock.mock.calls.find(([u]) => u.includes('/dftc/submissions/manual'));
      expect(manualCall).toBeTruthy();
      const body = JSON.parse(manualCall[1].body);
      expect(body.records[0].origin_province).toBe('Agusan');
    });
  });

  it('renders Regular first for multi-variety commodities (Atsal), saves variety=null independently from named varieties, and displays Atsal without (Regular) in Review', async () => {
    const fetchMock = vi.fn(async (url, opts = {}) => {
      const method = (opts.method || 'GET').toUpperCase();
      if (url.includes('/dftc/commodities') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              { id: 'COM-0037', name: 'Atsal', variety: 'Smooth Cayene', category: 'Spices', unit_of_measure: 'kg' },
              { id: 'COM-0038', name: 'Atsal', variety: 'Sultan', category: 'Spices', unit_of_measure: 'kg' },
            ],
          }),
        };
      }
      if (url.includes('/dftc/commodities') && method === 'POST') {
        const body = JSON.parse(opts.body);
        expect(body.name).toBe('Atsal');
        expect(body.variety).toBeNull();
        expect(body.arrival_only).toBe(true);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'COM-0121',
            name: 'Atsal',
            variety: null,
            category: 'Spices',
            unit_of_measure: 'kg',
          }),
        };
      }
      if (url.includes('/dftc/staff')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [{ user_id: 'USR-0024', first_name: 'DEV', last_name: 'SECTIONHEAD', position_title: 'Acting Section Head' }],
          }),
        };
      }
      if (url.includes('/dftc/arrival-locations')) {
        return { ok: true, status: 200, json: async () => ({ locations: [{ id: 'ASL-1', name: 'Agusan' }, { id: 'ASL-2', name: 'Bankerohan' }] }) };
      }
      if (url.includes('/dftc/arrival-draft') && method === 'GET') {
        return { ok: true, status: 200, json: async () => ({ id: null, version: 0, payload: {} }) };
      }
      if (url.includes('/dftc/submissions/manual') && method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ message: 'Saved successfully' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    global.fetch = fetchMock;
    renderArrivalInput();

    fireEvent.click(screen.getByText(/Spices/i));

    // Atsal Regular and Atsal Sultan are independent rows
    const regularLocBtn = document.getElementById('desktop-loc-atsal-regular');
    const sultanLocBtn = document.getElementById('desktop-loc-atsal-sultan');
    expect(regularLocBtn).toBeInTheDocument();
    expect(sultanLocBtn).toBeInTheDocument();

    // Enter Farm=724.28, Other=1008.80 on Atsal Regular, and Other=42 on Atsal Sultan
    const regularRow = regularLocBtn.closest('.md\\:grid');
    const regularInputs = within(regularRow).getAllByPlaceholderText('0');
    fireEvent.change(regularInputs[0], { target: { value: '724.28' } });
    fireEvent.change(regularInputs[1], { target: { value: '1008.80' } });
    fireEvent.click(regularLocBtn);
    fireEvent.click(await screen.findByRole('option', { name: 'Agusan' }));

    const sultanRow = sultanLocBtn.closest('.md\\:grid');
    const sultanInputs = within(sultanRow).getAllByPlaceholderText('0');
    fireEvent.change(sultanInputs[1], { target: { value: '42' } });
    fireEvent.click(sultanLocBtn);
    fireEvent.click(await screen.findByRole('option', { name: 'Bankerohan' }));

    // Open Review mode: Atsal Regular displays as "Atsal" (never "Atsal (Regular)")
    fireEvent.click(screen.getByRole('button', { name: /Review Entered Data/i }));
    expect(await screen.findByText('Add Arrival Volume — Review')).toBeInTheDocument();
    expect(screen.queryByText(/Atsal \(Regular\)/i)).toBeNull();

    // Finalize & verify separate commodity_ids and variety=null for Regular
    fireEvent.click(document.getElementById('encoded-by-select'));
    fireEvent.click((await screen.findAllByText(/DEV SECTIONHEAD/i))[0]);
    fireEvent.click(screen.getByRole('button', { name: /Save DFTC Arrival Volume/i }));
    expect(await screen.findByText('Confirm Finalize & Save Arrival Volume')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Finalize & Save/i }));

    await waitFor(() => {
      const manualCall = fetchMock.mock.calls.find(([u]) => u.includes('/dftc/submissions/manual'));
      expect(manualCall).toBeTruthy();
      const body = JSON.parse(manualCall[1].body);
      const regRec = body.records.find((r) => r.commodity_id === 'COM-0121');
      const sulRec = body.records.find((r) => r.commodity_id === 'COM-0038');
      expect(regRec).toBeTruthy();
      expect(regRec.variety).toBeNull();
      expect(regRec.origin_province).toBe('Agusan');
      expect(sulRec).toBeTruthy();
      expect(sulRec.variety).toBe('Sultan');
      expect(sulRec.origin_province).toBe('Bankerohan');
    });
  });
});

describe('DFTCArrivalPreview 8-Column Report, Formats, Pagination & Periodic Excel Export', () => {
  it('supports PDF and Excel only (no IMG), defaults to PDF, renders 8-column OVERALL TOTAL and OTHER SOURCES Source column', async () => {
    expect(ARRIVAL_FORMATS).toEqual(['PDF', 'Excel']);

    global.fetch = vi.fn(async (url) => {
      if (url.includes('/dftc/submissions/SUB-1')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'SUB-1', status: 'Saved', reporting_date: '2026-12-05', user_name: 'Dev' }),
        };
      }
      if (url.includes('/dftc/reports/arrival-preview')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            report_reference_no: 'ARR-001',
            reporting_date: '2026-12-05',
            period: 'daily',
            rows: [
              {
                commodity_id: 'COM-1',
                commodity_name: 'Ampalaya',
                variety: 'Galaxy',
                farm_source_volume_kg: 100,
                other_source_volume_kg: 50,
                origin_province: 'Agusan, Bankerohan, Toril Market',
                other_source_locations: ['Agusan', 'Bankerohan', 'Toril Market'],
                volume_kg: 150,
              },
              {
                commodity_id: 'COM-2',
                commodity_name: 'Kalabasa',
                variety: 'Suprema',
                farm_source_volume_kg: 80,
                other_source_volume_kg: 40,
                origin_province: null,
                other_source_locations: [],
                volume_kg: 120,
              },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <DFTCArrivalPreview file={{ id: 'SUB-1', submissionId: 'SUB-1', reportingDate: '2026-12-05' }} onClose={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Format buttons: PDF and Excel only, NO IMG
    expect(await screen.findByRole('button', { name: /^PDF$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Excel$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^IMG$/i })).toBeNull();

    // Defaults to PDF and renders dedicated Source column with comma-separated locations
    const sourceHeaders = await screen.findAllByRole('columnheader', { name: /^Source$/i });
    expect(sourceHeaders.length).toBeGreaterThanOrEqual(1);
    const matches = await screen.findAllByText('Agusan, Bankerohan, Toril Market');
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Unknown')).toBeNull();

    // Switch to Excel preview and inspect OTHER SOURCES tab
    fireEvent.click(screen.getByRole('button', { name: /^Excel$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^OTHER SOURCES$/i }));
    const otherTabMatches = await screen.findAllByText('Agusan, Bankerohan, Toril Market');
    expect(otherTabMatches.length).toBeGreaterThanOrEqual(1);
  });

  it('paginates long source lists cleanly without splitting rows in Portrait and Landscape', () => {
    const longLoc = 'Agusan, Arakan, Balutakay, Banaybanay, Bankerohan, Davao Oriental, Kapalong, Kapatagan, Magsaysay, Surallah, South Cotabato';
    const manyRows = Array.from({ length: 24 }, (_, idx) => ({
      commodity_name: `Commodity ${idx + 1}`,
      variety: 'Regular',
      farm_source_volume_kg: 100,
      other_source_volume_kg: 50,
      other_source_locations: idx % 3 === 0 ? [longLoc] : ['Agusan'],
      volume_kg: 150,
    }));

    const landscapePages = paginateArrivalRows(manyRows, false);
    const portraitPages = paginateArrivalRows(manyRows, true);

    expect(landscapePages.length).toBeGreaterThan(1);
    expect(landscapePages.reduce((sum, p) => sum + p.rows.length, 0)).toBe(24);
    expect(portraitPages.reduce((sum, p) => sum + p.rows.length, 0)).toBe(24);
  });

  it('generates valid periodic ExcelJS workbook with 8-col OVERALL TOTAL, OTHER SOURCES Source col, shifted H formulas, and unchanged FARM SOURCE', async () => {
    const rows = [
      {
        no: 1,
        commodityName: 'Ampalaya',
        variety: 'Galaxy',
        farmSource: 100,
        otherSources: 50,
        otherSourceLocations: ['Agusan'],
        otherSourceText: 'Agusan',
        overallTotal: 150,
        dailyFarmByDate: { '2026-12-01': 100 },
        dailyOtherByDate: { '2026-12-01': 50 },
      },
      {
        no: 2,
        commodityName: 'Cabbage',
        variety: 'Scorpio',
        farmSource: 200,
        otherSources: 150,
        otherSourceLocations: ['Agusan', 'Bankerohan', 'Kapatagan', 'Surallah, South Cotabato', 'Toril Market'],
        otherSourceText: 'Agusan, Bankerohan, Kapatagan, Surallah, South Cotabato, Toril Market',
        overallTotal: 350,
        dailyFarmByDate: { '2026-12-01': 200 },
        dailyOtherByDate: { '2026-12-01': 150 },
      },
      {
        no: 3,
        commodityName: 'Kalabasa',
        variety: 'Suprema',
        farmSource: 80,
        otherSources: 0,
        otherSourceLocations: [],
        otherSourceText: '',
        overallTotal: 80,
        dailyFarmByDate: { '2026-12-01': 80 },
        dailyOtherByDate: { '2026-12-01': 0 },
      },
    ];

    const wb = await buildPeriodicArrivalWorkbook({
      marketName: 'DFTC Taboan',
      periodLabel: 'Dec 1–7, 2026',
      period: 'weekly',
      dayColumns: [{ isoDate: '2026-12-01', dayNum: 1, shortLabel: 'DEC 1' }],
      rows,
    });

    const wsOverall = wb.getWorksheet('OVERALL TOTAL');
    expect(wsOverall.getCell('G5').value).toBe('Source');
    expect(wsOverall.getCell('H4').value).toBe('OVERALL TOTAL');
    expect(wsOverall.getCell('G6').value).toBe('Agusan');
    expect(wsOverall.getCell('G7').value).toBe('Agusan, Bankerohan, Kapatagan, Surallah, South Cotabato, Toril Market');
    expect(wsOverall.getCell('G7').alignment.wrapText).toBe(true);
    expect(wsOverall.getRow(7).height).toBeGreaterThan(15);
    expect(wsOverall.getCell('G8').value).toBe('');
    expect(wsOverall.getCell('D6').value.formula).toBe('IF(H6>0, C6/H6, "")');
    expect(wsOverall.getCell('F6').value.formula).toBe('IF(H6>0, E6/H6, "")');
    expect(wsOverall.getCell('H6').value.formula).toBe('IF(OR(C6>0,E6>0), SUM(C6,E6), "")');
    expect(wsOverall.getCell('G9').value).toBe('');
    expect(wsOverall.getCell('H9').value.formula).toBe('SUM(H6:H8)');
    expect(wsOverall.pageSetup.printArea).toBe('A1:H9');

    const wsFarm = wb.getWorksheet('FARM SOURCE');
    expect(wsFarm.getCell('D5').value).toBe('OVERALL TOTAL');
    expect(wsFarm.getCell('E5').value).toBeNull();

    const wsOther = wb.getWorksheet('OTHER SOURCES');
    expect(wsOther.getCell('D5').value).toBe('OVERALL TOTAL');
    expect(wsOther.getCell('E5').value).toBe('Source');
    expect(wsOther.getCell('E6').value).toBe('Agusan');
    expect(wsOther.getCell('E7').value).toBe('Agusan, Bankerohan, Kapatagan, Surallah, South Cotabato, Toril Market');
    expect(wsOther.getCell('E7').alignment.wrapText).toBe(true);
    expect(wsOther.getCell('E9').value).toBe('');
  });
});
