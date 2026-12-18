import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { addWishlistItem, getWishlist, removeWishlistItem } from '@/services/shopService';

export interface WishlistItem {
    id: string; // This is the product ID
    name: string;
    description: string;
    price: number;
    image?: string;
    category: string;
    badge: string | null;
    inStock: boolean;
    added_at?: string;
}

interface WishlistContextType {
    items: WishlistItem[];
    addToWishlist: (item: WishlistItem) => void;
    removeFromWishlist: (id: string) => void;
    clearWishlist: () => void;
    isInWishlist: (id: string) => boolean;
    toggleWishlist: (item: WishlistItem) => void;
}

const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

const WISHLIST_STORAGE_KEY = 'beeyield_wishlist';

const readLocalWishlist = (): WishlistItem[] => {
    try {
        const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

export const WishlistProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [items, setItems] = useState<WishlistItem[]>(() => readLocalWishlist());
    const [isInitialized, setIsInitialized] = useState(false);

    const hydrateWishlist = useCallback(async (signal?: AbortSignal) => {
        try {
            if (!supabase) {
                if (!signal?.aborted) {
                    setItems(readLocalWishlist());
                    setIsInitialized(true);
                }
                return;
            }

            const { data: { session } } = await supabase.auth.getSession();
            if (signal?.aborted) return;

            if (session?.access_token) {
                const backendItems = await getWishlist();
                if (signal?.aborted) return;

                const deduped = Array.from(
                    new Map(backendItems.map((item) => [item.id, item])).values()
                );
                setItems(deduped);
            } else {
                setItems(readLocalWishlist());
            }
        } catch (error: any) {
            if (error?.name !== 'AbortError') {
                console.warn('Backend wishlist hydration failed, falling back to local cache:', error);
            }
        } finally {
            if (!signal?.aborted) {
                setIsInitialized(true);
            }
        }
    }, []);

    // Hydrate deterministically on mount and on auth state changes
    useEffect(() => {
        const controller = new AbortController();
        void hydrateWishlist(controller.signal);

        if (!supabase) {
            return () => controller.abort();
        }

        const { data: authListener } = supabase.auth.onAuthStateChange(() => {
            void hydrateWishlist();
        });

        return () => {
            controller.abort();
            authListener?.subscription?.unsubscribe();
        };
    }, [hydrateWishlist]);

    // Save wishlist to localStorage whenever items change after initialization
    useEffect(() => {
        if (isInitialized) {
            try {
                localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(items));
            } catch (error) {
                console.warn('Failed to persist wishlist locally:', error);
            }
        }
    }, [items, isInitialized]);

    const addToWishlist = async (item: WishlistItem) => {
        const alreadyExists = items.some((i) => i.id === item.id);
        if (alreadyExists) return;

        const nextItem: WishlistItem = {
            ...item,
            added_at: item.added_at || new Date().toISOString(),
        };

        setItems((prevItems) => {
            if (prevItems.some((i) => i.id === item.id)) {
                return prevItems;
            }
            return [...prevItems, nextItem];
        });
        toast.success(`Added ${item.name} to wishlist!`);

        // Deterministic remote add (only if authenticated)
        try {
            if (!supabase) return;
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.access_token) {
                await addWishlistItem(nextItem);
            }
        } catch (e) {
            console.warn('Could not sync wishlist add to backend:', e);
        }
    };

    const removeFromWishlist = async (id: string) => {
        const existingItem = items.find((i) => i.id === id);
        if (!existingItem) return;

        setItems((prevItems) => prevItems.filter((i) => i.id !== id));
        toast.info(`Removed ${existingItem.name} from wishlist`);

        // Deterministic remote remove (only if authenticated)
        try {
            if (!supabase) return;
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.access_token) {
                await removeWishlistItem(id);
            }
        } catch (e) {
            console.warn('Could not sync wishlist remove to backend:', e);
        }
    };

    const clearWishlist = () => {
        setItems([]);
        toast.info('Wishlist cleared');
        try {
            localStorage.removeItem(WISHLIST_STORAGE_KEY);
        } catch (_) {}
    };

    const isInWishlist = (id: string) => {
        return items.some((item) => item.id === id);
    };

    const toggleWishlist = (item: WishlistItem) => {
        if (isInWishlist(item.id)) {
            void removeFromWishlist(item.id);
        } else {
            void addToWishlist(item);
        }
    };

    return (
        <WishlistContext.Provider
            value={{
                items,
                addToWishlist,
                removeFromWishlist,
                clearWishlist,
                isInWishlist,
                toggleWishlist,
            }}
        >
            {children}
        </WishlistContext.Provider>
    );
};

export const useWishlist = (): WishlistContextType => {
    const context = useContext(WishlistContext);
    if (!context) {
        throw new Error('useWishlist must be used within a WishlistProvider');
    }
    return context;
};
