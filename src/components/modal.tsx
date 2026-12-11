import type React from 'react';
import type { StateManager } from 'cotton-box';
import type { ModalRootProps } from '@decky/ui';

import { type State, GlobalContext } from '../hooks/global-state';

type ModalContext<P> = P & {
  value: StateManager<State>;
};

export const modalWithState = <P extends ModalRootProps>(Component: React.FC<P>) => {
  return ({ value, ...props }: ModalContext<P>) => (
    <GlobalContext.Provider value={value}>
      <Component {...(props as unknown as P)} />
    </GlobalContext.Provider>
  );
};
