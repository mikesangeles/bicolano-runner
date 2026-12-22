"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  DEMO_CLUBS,
  DEMO_EVENTS,
  DEMO_MERCH,
  DEMO_ORDERS,
  DEMO_PHOTOGRAPHERS,
  DEMO_PHOTOS,
  DEMO_SETTINGS,
  DEMO_UNLOCK_REQUESTS
} from "@/lib/demo-data";
import {
  fetchInitialAppBundle,
  fetchMorePhotos,
  isSupabaseConfigured,
  PHOTOS_PAGE_SIZE,
  type PhotoStatRow
} from "@/lib/data";
import type {
  AppSettings,
  CartItem,
  MerchOrder,
  MerchProduct,
  MerchSize,
  Photographer,
  RaceEvent,
  RacePhoto,
  RunningClub,
  UnlockRequest
} from "@/types/database";

interface AppContextValue {
  theme: "dark" | "light";
  toggleTheme: () => void;
  isLiveSupabase: boolean;
  loadingData: boolean;
  refreshData: () => Promise<void>;
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  photographers: Photographer[];
  setPhotographers: React.Dispatch<React.SetStateAction<Photographer[]>>;
  events: RaceEvent[];
  setEvents: React.Dispatch<React.SetStateAction<RaceEvent[]>>;
  photos: RacePhoto[];
  setPhotos: React.Dispatch<React.SetStateAction<RacePhoto[]>>;
  photoStats: PhotoStatRow[];
  setPhotoStats: React.Dispatch<React.SetStateAction<PhotoStatRow[]>>;
  totalPhotosCount: number | null;
  hasMorePhotos: boolean;
  loadingMorePhotos: boolean;
  loadMorePhotos: () => Promise<void>;
  mergePhotos: (incoming: RacePhoto[]) => void;
  merch: MerchProduct[];
  setMerch: React.Dispatch<React.SetStateAction<MerchProduct[]>>;
  clubs: RunningClub[];
  setClubs: React.Dispatch<React.SetStateAction<RunningClub[]>>;
  unlockRequests: UnlockRequest[];
  setUnlockRequests: React.Dispatch<React.SetStateAction<UnlockRequest[]>>;
  orders: MerchOrder[];
  setOrders: React.Dispatch<React.SetStateAction<MerchOrder[]>>;
  recordLocalOrder: (order: MerchOrder) => void;
  cart: CartItem[];
  addToCart: (productId: string, size: MerchSize, qty: number) => void;
  updateCartQty: (index: number, delta: number) => void;
  removeCartItem: (index: number) => void;
  clearCart: () => void;
  cartOpen: boolean;
  setCartOpen: React.Dispatch<React.SetStateAction<boolean>>;
  savedPhotoIds: string[];
  toggleSavedPhoto: (id: string) => void;
  unlockedPhotoIds: string[];
  markPhotoUnlocked: (id: string) => void;
  rsvpEventIds: string[];
  toggleRsvpEvent: (id: string) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const STORAGE_CART_KEY = "br_cart_v1";
const STORAGE_SAVED_KEY = "br_saved_photos_v1";
const STORAGE_UNLOCKED_KEY = "br_unlocked_photos_v1";
const STORAGE_RSVP_KEY = "br_rsvp_events_v1";
const STORAGE_ORDERS_KEY = "br_my_orders_v1";
const STORAGE_THEME_KEY = "br_theme_v1";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const liveModeConfigured = isSupabaseConfigured();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [isLiveSupabase, setIsLiveSupabase] = useState<boolean>(liveModeConfigured);
  const [loadingData, setLoadingData] = useState<boolean>(true);

  const [settings, setSettings] = useState<AppSettings>(DEMO_SETTINGS);
  const [photographers, setPhotographers] = useState<Photographer[]>(DEMO_PHOTOGRAPHERS);
  const [events, setEvents] = useState<RaceEvent[]>(DEMO_EVENTS);
  const [photos, setPhotos] = useState<RacePhoto[]>(DEMO_PHOTOS);
  const [photoStats, setPhotoStats] = useState<PhotoStatRow[]>(() =>
    DEMO_PHOTOS.map((p) => ({
      id: p.id,
      event_id: p.event_id,
      photographer_id: p.photographer_id,
      free_downloads: p.free_downloads,
      votes: p.votes
    }))
  );
  const [totalPhotosCount, setTotalPhotosCount] = useState<number | null>(null);
  const [hasMorePhotos, setHasMorePhotos] = useState<boolean>(false);
  const [loadingMorePhotos, setLoadingMorePhotos] = useState<boolean>(false);
  const loadedFeedOffsetRef = useRef<number>(0);
  const [merch, setMerch] = useState<MerchProduct[]>(DEMO_MERCH);
  const [clubs, setClubs] = useState<RunningClub[]>(DEMO_CLUBS);
  const [unlockRequests, setUnlockRequests] = useState<UnlockRequest[]>(
    liveModeConfigured ? [] : DEMO_UNLOCK_REQUESTS
  );
  const [orders, setOrders] = useState<MerchOrder[]>(liveModeConfigured ? [] : DEMO_ORDERS);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [savedPhotoIds, setSavedPhotoIds] = useState<string[]>(
    liveModeConfigured ? [] : ["33333333-3333-4333-8333-333333333301"]
  );
  const [unlockedPhotoIds, setUnlockedPhotoIds] = useState<string[]>([]);
  const [rsvpEventIds, setRsvpEventIds] = useState<string[]>(
    liveModeConfigured ? [] : ["22222222-2222-4222-8222-222222222204"]
  );

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);
      if (savedTheme === "light" || savedTheme === "dark") {
        setTheme(savedTheme);
      }
      const rawCart = localStorage.getItem(STORAGE_CART_KEY);
      if (rawCart) setCart(JSON.parse(rawCart) as CartItem[]);
      const rawSaved = localStorage.getItem(STORAGE_SAVED_KEY);
      if (rawSaved) setSavedPhotoIds(JSON.parse(rawSaved) as string[]);
      const rawUnlocked = localStorage.getItem(STORAGE_UNLOCKED_KEY);
      if (rawUnlocked) setUnlockedPhotoIds(JSON.parse(rawUnlocked) as string[]);
      const rawRsvp = localStorage.getItem(STORAGE_RSVP_KEY);
      if (rawRsvp) setRsvpEventIds(JSON.parse(rawRsvp) as string[]);
      const rawOrders = localStorage.getItem(STORAGE_ORDERS_KEY);
      if (rawOrders) {
        const parsed = JSON.parse(rawOrders) as MerchOrder[];
        if (Array.isArray(parsed)) setOrders(parsed);
      }
    } catch {
      // Ignore storage parse failures
    }
  }, []);

  useEffect(() => {
    document.body.classList.remove("theme-dark", "theme-light");
    document.body.classList.add(theme === "dark" ? "theme-dark" : "theme-light");
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const mergePhotos = useCallback((incoming: RacePhoto[]) => {
    if (!incoming.length) return;
    setPhotos((prev) => {
      const byId = new Map<string, RacePhoto>();
      for (const row of prev) {
        byId.set(row.id, row);
      }
      let added = false;
      for (const row of incoming) {
        if (!byId.has(row.id)) {
          added = true;
        }
        byId.set(row.id, row);
      }
      if (!added) return prev;
      return Array.from(byId.values()).sort((a, b) =>
        (b.created_at || "").localeCompare(a.created_at || "")
      );
    });
  }, []);

  const refreshData = useCallback(async () => {
    setLoadingData(true);
    const bundle = await fetchInitialAppBundle();
    setSettings(bundle.settings);
    setPhotographers(bundle.photographers);
    setEvents(bundle.events);
    setPhotos(bundle.photos);
    setPhotoStats(bundle.photoStats);
    setTotalPhotosCount(bundle.totalPhotosCount);
    setHasMorePhotos(bundle.hasMorePhotos);
    loadedFeedOffsetRef.current = bundle.photos.length;
    setMerch(bundle.merch);
    setClubs(bundle.clubs);
    setIsLiveSupabase(bundle.isLive || isSupabaseConfigured());
    setLoadingData(false);
  }, []);

  const loadMorePhotos = useCallback(async () => {
    if (loadingMorePhotos || !hasMorePhotos) return;
    setLoadingMorePhotos(true);
    try {
      const res = await fetchMorePhotos(loadedFeedOffsetRef.current, PHOTOS_PAGE_SIZE);
      loadedFeedOffsetRef.current += res.photos.length;
      if (res.totalCount !== null) {
        setTotalPhotosCount(res.totalCount);
      }
      setHasMorePhotos(res.hasMore && res.photos.length > 0);
      mergePhotos(res.photos);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load more photos");
    } finally {
      setLoadingMorePhotos(false);
    }
  }, [hasMorePhotos, loadingMorePhotos, mergePhotos, showToast]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const recordLocalOrder = useCallback((order: MerchOrder) => {
    setOrders((prev) => {
      const next = [order, ...prev.filter((o) => o.order_ref !== order.order_ref)];
      try {
        localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(next.slice(0, 15)));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const persistCart = (next: CartItem[]) => {
    try {
      localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const addToCart = useCallback(
    (productId: string, size: MerchSize, qty: number) => {
      setCart((prev) => {
        const idx = prev.findIndex((x) => x.productId === productId && x.size === size);
        const next =
          idx >= 0
            ? prev.map((item, i) =>
                i === idx ? { ...item, qty: Math.min(10, item.qty + qty) } : item
              )
            : [...prev, { productId, size, qty }];
        persistCart(next);
        return next;
      });
      const product = merch.find((m) => m.id === productId);
      showToast(`Added ${qty}× ${product?.name ?? "merch"} (${size}) to cart`);
    },
    [merch, showToast]
  );

  const updateCartQty = useCallback((index: number, delta: number) => {
    setCart((prev) => {
      const next = prev
        .map((item, i) => (i === index ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0);
      persistCart(next);
      return next;
    });
  }, []);

  const removeCartItem = useCallback((index: number) => {
    setCart((prev) => {
      const next = prev.filter((_, i) => i !== index);
      persistCart(next);
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    persistCart([]);
  }, []);

  const toggleSavedPhoto = useCallback(
    (id: string) => {
      setSavedPhotoIds((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((x) => x !== id) : [id, ...prev];
        try {
          localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        showToast(exists ? "Removed from My Memories" : "Saved to My Memories");
        return next;
      });
    },
    [showToast]
  );

  const markPhotoUnlocked = useCallback((id: string) => {
    setUnlockedPhotoIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [id, ...prev];
      try {
        localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const toggleRsvpEvent = useCallback((id: string) => {
    setRsvpEventIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(STORAGE_RSVP_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        isLiveSupabase,
        loadingData,
        refreshData,
        settings,
        setSettings,
        photographers,
        setPhotographers,
        events,
        setEvents,
        photos,
        setPhotos,
        photoStats,
        setPhotoStats,
        totalPhotosCount,
        hasMorePhotos,
        loadingMorePhotos,
        loadMorePhotos,
        mergePhotos,
        merch,
        setMerch,
        clubs,
        setClubs,
        unlockRequests,
        setUnlockRequests,
        orders,
        setOrders,
        recordLocalOrder,
        cart,
        addToCart,
        updateCartQty,
        removeCartItem,
        clearCart,
        cartOpen,
        setCartOpen,
        savedPhotoIds,
        toggleSavedPhoto,
        unlockedPhotoIds,
        markPhotoUnlocked,
        rsvpEventIds,
        toggleRsvpEvent,
        toastMessage,
        showToast
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
