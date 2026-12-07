/**
 * Portão do app: sem cadastro, só as telas de boas-vindas, conta e cadastro ficam
 * acessíveis. `enterApp` leva ao diário assim que o cadastro existir (espera a tela
 * liberar, para não cair de volta nas boas-vindas).
 */
import { createContext, useContext } from 'react';

export interface GateValue {
  hasProfile: boolean;
  enterApp: () => void;
}

export const GateContext = createContext<GateValue>({ hasProfile: false, enterApp: () => {} });

export function useGate(): GateValue {
  return useContext(GateContext);
}
