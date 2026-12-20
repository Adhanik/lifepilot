import { useEffect, useRef } from 'react';
import { registerActionScreen, type ActionScreen } from './action-navigation';
export function useActionScreen(screen: ActionScreen) {
  const current = useRef(screen); current.current = screen;
  useEffect(() => registerActionScreen(() => current.current), []);
}
