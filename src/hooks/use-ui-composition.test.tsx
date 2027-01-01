import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

type Filter = (value: unknown) => boolean;

const steam = vi.hoisted(() => ({
  exports: [] as unknown[],
  vars: [] as unknown[],
  hasFindVar: true,
}));

vi.mock('@decky/ui', () => ({
  findModuleExport: (filter: Filter) => steam.exports.find(filter),
  // Decky Loader 3 (@decky/ui 4) has no findVar.
  get findVar() {
    return steam.hasFindVar ? (filter: Filter) => steam.vars.find(filter) : undefined;
  },
}));

const requested = vi.fn();

// Matched by source text, like Steam's minified hook.
function compositionHook(composition: number) {
  requested(composition);
  return 'AddMinimumCompositionStateRequest ChangeMinimumCompositionStateRequest RemoveMinimumCompositionStateRequest';
}

// Steam's store class mentions the same methods but isn't the hook.
class CompositionStore {
  m_mapCompositionStateRequests = new Map();
  AddMinimumCompositionStateRequest() {}
  ChangeMinimumCompositionStateRequest() {}
  RemoveMinimumCompositionStateRequest() {}
}

const decoys = ['not-a-function', () => 'not-a-match', CompositionStore];

describe('useUIComposition', () => {
  beforeEach(() => {
    vi.resetModules();
    requested.mockClear();
    steam.exports = decoys;
    steam.vars = decoys;
    steam.hasFindVar = true;
  });

  it('finds the hook when Steam keeps it private to a module', async () => {
    steam.vars = [...decoys, compositionHook];
    const { useUIComposition } = await import('./use-ui-composition');

    expect(useUIComposition).toBe(compositionHook);
  });

  it('finds an exported hook on Decky Loader 3, which has no findVar', async () => {
    steam.exports = [...decoys, compositionHook];
    steam.hasFindVar = false;
    const { useUIComposition } = await import('./use-ui-composition');

    expect(useUIComposition).toBe(compositionHook);
  });

  it('still loads on Decky Loader 3 when no export matches', async () => {
    steam.hasFindVar = false;
    const { useUIComposition } = await import('./use-ui-composition');

    expect(useUIComposition).toBeUndefined();
  });

  it('proxy requests notification composition', async () => {
    steam.vars = [compositionHook];
    const { UICompositionProxy, UIComposition } = await import('./use-ui-composition');

    render(<UICompositionProxy />);

    expect(requested).toHaveBeenCalledWith(UIComposition.Notification);
  });
});
