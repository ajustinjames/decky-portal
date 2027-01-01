import { findModuleExport, findVar } from '@decky/ui';

export enum UIComposition {
  Hidden = 0,
  Notification = 1,
  Overlay = 2,
  Opaque = 3,
  OverlayKeyboard = 4,
}

type UseUIComposition = (composition: UIComposition) => {
  releaseComposition: () => void;
};

const isCompositionHook = (value: unknown) => {
  if (typeof value !== 'function') return false;
  const source = value.toString();
  return (
    source.includes('AddMinimumCompositionStateRequest') &&
    source.includes('ChangeMinimumCompositionStateRequest') &&
    source.includes('RemoveMinimumCompositionStateRequest') &&
    !source.includes('m_mapCompositionStateRequests')
  );
};

// Steam's ES-module client (December 2026 on) keeps the hook private to its module, where only
// findVar can see it. Older clients export it; Decky Loader 3 has no findVar, so exports go first.
export const useUIComposition: UseUIComposition =
  findModuleExport(isCompositionHook) ?? findVar?.(isCompositionHook);

export const UICompositionProxy = () => {
  useUIComposition(UIComposition.Notification);
  return null;
};
