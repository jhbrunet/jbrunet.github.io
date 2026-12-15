'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { useWindowVirtualizer, type VirtualItem } from '@tanstack/react-virtual';

export interface VirtualWindowListHandle {
  scrollToIndex: (
    index: number,
    align?: 'auto' | 'center' | 'start' | 'end'
  ) => void;
}

interface VirtualWindowListProps<T> {
  items: ReadonlyArray<T>;
  estimateSize: number;
  overscan?: number;
  getItemKey: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ReactNode;
  className?: string;
  rowClassName?: string;
  role?: string;
  ariaLabel?: string;
  dataVirtualized?: string;
}

interface VirtualWindowItemProps {
  virtualRow: VirtualItem;
  scrollMargin: number;
  measureElement: (el: Element | null) => void;
  rowClassName?: string;
  children: ReactNode;
}

function VirtualWindowItem({
  virtualRow,
  scrollMargin,
  measureElement,
  rowClassName,
  children,
}: VirtualWindowItemProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const offsetY = Math.max(0, Math.round(virtualRow.start - scrollMargin));

  const setRowRef = useCallback(
    (node: HTMLDivElement | null) => {
      rowRef.current = node;
      measureElement(node);
    },
    [measureElement]
  );

  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    el.style.transform = `translate3d(0, ${offsetY}px, 0)`;
  }, [offsetY]);

  return (
    <div
      ref={setRowRef}
      data-index={virtualRow.index}
      className={rowClassName ? `hub-virtual-row ${rowClassName}` : 'hub-virtual-row'}
    >
      {children}
    </div>
  );
}

function VirtualWindowListInner<T>(
  {
    items,
    estimateSize,
    overscan = 6,
    getItemKey,
    renderItem,
    className,
    rowClassName,
    role,
    ariaLabel,
    dataVirtualized = 'true',
  }: VirtualWindowListProps<T>,
  ref: Ref<VirtualWindowListHandle>
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useEffect(() => {
    const measureMargin = () => {
      const el = containerRef.current;
      if (!el) return;
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
      setScrollMargin((prev) => (Math.abs(prev - top) >= 1 ? top : prev));
    };
    const rafId = requestAnimationFrame(measureMargin);
    window.addEventListener('resize', measureMargin, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measureMargin);
    };
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => estimateSize,
    overscan,
    scrollMargin,
    initialRect: { width: 390, height: 844 },
    getItemKey: (index) => getItemKey(items[index], index),
    useAnimationFrameWithResizeObserver: true,
    observeElementRect: (instance, cb) => {
      const win = instance.scrollElement;
      if (!win) return;
      const emit = () =>
        cb({ width: win.innerWidth, height: win.innerHeight });
      const rafId = win.requestAnimationFrame(emit);
      win.addEventListener('resize', emit, { passive: true });
      return () => {
        win.cancelAnimationFrame(rafId);
        win.removeEventListener('resize', emit);
      };
    },
    scrollToFn: (offset, { adjustments = 0, behavior }, instance) => {
      const win = instance.scrollElement;
      if (!win) return;
      const target = offset + adjustments;
      if (!behavior && target <= 0) return;
      win.scrollTo({ top: target, behavior });
    },
    measureElement: (element, entry, instance) => {
      const box = entry?.borderBoxSize?.[0];
      if (box && box.blockSize > 0) {
        return Math.round(box.blockSize);
      }
      const index = instance.indexFromElement(element);
      if (index >= 0) {
        const key = instance.options.getItemKey(index);
        const cached = instance.itemSizeCache.get(key);
        if (cached !== undefined) return cached;
      }
      return estimateSize;
    },
  });

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex: (index, align = 'auto') => {
        if (index >= 0 && index < items.length) {
          virtualizer.scrollToIndex(index, { align });
        }
      },
    }),
    [virtualizer, items.length]
  );

  const virtualItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.height = `${Math.max(0, Math.round(totalSize))}px`;
  }, [totalSize, virtualItems.length]);

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      data-virtualized={dataVirtualized}
      data-total-rows={items.length}
      className={className ? `hub-virtual-body ${className}` : 'hub-virtual-body'}
    >
      {virtualItems.map((virtualRow) => {
        const item = items[virtualRow.index];
        if (!item) return null;
        return (
          <VirtualWindowItem
            key={String(virtualRow.key)}
            virtualRow={virtualRow}
            scrollMargin={virtualizer.options.scrollMargin}
            measureElement={virtualizer.measureElement}
            rowClassName={rowClassName}
          >
            {renderItem(item, virtualRow.index)}
          </VirtualWindowItem>
        );
      })}
    </div>
  );
}

export const VirtualWindowList = forwardRef(VirtualWindowListInner) as <T>(
  props: VirtualWindowListProps<T> & { ref?: Ref<VirtualWindowListHandle> }
) => ReactElement;
