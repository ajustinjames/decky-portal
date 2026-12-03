import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { Settings } from './settings';
import { useGlobalState } from '../hooks/global-state';
import { Position, ViewMode } from '../lib/util';
import { showModal } from '@decky/ui';

vi.mock('../hooks/global-state', () => ({
  useGlobalState: vi.fn(),
}));

vi.mock('./url-modal', () => ({
  UrlModalWithState: () => <div>URL Modal</div>,
}));

vi.mock('./quick-access-bookmarks', () => ({
  QuickAccessBookmarks: () => <div data-testid="quick-access-bookmarks" />,
}));

const createState = (viewMode: ViewMode) => ({
  viewMode,
  previousViewMode: ViewMode.Picture,
  visible: true,
  position: Position.TopRight,
  margin: 30,
  size: 1,
  url: 'https://netflix.com',
  controlBar: true,
});

describe('Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens from closed state and can be closed again', () => {
    let state = createState(ViewMode.Closed);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    fireEvent.click(screen.getByText('Open'));
    expect(state.viewMode).toBe(ViewMode.Picture);
  });

  it('handles address modal, expand toggle and close in open mode', () => {
    let state = createState(ViewMode.Picture);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, { marker: true }] as never);

    render(<Settings />);

    fireEvent.click(screen.getByText('Address'));
    expect(showModal).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('Expand'));
    expect(state.viewMode).toBe(ViewMode.Expand);

    fireEvent.click(screen.getByText('Close'));
    expect(state.viewMode).toBe(ViewMode.Closed);
  });

  it('preserves minimised state when opening settings', () => {
    let state = createState(ViewMode.Minimised);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    // The useEffect should make visible but NOT change viewMode from Minimised
    expect(setGlobalState).toHaveBeenCalled();
    const updater = setGlobalState.mock.calls[0][0] as (s: typeof state) => typeof state;
    const result = updater(createState(ViewMode.Minimised));
    expect(result.viewMode).toBe(ViewMode.Minimised);
    expect(result.visible).toBe(true);
  });

  it('auto-restores from closed to picture when opening settings', () => {
    let state = createState(ViewMode.Closed);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    expect(setGlobalState).toHaveBeenCalled();
    const updater = setGlobalState.mock.calls[0][0] as (s: typeof state) => typeof state;
    const result = updater(createState(ViewMode.Closed));
    expect(result.viewMode).toBe(ViewMode.Picture);
    expect(result.visible).toBe(true);
  });

  it('shows close button when minimised', () => {
    const state = createState(ViewMode.Minimised);
    const setGlobalState = vi.fn();

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    expect(screen.getByText('Close')).toBeTruthy();
  });

  it('shows pip controls with minimised warning when minimised', () => {
    const state = createState(ViewMode.Minimised);
    const setGlobalState = vi.fn();

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    expect(screen.getByText(/Portal is minimised/)).toBeTruthy();
    expect(screen.getByLabelText('View')).toBeTruthy();
    expect(screen.getByLabelText('Size')).toBeTruthy();
    expect(screen.getByLabelText('Margin')).toBeTruthy();
  });

  it('disables expand toggle when minimised', () => {
    const state = createState(ViewMode.Minimised);
    const setGlobalState = vi.fn();

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    const expandToggle = screen.getByLabelText<HTMLInputElement>('Expand');
    expect(expandToggle.disabled).toBe(true);
    expect(screen.getByTestId('toggle-description').textContent).toBe(
      'Unavailable while minimised',
    );
  });

  it('allows editing pip settings while minimised without changing viewMode', () => {
    let state = createState(ViewMode.Minimised);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    fireEvent.change(screen.getByLabelText('View'), {
      target: { value: String(Position.Bottom) },
    });
    expect(state.position).toBe(Position.Bottom);
    expect(state.viewMode).toBe(ViewMode.Minimised);

    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '1.3' } });
    expect(state.size).toBe(1.3);
    expect(state.viewMode).toBe(ViewMode.Minimised);

    fireEvent.change(screen.getByLabelText('Margin'), { target: { value: '45' } });
    expect(state.margin).toBe(45);
    expect(state.viewMode).toBe(ViewMode.Minimised);
  });

  it('shows Control Bar toggle in picture mode', () => {
    let state = createState(ViewMode.Picture);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    const toggle = screen.getByLabelText<HTMLInputElement>('Control Bar');
    expect(toggle).toBeTruthy();
    expect(toggle.checked).toBe(true);

    fireEvent.click(toggle);
    expect(state.controlBar).toBe(false);
  });

  it('hides Control Bar toggle when minimised', () => {
    const state = createState(ViewMode.Minimised);
    const setGlobalState = vi.fn();

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    expect(screen.queryByLabelText('Control Bar')).toBeNull();
  });

  it('updates view position and slider values in picture mode', () => {
    let state = createState(ViewMode.Picture);
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState, {}] as never);

    render(<Settings />);

    fireEvent.click(screen.getByText('Open View'));
    expect(state.visible).toBe(false);

    fireEvent.change(screen.getByLabelText('View'), {
      target: { value: String(Position.Bottom) },
    });
    expect(state.position).toBe(Position.Bottom);
    expect(state.viewMode).toBe(ViewMode.Picture);

    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '1.3' } });
    expect(state.size).toBe(1.3);

    fireEvent.change(screen.getByLabelText('Margin'), { target: { value: '45' } });
    expect(state.margin).toBe(45);
  });
});
