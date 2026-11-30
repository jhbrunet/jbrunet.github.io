import { create } from 'zustand';

const BAG_STORAGE_KEY = 'jb_alpine_bag_v1';

export interface BagLineItem {
  productId: string;
  variantLabel: string;
  quantity: number;
}

interface BagState {
  items: BagLineItem[];
  drawerOpen: boolean;
  hydrated: boolean;
  hydrateBag: () => void;
  addItem: (productId: string, variantLabel: string) => void;
  updateQty: (productId: string, variantLabel: string, delta: number) => void;
  removeItem: (productId: string, variantLabel: string) => void;
  clearBag: () => void;
  setDrawerOpen: (open: boolean) => void;
}

function saveBag(items: BagLineItem[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const useBagStore = create<BagState>((set) => ({
  items: [],
  drawerOpen: false,
  hydrated: false,
  hydrateBag: () => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(BAG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BagLineItem[];
        if (Array.isArray(parsed)) {
          set({
            items: parsed.filter(
              (x) =>
                x &&
                typeof x.productId === 'string' &&
                typeof x.variantLabel === 'string' &&
                typeof x.quantity === 'number' &&
                x.quantity > 0
            ),
            hydrated: true,
          });
          return;
        }
      }
    } catch {
      // Ignore corrupt storage
    }
    set({ hydrated: true });
  },
  addItem: (productId, variantLabel) =>
    set((state) => {
      const idx = state.items.findIndex(
        (i) => i.productId === productId && i.variantLabel === variantLabel
      );
      const next =
        idx >= 0
          ? state.items.map((item, i) =>
              i === idx ? { ...item, quantity: item.quantity + 1 } : item
            )
          : [...state.items, { productId, variantLabel, quantity: 1 }];
      saveBag(next);
      return { items: next, drawerOpen: true };
    }),
  updateQty: (productId, variantLabel, delta) =>
    set((state) => {
      const next = state.items
        .map((item) =>
          item.productId === productId && item.variantLabel === variantLabel
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0);
      saveBag(next);
      return { items: next };
    }),
  removeItem: (productId, variantLabel) =>
    set((state) => {
      const next = state.items.filter(
        (item) =>
          !(item.productId === productId && item.variantLabel === variantLabel)
      );
      saveBag(next);
      return { items: next };
    }),
  clearBag: () => {
    saveBag([]);
    set({ items: [] });
  },
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
}));
