import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { UrlModal } from './url-modal';
import { useGlobalState } from '../hooks/global-state';
import { Position, ViewMode } from '../lib/util';

vi.mock('../hooks/global-state', () => ({
  useGlobalState: vi.fn(),
}));

const createState = () => ({
  viewMode: ViewMode.Picture,
  visible: true,
  position: Position.TopRight,
  margin: 30,
  size: 1,
  url: 'https://netflix.com',
  controlBar: true,
});

describe('UrlModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides on mount and restores visibility on unmount', () => {
    let state = createState();
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState] as never);

    const { unmount } = render(<UrlModal closeModal={() => {}} />);

    expect(state.visible).toBe(false);

    unmount();

    expect(state.visible).toBe(true);
  });

  it('updates url and visibility when confirmed', () => {
    let state = createState();
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState] as never);

    render(<UrlModal closeModal={() => {}} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://youtube.com' } });
    fireEvent.click(screen.getByText('Confirm'));

    expect(state.url).toBe('https://youtube.com/');
    expect(state.visible).toBe(true);
  });

  it('normalizes bare hostnames on confirm', () => {
    let state = createState();
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState] as never);

    render(<UrlModal closeModal={() => {}} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'youtube.com' } });
    fireEvent.click(screen.getByText('Confirm'));

    expect(state.url).toBe('https://youtube.com/');
  });

  it('keeps the previous url when the input is not a safe http(s) url', () => {
    let state = createState();
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState] as never);

    render(<UrlModal closeModal={() => {}} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByText('Confirm'));

    expect(state.url).toBe('https://netflix.com');
    expect(state.visible).toBe(true);
  });

  it('does not cause infinite loop from unstable setGlobalState reference', () => {
    let state = createState();
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState] as never);

    render(<UrlModal closeModal={() => {}} />);

    // Should be called exactly once on mount (visible: false), not repeatedly
    expect(setGlobalState).toHaveBeenCalledTimes(1);
    expect(state.visible).toBe(false);
  });

  it('restores visibility when cancelled', () => {
    let state = createState();
    const setGlobalState = vi.fn((updater: (s: typeof state) => typeof state) => {
      state = updater(state);
    });

    vi.mocked(useGlobalState).mockReturnValue([state, setGlobalState] as never);

    render(<UrlModal closeModal={() => {}} />);
    fireEvent.click(screen.getByText('Cancel'));

    expect(state.visible).toBe(true);
    expect(state.url).toBe('https://netflix.com');
  });
});
