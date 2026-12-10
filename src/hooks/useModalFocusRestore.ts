// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef } from 'react';

export interface FocusableElementLike {
  isConnected?: boolean;
  focus: (options?: { preventScroll?: boolean }) => void;
}

/**
 * Pure guard checking whether a previously focused DOM element is still attached
 * and safe to focus when a modal dialog or backstage drawer closes.
 */
export function canRestoreFocusedElement(
  element: FocusableElementLike | null | undefined,
): element is FocusableElementLike {
  if (!element || typeof element.focus !== 'function') {
    return false;
  }
  if (element.isConnected === false) {
    return false;
  }
  return true;
}

/**
 * Captures `document.activeElement` when a studio modal/drawer opens and restores focus
 * back to that trigger element when all modals close (matching `craft-dialogs` keyboard UX).
 */
export function useModalFocusRestore(isAnyModalOpen: boolean): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    if (isAnyModalOpen && !wasOpenRef.current) {
      const active = document.activeElement;
      previousFocusRef.current = active instanceof HTMLElement ? active : null;
      wasOpenRef.current = true;
      return;
    }

    if (!isAnyModalOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (canRestoreFocusedElement(target)) {
        try {
          target.focus({ preventScroll: true });
        } catch {
          // Ignore focus errors if the element became inert/hidden
        }
      }
    }
  }, [isAnyModalOpen]);
}
