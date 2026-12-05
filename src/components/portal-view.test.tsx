import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { Router } from '@decky/ui';

import { DECK_BOUNDS_POLL_MS, PortalView, PortalViewOuter } from './portal-view';
import { useGlobalState } from '../hooks/global-state';
import { Position, ViewMode } from '../lib/util';

const getGamepadNavigationTrees = vi.fn();
const createBrowserView = vi.fn();
const setVisible = vi.fn();
const setBounds = vi.fn();
const loadURL = vi.fn();
const destroy = vi.fn();
const useUIComposition = vi.fn();

vi.mock('../hooks/global-state', () => ({
  useGlobalState: vi.fn(),
}));

vi.mock('./minimised-indicator', () => ({
  MinimisedIndicator: ({
    position,
    bounds,
  }: {
    position: number;
    bounds: { x: number; y: number; width: number; height: number };
  }) => (
    <div
      data-testid="minimised-indicator"
      data-position={position}
      data-bounds-x={bounds.x}
      data-bounds-width={bounds.width}
    />
  ),
}));

vi.mock('../hooks/use-ui-composition', () => ({
  UIComposition: {
    Notification: 1,
  },
  useUIComposition: (...args: unknown[]) => useUIComposition(...args),
}));

vi.mock('@decky/ui', () => ({
  Router: {
    WindowStore: {
      GamepadUIMainWindowInstance: {
        CreateBrowserView: (...args: unknown[]) => createBrowserView(...args),
      },
    },
  },
  getGamepadNavigationTrees: (...args: unknown[]) => getGamepadNavigationTrees(...args),
}));

const createState = (viewMode: ViewMode, position = Position.TopRight, margin = 20) => ({
  viewMode,
  previousViewMode: ViewMode.Picture,
  visible: true,
  position,
  margin,
  size: 1,
  url: 'https://netflix.com',
  controlBar: true,
});

const qamTree = {
  id: 'QuickAccess-NA',
  m_Root: {
    m_element: {
      ownerDocument: {
        defaultView: {
          document: { hidden: false },
          screenLeft: 0,
          screenTop: 0,
          outerWidth: 200,
          outerHeight: 534,
        },
      },
    },
  },
};

// BAR_WIDTH = 48
// PICTURE_WIDTH = 854 * 0.4 = 341.6
// PICTURE_HEIGHT = 341.6 / 1.85 ≈ 184.6486
// Bar extends outside PiP bounds, so browserWidth = pictureWidth = 341.6

describe('PortalView and PortalViewOuter', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    createBrowserView.mockReturnValue({
      GetBrowser: () => ({
        SetVisible: setVisible,
        SetBounds: setBounds,
      }),
      LoadURL: loadURL,
      Destroy: destroy,
    });

    getGamepadNavigationTrees.mockReturnValue([]);
  });

  it('returns null from outer component when closed', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Closed)] as never);

    const { container } = render(<PortalViewOuter />);

    expect(container).toBeEmptyDOMElement();
    expect(createBrowserView).not.toHaveBeenCalled();
  });

  it('renders portal view from outer component when open', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);

    render(<PortalViewOuter />);

    expect(createBrowserView).toHaveBeenCalledTimes(1);
  });

  it('creates browser view when minimised (keeps it alive) and renders indicator', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Minimised)] as never);

    const { container } = render(<PortalViewOuter />);

    expect(createBrowserView).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="minimised-indicator"]')).toBeTruthy();
  });

  it('sets bounds to 0x0 and hides browser when minimised', async () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Minimised)] as never);

    render(<PortalView />);

    await waitFor(() => {
      expect(setBounds).toHaveBeenCalled();
    });

    const [x, y, width, height] = setBounds.mock.calls[setBounds.mock.calls.length - 1];
    expect(x).toBe(0);
    expect(y).toBe(0);
    expect(width).toBe(0);
    expect(height).toBe(0);
    expect(setVisible).toHaveBeenCalledWith(false);
  });

  it('renders gracefully when decky main window instance is unavailable', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);

    // The real type is a read-only getter; the mock is a plain object we can swap out.
    const windowStore = Router.WindowStore as unknown as { GamepadUIMainWindowInstance: unknown };
    const original = windowStore.GamepadUIMainWindowInstance;
    windowStore.GamepadUIMainWindowInstance = undefined;

    try {
      const { container } = render(<PortalView />);
      expect(container.querySelector('[data-testid="control-bar"]')).toBeTruthy();
      expect(createBrowserView).not.toHaveBeenCalled();
    } finally {
      windowStore.GamepadUIMainWindowInstance = original;
    }
  });

  it('creates browser view and updates visibility, url, and bounds in picture mode', async () => {
    vi.mocked(useGlobalState).mockReturnValue([
      createState(ViewMode.Picture, Position.TopRight, 20),
    ] as never);

    const { unmount } = render(<PortalView />);

    await waitFor(() => {
      expect(setVisible).toHaveBeenCalledWith(true);
      expect(loadURL).toHaveBeenCalledWith('https://netflix.com');
      expect(setBounds).toHaveBeenCalled();
    });

    // TopRight → bar extends outside, browserX = bounds.x = 492.4
    const [x, y, width, height] = setBounds.mock.calls[setBounds.mock.calls.length - 1];
    expect(x).toBeCloseTo(492.4, 3);
    expect(y).toBeCloseTo(20, 3);
    expect(width).toBeCloseTo(341.6, 3);
    expect(height).toBeCloseTo(184.6486, 3);

    unmount();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(useUIComposition).toHaveBeenCalledWith(1);
  });

  it('uses expanded layout margin and deck component bounds intersection', async () => {
    getGamepadNavigationTrees.mockReturnValue([
      {
        id: 'MainNavMenuContainer',
        m_Root: {
          m_element: {
            ownerDocument: {
              defaultView: {
                document: { hidden: false },
                screenLeft: 0,
                screenTop: 0,
                outerWidth: 100,
                outerHeight: 534,
              },
            },
          },
        },
      },
      {
        id: 'QuickAccess-NA',
        m_Root: {
          m_element: {
            ownerDocument: {
              defaultView: {
                document: { hidden: false },
                screenLeft: 0,
                screenTop: 0,
                outerWidth: 200,
                outerHeight: 534,
              },
            },
          },
        },
      },
      {
        id: 'virtual keyboard',
        m_Root: {
          m_element: {
            ownerDocument: {
              defaultView: {
                document: { hidden: false },
              },
            },
          },
        },
      },
    ]);

    vi.mocked(useGlobalState).mockReturnValue([
      createState(ViewMode.Expand, Position.BottomRight, 10),
    ] as never);

    render(<PortalView />);

    await waitFor(() => {
      expect(setBounds).toHaveBeenCalled();
    });

    // Expand mode → bar shrinks browser width: browserWidth = 494 - 48 = 446
    const [x, y, width, height] = setBounds.mock.calls[setBounds.mock.calls.length - 1];
    expect(x).toBe(130);
    expect(y).toBe(30);
    expect(width).toBe(446);
    expect(height).toBe(234);
  });

  it.each([
    // Bar extends outside PiP bounds, browserX = bounds.x, browserWidth = 341.6
    [Position.Top, 256.2, 20],
    [Position.TopRight, 492.4, 20],
    [Position.Right, 492.4, 174.6757],
    [Position.BottomRight, 492.4, 329.3514],
    [Position.Bottom, 256.2, 329.3514],
    [Position.BottomLeft, 20, 329.3514],
    [Position.Left, 20, 174.6757],
    [Position.TopLeft, 20, 20],
  ])('places picture mode correctly for position %s', async (position, expectedX, expectedY) => {
    vi.mocked(useGlobalState).mockReturnValue([
      createState(ViewMode.Picture, position as Position, 20),
    ] as never);

    render(<PortalView />);

    await waitFor(() => {
      expect(setBounds).toHaveBeenCalled();
    });

    const [x, y, width, height] = setBounds.mock.calls[setBounds.mock.calls.length - 1];
    expect(x).toBeCloseTo(expectedX, 3);
    expect(y).toBeCloseTo(expectedY, 3);
    expect(width).toBeCloseTo(341.6, 3);
    expect(height).toBeCloseTo(184.6486, 3);
  });

  it('hides control bar when visible is false', () => {
    const state = createState(ViewMode.Picture);
    state.visible = false;
    vi.mocked(useGlobalState).mockReturnValue([state] as never);

    const { container } = render(<PortalView />);

    expect(container.querySelector('[data-testid="control-bar"]')).toBeNull();
  });

  it('shows control bar when visible is true', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);

    const { container } = render(<PortalView />);

    expect(container.querySelector('[data-testid="control-bar"]')).toBeTruthy();
  });

  it('updates deck component bounds only when interval polling detects changes', async () => {
    vi.useFakeTimers();

    let qamOpen = false;
    getGamepadNavigationTrees.mockImplementation(() => (qamOpen ? [qamTree] : []));

    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);

    try {
      render(<PortalView />);

      expect(setBounds).toHaveBeenCalled();
      const initialCalls = setBounds.mock.calls.length;

      act(() => {
        vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS);
      });
      expect(setBounds).toHaveBeenCalledTimes(initialCalls);

      qamOpen = true;
      act(() => {
        vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS);
      });
      expect(setBounds).toHaveBeenCalledTimes(initialCalls + 1);
      const [x] = setBounds.mock.calls[setBounds.mock.calls.length - 1];
      expect(x).toBeCloseTo(854 - 200 - 20 - 341.6, 3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides control bar when controlBar is false', () => {
    const state = createState(ViewMode.Picture);
    state.controlBar = false;
    vi.mocked(useGlobalState).mockReturnValue([state] as never);

    const { container } = render(<PortalView />);

    expect(container.querySelector('[data-testid="control-bar"]')).toBeNull();
  });

  it('keeps same bounds when polling returns equal non-null rectangles', () => {
    vi.useFakeTimers();

    getGamepadNavigationTrees.mockReturnValue([
      {
        id: 'QuickAccess-NA',
        m_Root: {
          m_element: {
            ownerDocument: {
              defaultView: {
                document: { hidden: false },
                screenLeft: 0,
                screenTop: 0,
                outerWidth: 200,
                outerHeight: 534,
              },
            },
          },
        },
      },
    ]);

    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);

    try {
      render(<PortalView />);

      const initialCalls = setBounds.mock.calls.length;

      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(setBounds).toHaveBeenCalledTimes(initialCalls);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('BrowserView lifecycle', () => {
  const portalWindow = window as unknown as { portal?: unknown };

  beforeEach(() => {
    vi.clearAllMocks();
    delete portalWindow.portal;
    getGamepadNavigationTrees.mockReturnValue([]);
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);
  });

  const fakeView = () => {
    const view = {
      browser: { SetVisible: vi.fn(), SetBounds: vi.fn() },
      LoadURL: vi.fn(),
      Destroy: vi.fn(),
      GetBrowser: () => view.browser,
    };
    return view;
  };

  it('keeps exactly one live view when React runs effects twice (StrictMode)', () => {
    const first = fakeView();
    const second = fakeView();
    createBrowserView.mockReturnValueOnce(first).mockReturnValueOnce(second);

    const { unmount } = render(
      <StrictMode>
        <PortalView />
      </StrictMode>,
    );

    expect(createBrowserView).toHaveBeenCalledTimes(2);
    expect(first.Destroy).toHaveBeenCalledTimes(1);
    expect(second.Destroy).not.toHaveBeenCalled();
    // The surviving view gets the full set-up, not just the one React threw away.
    expect(second.LoadURL).toHaveBeenCalledWith('https://netflix.com');
    expect(second.browser.SetVisible).toHaveBeenCalledWith(true);
    expect(second.browser.SetBounds).toHaveBeenCalled();
    expect(portalWindow.portal).toBe(second);

    unmount();
    expect(second.Destroy).toHaveBeenCalledTimes(1);
    expect(portalWindow.portal).toBeUndefined();
  });

  it('renders without a view when Steam throws while creating it', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    createBrowserView.mockImplementation(() => {
      throw new Error('no view for you');
    });

    try {
      const { container } = render(<PortalView />);

      expect(container.querySelector('[data-testid="control-bar"]')).toBeTruthy();
      expect(consoleError).toHaveBeenCalledWith(
        'portal: failed to create browser view',
        expect.any(Error),
      );
      expect(portalWindow.portal).toBeUndefined();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('destroys a half-created view when GetBrowser throws', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = fakeView();
    view.GetBrowser = () => {
      throw new Error('no browser');
    };
    createBrowserView.mockReturnValue(view);

    try {
      render(<PortalView />);

      expect(view.Destroy).toHaveBeenCalledTimes(1);
      expect(view.LoadURL).not.toHaveBeenCalled();
      expect(portalWindow.portal).toBeUndefined();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('survives Destroy throwing on unmount', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = fakeView();
    view.Destroy.mockImplementation(() => {
      throw new Error('already gone');
    });
    createBrowserView.mockReturnValue(view);

    try {
      const { unmount } = render(<PortalView />);

      expect(() => unmount()).not.toThrow();
      expect(consoleError).toHaveBeenCalledWith(
        'portal: failed to destroy browser view',
        expect.any(Error),
      );
      expect(portalWindow.portal).toBeUndefined();
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('Steam UI bounds polling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    createBrowserView.mockReturnValue({
      GetBrowser: () => ({ SetVisible: setVisible, SetBounds: setBounds }),
      LoadURL: loadURL,
      Destroy: destroy,
    });
    getGamepadNavigationTrees.mockReturnValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const hidden = (viewMode: ViewMode) => ({ ...createState(viewMode), visible: false });

  it('pauses while the view is hidden and catches up as soon as it is shown again', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);
    const { rerender } = render(<PortalView />);

    // Polling while shown.
    getGamepadNavigationTrees.mockClear();
    act(() => {
      vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS);
    });
    expect(getGamepadNavigationTrees).toHaveBeenCalled();

    // Hidden, e.g. the URL modal or position menu opened: the running poll stops.
    vi.mocked(useGlobalState).mockReturnValue([hidden(ViewMode.Picture)] as never);
    rerender(<PortalView />);
    getGamepadNavigationTrees.mockClear();

    act(() => {
      vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS * 4);
    });
    expect(getGamepadNavigationTrees).not.toHaveBeenCalled();

    // The QAM opened while the view was hidden.
    getGamepadNavigationTrees.mockReturnValue([qamTree]);
    vi.mocked(useGlobalState).mockReturnValue([
      createState(ViewMode.Picture, Position.TopRight, 20),
    ] as never);
    setBounds.mockClear();
    setVisible.mockClear();
    rerender(<PortalView />);

    // Read straight away, without waiting for the next tick, and placed before it is shown: the
    // view moves left of the QAM exactly once, and only then becomes visible.
    expect(setBounds).toHaveBeenCalledTimes(1);
    const [x] = setBounds.mock.calls[0];
    expect(x).toBeCloseTo(854 - 200 - 20 - 341.6, 3);
    expect(setVisible).toHaveBeenCalledTimes(1);
    expect(setVisible).toHaveBeenCalledWith(true);
    expect(setBounds.mock.invocationCallOrder[0]).toBeLessThan(
      setVisible.mock.invocationCallOrder[0],
    );

    getGamepadNavigationTrees.mockClear();
    act(() => {
      vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS);
    });
    expect(getGamepadNavigationTrees).toHaveBeenCalled();
  });

  it('places the view with the bounds Steam reports when it renders, not those of an earlier poll', () => {
    vi.mocked(useGlobalState).mockReturnValue([
      createState(ViewMode.Picture, Position.TopRight, 20),
    ] as never);
    const { rerender } = render(<PortalView />);

    // The QAM opens and Portal re-renders for its own reasons before the next poll tick, e.g. the
    // view is hidden and shown again. The render itself must pick the QAM up.
    getGamepadNavigationTrees.mockReturnValue([qamTree]);
    setBounds.mockClear();
    vi.mocked(useGlobalState).mockReturnValue([
      { ...createState(ViewMode.Picture, Position.TopRight, 20), size: 1.0001 },
    ] as never);
    rerender(<PortalView />);

    const [x] = setBounds.mock.calls[setBounds.mock.calls.length - 1];
    expect(x).toBeCloseTo(854 - 200 - 20 - 341.6 * 1.0001, 3);
  });

  it('keeps polling while minimised so the indicator stays clear of Steam UI', () => {
    vi.mocked(useGlobalState).mockReturnValue([hidden(ViewMode.Minimised)] as never);
    render(<PortalView />);
    getGamepadNavigationTrees.mockClear();

    act(() => {
      vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS);
    });
    expect(getGamepadNavigationTrees).toHaveBeenCalled();
  });

  it('stops polling on unmount', () => {
    vi.mocked(useGlobalState).mockReturnValue([createState(ViewMode.Picture)] as never);
    const { unmount } = render(<PortalView />);
    unmount();
    getGamepadNavigationTrees.mockClear();

    act(() => {
      vi.advanceTimersByTime(DECK_BOUNDS_POLL_MS * 4);
    });
    expect(getGamepadNavigationTrees).not.toHaveBeenCalled();
  });
});
