import { Router, getGamepadNavigationTrees } from '@decky/ui';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { useGlobalState } from '../hooks/global-state';
import { intersectRectangles } from '../lib/geometry';
import { isSafeUrl } from '../lib/url';
import { UIComposition, useUIComposition } from '../hooks/use-ui-composition';
import { BAR_WIDTH, ControlBar } from './control-bar';
import { MinimisedIndicator } from './minimised-indicator';
import {
  PICTURE_HEIGHT,
  PICTURE_WIDTH,
  Position,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  ViewMode,
} from '../lib/util';

interface BrowserProps {
  url: string;
  visible: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface BrowserHandle {
  SetVisible(visible: boolean): void;
  SetBounds(x: number, y: number, width: number, height: number): void;
}

interface BrowserViewHandle {
  GetBrowser(): BrowserHandle;
  LoadURL(url: string): void;
  Destroy(): void;
}

interface MainWindowInstance {
  CreateBrowserView(name: string): BrowserViewHandle;
}

interface NavTree {
  id?: string;
  m_Root?: {
    m_element?: {
      ownerDocument?: {
        defaultView?: DeckWindow | null;
      };
    };
  };
}

interface DeckWindow {
  document: {
    hidden: boolean;
  };
  screenLeft?: number;
  screenTop?: number;
  outerWidth?: number;
  outerHeight?: number;
}

interface BrowserHandles {
  browser: BrowserHandle;
  view: BrowserViewHandle;
}

type PortalWindow = { portal?: BrowserViewHandle };

const destroyQuietly = (view: BrowserViewHandle) => {
  try {
    view.Destroy();
  } catch (error) {
    console.error('portal: failed to destroy browser view', error);
  }
};

/**
 * Creates the BrowserView on mount and destroys it on unmount. Creation is a side effect, so it
 * lives in an effect rather than in render: a React that renders twice (StrictMode, or a future
 * Steam React) must not leak a view, and a throw from Steam must not take the overlay down.
 *
 * Call it before any effect that uses the view. React runs a component's effects in order, so on
 * every mount those effects see the view this one just created.
 */
const useBrowserView = () => {
  const handles = useRef<BrowserHandles | null>(null);

  useEffect(() => {
    // @decky/ui types CreateBrowserView with a required options argument; keep our own minimal
    // interface so the call stays exactly what Steam has been accepting at runtime.
    const root = Router.WindowStore?.GamepadUIMainWindowInstance as unknown as
      MainWindowInstance | undefined;
    if (!root) {
      return;
    }

    let view: BrowserViewHandle | undefined;
    let browser: BrowserHandle;
    try {
      view = root.CreateBrowserView('portal');
      browser = view.GetBrowser();
    } catch (error) {
      console.error('portal: failed to create browser view', error);
      if (view) {
        destroyQuietly(view);
      }
      return;
    }

    const created = { view, browser };
    handles.current = created;
    (window as unknown as PortalWindow).portal = view;

    return () => {
      handles.current = null;
      if ((window as unknown as PortalWindow).portal === created.view) {
        delete (window as unknown as PortalWindow).portal;
      }
      destroyQuietly(created.view);
    };
  }, []);

  return handles;
};

const Browser = ({ url, visible, x, y, width, height }: BrowserProps) => {
  useUIComposition(UIComposition.Notification);

  const handles = useBrowserView();

  // Bounds before visibility: when the view is shown again, it must already be in its new place.
  useEffect(() => {
    handles.current?.browser.SetBounds(x, y, width, height);
  }, [handles, x, y, width, height]);

  useEffect(() => {
    handles.current?.browser.SetVisible(visible);
  }, [handles, visible]);

  useEffect(() => {
    // Last line of defence: state can be hydrated from localStorage, so never
    // hand a non-http(s) URL to the BrowserView.
    if (isSafeUrl(url)) {
      handles.current?.view.LoadURL(url);
    }
  }, [url, handles]);

  return null;
};

const getBounds = (windowView?: DeckWindow | null) => {
  return {
    x: windowView?.screenLeft ?? 0,
    y: windowView?.screenTop ?? 0,
    width: windowView?.outerWidth ?? 0,
    height: windowView?.outerHeight ?? 0,
  };
};

const getOwnerWindow = (trees: NavTree[], id: string) => {
  return (
    trees.find((tree) => tree.id === id)?.m_Root?.m_element?.ownerDocument?.defaultView ?? null
  );
};

const getDeckComponentBounds = () => {
  const trees = getGamepadNavigationTrees() as NavTree[];

  const nav = getOwnerWindow(trees, 'MainNavMenuContainer');
  const navHidden = nav?.document.hidden ?? true;
  const navBounds = navHidden ? null : getBounds(nav);

  const qam = getOwnerWindow(trees, 'QuickAccess-NA');
  const qamHidden = qam?.document.hidden ?? true;
  const qamBounds = qamHidden ? null : getBounds(qam);

  const virtualKeyboard = getOwnerWindow(trees, 'virtual keyboard');
  const virtualKeyboardHidden = !virtualKeyboard;
  // this is a guess, gotta figure out how to inspect to keyboard DOM
  const virtualKeyboardBounds = virtualKeyboardHidden
    ? null
    : {
        x: 0,
        y: SCREEN_HEIGHT - 240,
        width: SCREEN_WIDTH,
        height: 240,
      };

  return {
    nav: navBounds,
    qam: qamBounds,
    virtualKeyboard: virtualKeyboardBounds,
  };
};

const areRectanglesEqual = (
  first: { x: number; y: number; width: number; height: number } | null,
  second: { x: number; y: number; width: number; height: number } | null,
) => {
  if (!first && !second) {
    return true;
  }

  if (!first || !second) {
    return false;
  }

  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.height === second.height
  );
};

const areDeckComponentBoundsEqual = (
  first: ReturnType<typeof getDeckComponentBounds>,
  second: ReturnType<typeof getDeckComponentBounds>,
) => {
  return (
    areRectanglesEqual(first.nav, second.nav) &&
    areRectanglesEqual(first.qam, second.qam) &&
    areRectanglesEqual(first.virtualKeyboard, second.virtualKeyboard)
  );
};

/**
 * How often to re-read where Steam's nav menu, QAM and keyboard are. Those are separate CEF windows,
 * and the keyboard only shows up as a new navigation tree, so there is no event to listen to. Each
 * tick reads the navigation trees and compares a few numbers; it re-renders only when something
 * moved. 250ms keeps the view from sitting under a window that just opened for long.
 */
export const DECK_BOUNDS_POLL_MS = 250;

type DeckComponentBounds = ReturnType<typeof getDeckComponentBounds>;

/**
 * Steam's UI bounds as an external store. `read` returns the last snapshot unless Steam's windows
 * actually moved, so React sees a stable value between changes.
 */
const createDeckBoundsStore = () => {
  let snapshot: DeckComponentBounds = getDeckComponentBounds();
  return {
    read: () => {
      const next = getDeckComponentBounds();
      if (!areDeckComponentBoundsEqual(next, snapshot)) {
        snapshot = next;
      }
      return snapshot;
    },
  };
};

/**
 * Tracks the bounds of Steam's own UI. React reads them during every render, so whatever commits
 * (including the render that shows the view again) uses the bounds of that moment, and no queued
 * update can carry older ones. Between renders, a poll asks React to re-read them, but only while
 * `active`.
 */
const useDeckComponentBounds = (active: boolean) => {
  const [store] = useState(createDeckBoundsStore);

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!active) {
        // Nothing to unsubscribe while inactive.
        return () => undefined;
      }
      const interval = setInterval(onChange, DECK_BOUNDS_POLL_MS);
      return () => clearInterval(interval);
    },
    [active],
  );

  return useSyncExternalStore(subscribe, store.read);
};

export const PortalView = () => {
  const [{ viewMode, position, size, url, visible, ...settings }] = useGlobalState();
  // Nothing on screen depends on Steam's UI bounds while the view is hidden (the URL modal or
  // position menu is open), except the minimised indicator.
  const { nav, qam, virtualKeyboard } = useDeckComponentBounds(
    visible || viewMode === ViewMode.Minimised,
  );

  const pictureWidth = PICTURE_WIDTH * size;
  const pictureHeight = PICTURE_HEIGHT * size;

  const availableBounds = [
    {
      x: 0,
      y: 0,
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
    },
  ];

  if (nav) {
    availableBounds.push({
      x: nav.width,
      y: 0,
      width: SCREEN_WIDTH - nav.width,
      height: SCREEN_HEIGHT,
    });
  }

  if (qam) {
    availableBounds.push({
      x: 0,
      y: 0,
      width: SCREEN_WIDTH - qam.width,
      height: SCREEN_HEIGHT,
    });
  }

  if (virtualKeyboard) {
    availableBounds.push({
      x: 0,
      y: 0,
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT - virtualKeyboard.height,
    });
  }

  const bounds = intersectRectangles(availableBounds) ?? {
    x: 0,
    y: 0,
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  };

  const margin = viewMode === ViewMode.Expand ? 30 : settings.margin;

  bounds.x += margin;
  bounds.y += margin;
  bounds.width -= margin * 2;
  bounds.height -= margin * 2;

  switch (viewMode) {
    case ViewMode.Expand:
      {
        // do nothing, screen is calculated initially to fullscreen
      }
      break;

    case ViewMode.Minimised:
      return (
        <>
          <Browser url={url} visible={false} x={0} y={0} width={0} height={0} />
          <MinimisedIndicator position={position} bounds={bounds} />
        </>
      );

    case ViewMode.Picture:
      {
        switch (position) {
          case Position.Top:
            {
              bounds.x += bounds.width / 2 - pictureWidth / 2;
            }
            break;
          case Position.TopRight:
            {
              bounds.x += bounds.width - pictureWidth;
            }
            break;
          case Position.Right:
            {
              bounds.x += bounds.width - pictureWidth;
              bounds.y += bounds.height / 2 - pictureHeight / 2;
            }
            break;
          case Position.BottomRight:
            {
              bounds.x += bounds.width - pictureWidth;
              bounds.y += bounds.height - pictureHeight;
            }
            break;
          case Position.Bottom:
            {
              bounds.x += bounds.width / 2 - pictureWidth / 2;
              bounds.y += bounds.height - pictureHeight;
            }
            break;
          case Position.BottomLeft:
            {
              bounds.y += bounds.height - pictureHeight;
            }
            break;
          case Position.Left:
            {
              bounds.y += bounds.height / 2 - pictureHeight / 2;
            }
            break;
          case Position.TopLeft:
            {
              // do nothing, screen is calculated initially to top left
            }
            break;
        }

        bounds.width = pictureWidth;
        bounds.height = pictureHeight;
      }
      break;
  }

  const showControlBar = settings.controlBar;

  const barOnLeft =
    viewMode === ViewMode.Picture &&
    (position === Position.TopRight ||
      position === Position.Right ||
      position === Position.BottomRight);

  const barSide = barOnLeft ? 'left' : 'right';

  const shrinkForBar = showControlBar && viewMode === ViewMode.Expand;
  const barX = barOnLeft
    ? bounds.x - BAR_WIDTH
    : bounds.x + bounds.width - (shrinkForBar ? BAR_WIDTH : 0);
  const browserX = bounds.x;
  const browserWidth = shrinkForBar ? bounds.width - BAR_WIDTH : bounds.width;

  return (
    <>
      <Browser
        url={url}
        visible={visible}
        x={browserX}
        y={bounds.y}
        width={browserWidth}
        height={bounds.height}
      />
      {visible && showControlBar && (
        <ControlBar
          x={barX}
          y={bounds.y}
          height={bounds.height}
          side={barSide}
          viewMode={viewMode}
        />
      )}
    </>
  );
};

export const PortalViewOuter = () => {
  const [{ viewMode }] = useGlobalState();

  if (viewMode === ViewMode.Closed) {
    return null;
  }

  return <PortalView />;
};
