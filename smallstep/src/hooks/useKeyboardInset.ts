import { useEffect, useState } from 'react';

const MIN_KEYBOARD_HEIGHT = 120;

/**
 * iOS Safari는 키보드가 올라와도 100dvh를 줄이지 않는다.
 * 보이는 영역을 CSS 변수로 넘겨 입력창이 키보드 바로 위에 오게 한다.
 */
export function useKeyboardInset(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement.style;

    const update = () => {
      const isZoomed = viewport.scale > 1.01;
      const isOpen = !isZoomed && window.innerHeight - viewport.height > MIN_KEYBOARD_HEIGHT;
      if (isOpen) {
        root.setProperty('--viewport-height', `${viewport.height}px`);
        root.setProperty('--viewport-top', `${viewport.offsetTop}px`);
      } else {
        root.removeProperty('--viewport-height');
        root.removeProperty('--viewport-top');
      }
      setOpen(isOpen);
    };

    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return open;
}
