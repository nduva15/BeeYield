import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { toast } from 'sonner';

// Types
export interface CartItem {
    id: string;
    productId: string;
    variantId: string;
    name: string;
    description: string;
    size: string;
    price: number;
    quantity: number;
    image?: string;
    badge: string | null;
    category: string;
}

export interface CartContextType {
    items: CartItem[];
    addToCart: (item: Omit<CartItem, 'id'>) => void;
    removeFromCart: (id: string) => void;
    updateQuantity: (id: string, quantity: number) => void;
    clearCart: () => void;
    getTotalItems: () => number;
    getTotalPrice: () => number;
    isOpen: boolean;
    openCart: () => void;
    closeCart: () => void;
    toggleCart: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'beeyield_cart';

export const CartProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [items, setItems] = useState<CartItem[]>(() => {
        try {
            const savedCart = localStorage.getItem(CART_STORAGE_KEY);
            return savedCart ? (JSON.parse(savedCart) as CartItem[]) : [];
        } catch (error) {
            console.error('Error loading cart from storage:', error);
            return [];
        }
    });
    const [isOpen, setIsOpen] = useState(false);
    const [isInitialized] = useState(true);

    // Save cart to localStorage whenever items change
    useEffect(() => {
        if (isInitialized) {
            localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
        }
    }, [items, isInitialized]);

    const generateId = () => `cart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const addToCart = (item: Omit<CartItem, 'id'>) => {
        const existingItem = items.find(
            (i) => i.productId === item.productId && i.size === item.size
        );

        setItems((prevItems) => {
            const existingIndex = prevItems.findIndex(
                (i) => i.productId === item.productId && i.size === item.size
            );

            if (existingIndex >= 0) {
                return prevItems.map((prevItem, index) =>
                    index === existingIndex
                        ? { ...prevItem, quantity: prevItem.quantity + item.quantity }
                        : prevItem
                );
            }

            return [...prevItems, { ...item, id: generateId() }];
        });

        if (existingItem) {
            toast.success(`Updated ${item.name} quantity in cart!`, {
                description: `${item.size} - Now ${existingItem.quantity + item.quantity} items`,
            });
        } else {
            toast.success(`Added ${item.name} to cart!`, {
                description: `${item.size} - KES ${item.price.toLocaleString()}`,
            });
        }
    };

    const removeFromCart = (id: string) => {
        const targetItem = items.find((i) => i.id === id);
        setItems((prevItems) => prevItems.filter((i) => i.id !== id));
        if (targetItem) {
            toast.info(`Removed ${targetItem.name} from cart`);
        }
    };

    const updateQuantity = (id: string, quantity: number) => {
        if (quantity < 1) {
            removeFromCart(id);
            return;
        }
        setItems((prevItems) =>
            prevItems.map((item) =>
                item.id === id ? { ...item, quantity } : item
            )
        );
    };

    const clearCart = () => {
        setItems([]);
        toast.info('Cart cleared');
    };

    const getTotalItems = () => items.reduce((total, item) => total + item.quantity, 0);

    const getTotalPrice = () => items.reduce((total, item) => total + item.price * item.quantity, 0);

    const openCart = () => setIsOpen(true);
    const closeCart = () => setIsOpen(false);
    const toggleCart = () => setIsOpen((prev) => !prev);

    return (
        <CartContext.Provider
            value={{
                items,
                addToCart,
                removeFromCart,
                updateQuantity,
                clearCart,
                getTotalItems,
                getTotalPrice,
                isOpen,
                openCart,
                closeCart,
                toggleCart,
            }}
        >
            {children}
        </CartContext.Provider>
    );
};

export const useCart = (): CartContextType => {
    const context = useContext(CartContext);
    if (!context) {
        throw new Error('useCart must be used within a CartProvider');
    }
    return context;
};
