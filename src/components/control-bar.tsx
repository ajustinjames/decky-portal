import { useEffect, useRef } from 'react';
import { FaCompress, FaExpand, FaSearchPlus, FaTimes, FaWindowMinimize } from 'react-icons/fa';

import { useGlobalState } from '../hooks/global-state';
import { useAutoHide } from '../hooks/use-auto-hide';
import { ViewMode } from '../lib/util';

const SIZE_STEPS = [0.7, 1.0, 1.3];

interface ControlBarProps {
  x: number;
  y: number;
  height: number;
  side: 'left' | 'right';
  viewMode: ViewMode;
}

export const BAR_WIDTH = 48;
const BUTTON_SIZE = 44;
const COLLAPSED_LINE_WIDTH = 5;
const COLLAPSED_TAP_WIDTH = 16;

export const ControlBar = ({ x, y, height, side, viewMode }: ControlBarProps) => {
  const [{ size }, setState] = useGlobalState();
  const autoHide = useAutoHide();
  const prevViewModeRef = useRef(viewMode);

  const alwaysShow = viewMode === ViewMode.Expand;
  const expanded = alwaysShow || autoHide.expanded;
  const { show, onInteraction } = autoHide;

  useEffect(() => {
    if (prevViewModeRef.current !== viewMode) {
      prevViewModeRef.current = viewMode;
      show();
    }
  }, [viewMode, show]);

  const withInteraction = (handler: () => void) => () => {
    onInteraction();
    handler();
  };

  const toggleExpand = () => {
    setState((s) => ({
      ...s,
      viewMode: viewMode === ViewMode.Expand ? ViewMode.Picture : ViewMode.Expand,
    }));
  };

  const minimise = () => {
    setState((s) => ({
      ...s,
      previousViewMode: s.viewMode,
      viewMode: ViewMode.Minimised,
    }));
  };

  const close = () => {
    setState((s) => ({
      ...s,
      viewMode: ViewMode.Closed,
      visible: false,
    }));
  };

  const cycleSize = () => {
    const currentIndex = SIZE_STEPS.findIndex((s) => Math.abs(s - size) < 0.01);
    const nextIndex = (currentIndex + 1) % SIZE_STEPS.length;
    setState((s) => ({
      ...s,
      size: SIZE_STEPS[nextIndex],
    }));
  };

  const buttonStyle = {
    background: 'none',
    border: 'none',
    color: 'white',
    cursor: 'pointer',
    width: BUTTON_SIZE,
    minHeight: BUTTON_SIZE,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
  };

  const collapsedLineHeight = Math.round(height * 0.4);

  // When collapsed, shrink touch area and offset toward the PiP edge.
  // side='right' means bar is right of PiP → hug left edge (closest to PiP).
  // side='left' means bar is left of PiP → hug right edge (closest to PiP).
  const collapsedX = side === 'left' ? x + BAR_WIDTH - COLLAPSED_TAP_WIDTH : x;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: collapsed bar is a touch target; the buttons inside handle focus and keys.
    // biome-ignore lint/a11y/useKeyWithClickEvents: tapping only expands the bar; its buttons take key and gamepad input.
    <div
      data-testid="control-bar"
      style={{
        position: 'absolute',
        zIndex: 7001,
        left: expanded ? x : collapsedX,
        top: y,
        width: expanded ? BAR_WIDTH : COLLAPSED_TAP_WIDTH,
        height,
        display: 'flex',
        flexDirection: 'column',
        cursor: expanded ? undefined : 'pointer',
      }}
      onClick={expanded ? undefined : show}
    >
      {expanded ? (
        <div
          data-testid="control-bar-backdrop"
          style={{
            background: 'rgba(40, 40, 40, 0.6)',
            borderRadius: BAR_WIDTH / 2,
            flex: '0 1 auto',
            minHeight: 0,
            boxSizing: 'border-box',
            overflowY: 'auto',
            overflowX: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            padding: `${BAR_WIDTH / 2}px 0`,
            transition: 'opacity 200ms ease',
            opacity: 1,
          }}
        >
          {viewMode === ViewMode.Picture && (
            <button
              type="button"
              aria-label="Cycle Size"
              style={buttonStyle}
              onClick={withInteraction(cycleSize)}
            >
              <FaSearchPlus />
            </button>
          )}
          <button
            type="button"
            aria-label="Expand"
            style={buttonStyle}
            onClick={withInteraction(toggleExpand)}
          >
            {viewMode === ViewMode.Picture ? <FaExpand /> : <FaCompress />}
          </button>
          <button
            type="button"
            aria-label="Minimise"
            style={buttonStyle}
            onClick={withInteraction(minimise)}
          >
            <FaWindowMinimize />
          </button>
          <button
            type="button"
            aria-label="Close"
            style={buttonStyle}
            onClick={withInteraction(close)}
          >
            <FaTimes />
          </button>
        </div>
      ) : (
        <div
          data-testid="control-bar-collapsed"
          style={{
            width: COLLAPSED_LINE_WIDTH,
            height: collapsedLineHeight,
            background: 'rgba(40, 40, 40, 0.6)',
            borderRadius: COLLAPSED_LINE_WIDTH / 2,
            margin: 'auto',
            transition: 'opacity 200ms ease',
            opacity: 1,
          }}
        />
      )}
    </div>
  );
};
