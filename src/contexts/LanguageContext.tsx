import React, { createContext, useCallback, useContext, useMemo, useState, ReactNode } from 'react';
import { translations, LanguageCode } from '@/lib/translations';

interface LanguageContextType {
    language: LanguageCode;
    setLanguage: (lang: LanguageCode) => void;
    t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [language, setLanguage] = useState<LanguageCode>(() => {
        const savedLang = localStorage.getItem('language') as LanguageCode;
        return savedLang && translations[savedLang] ? savedLang : 'EN';
    });

    React.useEffect(() => {
        if (typeof document !== 'undefined') {
            document.documentElement.lang = language.toLowerCase();
        }
    }, [language]);

    const updateLanguage = useCallback((lang: LanguageCode) => {
        try {
            localStorage.setItem('language', lang);
        } catch {
            // ignore storage errors
        }
        React.startTransition(() => {
            setLanguage((prev) => (prev === lang ? prev : lang));
        });
    }, []);

    const t = useCallback((key: string) => {
        return translations[language]?.[key] || translations.EN[key] || key;
    }, [language]);

    const value = useMemo(() => ({ language, setLanguage: updateLanguage, t }), [language, updateLanguage, t]);

    return (
        <LanguageContext.Provider value={value}>
            {children}
        </LanguageContext.Provider>
    );
};

const useLanguage = () => {
    const context = useContext(LanguageContext);
    if (context === undefined) {
        throw new Error('useLanguage must be used within a LanguageProvider');
    }
    return context;
};

export { LanguageProvider, useLanguage };
