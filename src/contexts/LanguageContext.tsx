'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import zhMessages from '../../messages/zh.json';
import enMessages from '../../messages/en.json';

type Language = 'zh' | 'en';
type TranslationParams = Record<string, string | number | boolean | null | undefined>;
type TranslationMessages = { [key: string]: string | TranslationMessages };

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
  messages: TranslationMessages;
}

const messages: Record<Language, TranslationMessages> = {
  zh: zhMessages as TranslationMessages,
  en: enMessages as TranslationMessages,
};

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const HALF_SCRAMBLE = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789/+-_#';
const FULL_SCRAMBLE = 'ＡＢＣＤＥＦＧＨＪＫＬＭＮＰＱＲＳＴＵＶＷＸＹＺ０１２３４５６７８９／＋－＿＃';
const GEO_SCRAMBLE = '●〇□■';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'SVG', 'CODE', 'PRE']);

function charVisualUnits(ch: string): number {
  return ch.charCodeAt(0) > 127 ? 2 : 1;
}

function stringVisualUnits(str: string): number {
  let u = 0;
  for (let i = 0; i < str.length; i += 1) {
    u += charVisualUnits(str[i]);
  }
  return u;
}

function trimToVisualUnits(str: string, maxUnits: number): string {
  let u = 0;
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const cu = charVisualUnits(str[i]);
    if (u + cu > maxUnits) break;
    out += str[i];
    u += cu;
  }
  return out;
}

function pickWaveGlyph(isWide: boolean, seed: number): string {
  if (isWide) {
    if (seed % 10 === 0) return GEO_SCRAMBLE[seed % GEO_SCRAMBLE.length];
    return FULL_SCRAMBLE[seed % FULL_SCRAMBLE.length];
  }
  return HALF_SCRAMBLE[seed % HALF_SCRAMBLE.length];
}

function collectVisibleTextNodes(): Map<Text, string> {
  const snapshot = new Map<Text, string>();
  if (typeof document === 'undefined' || !document.body) return snapshot;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    const parent = textNode.parentElement;
    const val = textNode.nodeValue ?? '';
    if (
      parent &&
      !SKIP_TAGS.has(parent.tagName) &&
      !parent.closest('[data-no-lang-morph]') &&
      val.trim().length > 0 &&
      val.length <= 96
    ) {
      snapshot.set(textNode, val);
    }
    node = walker.nextNode();
  }
  return snapshot;
}

function resolveMessage(source: TranslationMessages, key: string): string | null {
  const keys = key.split('.');
  let current: string | TranslationMessages = source;

  for (const segment of keys) {
    if (typeof current === 'string') {
      return null;
    }

    const next: string | TranslationMessages | undefined = current[segment];
    if (next === undefined) {
      return null;
    }
    current = next;
  }

  return typeof current === 'string' ? current : null;
}

function interpolateMessage(template: string, params?: TranslationParams): string {
  if (!params) {
    return template;
  }

  let result = template;
  Object.keys(params).forEach((param) => {
    result = result.replace(new RegExp(`{${param}}`, 'g'), String(params[param]));
  });
  return result;
}

function resolveInitialLanguage(): Language {
  if (typeof window === 'undefined') {
    return 'zh';
  }
  const savedLanguage = window.localStorage.getItem('language');
  if (savedLanguage === 'zh' || savedLanguage === 'en') {
    return savedLanguage;
  }
  return window.navigator.language.toLowerCase().startsWith('en') ? 'en' : 'zh';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(resolveInitialLanguage);
  const morphRafRef = useRef<number>(0);
  const activeTargetsRef = useRef<Array<{ node: Text; to: string }>>([]);

  const cancelActiveMorph = useCallback(() => {
    if (morphRafRef.current && typeof window !== 'undefined') {
      window.cancelAnimationFrame(morphRafRef.current);
      morphRafRef.current = 0;
    }
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.rhineLangMorphing;
    }
    for (const item of activeTargetsRef.current) {
      if (item.node.isConnected) {
        item.node.nodeValue = item.to;
      }
    }
    activeTargetsRef.current = [];
  }, []);

  const setLanguage = useCallback(
    (nextLang: Language) => {
      if (nextLang === language) return;
      if (typeof window === 'undefined') {
        setLanguageState(nextLang);
        return;
      }

      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        setLanguageState(nextLang);
        return;
      }

      cancelActiveMorph();
      const before = collectVisibleTextNodes();

      flushSync(() => {
        setLanguageState(nextLang);
      });

      // Match text nodes whose content changed after language switch
      const targets: Array<{ node: Text; from: string; to: string; maxUnits: number }> = [];
      before.forEach((oldVal, textNode) => {
        if (!textNode.isConnected) return;
        const newVal = textNode.nodeValue ?? '';
        if (!newVal.trim() || newVal === oldVal || newVal.length > 96) return;
        const maxUnits = Math.max(stringVisualUnits(oldVal), stringVisualUnits(newVal));
        targets.push({ node: textNode, from: oldVal, to: newVal, maxUnits });
      });

      if (targets.length === 0) return;

      // Suspend only SVG dispersion readback during the 380ms text-scramble wave (keeping pure-GPU blur 100% active)
      // so glass cards NEVER flicker on text mutations; true background RGB dispersion re-engages on settle.
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.rhineLangMorphing = 'true';
      }

      activeTargetsRef.current = targets.map(({ node, to }) => ({ node, to }));
      const durationMs = 380;
      const startAt = performance.now();
      let lastPaint = 0;

      const tick = (now: number) => {
        const p = Math.min(1, (now - startAt) / durationMs);
        if (p >= 1) {
          for (const item of targets) {
            if (item.node.isConnected) item.node.nodeValue = item.to;
          }
          if (typeof document !== 'undefined') {
            delete document.documentElement.dataset.rhineLangMorphing;
          }
          morphRafRef.current = 0;
          activeTargetsRef.current = [];
          return;
        }

        if (!lastPaint || now - lastPaint >= 32) {
          lastPaint = now;
          const frameTick = Math.floor(now / 36);
          for (let tIdx = 0; tIdx < targets.length; tIdx += 1) {
            const { node, from, to, maxUnits } = targets[tIdx];
            if (!node.isConnected) continue;

            // Rolling L->R wave: [settled new prefix] + [2..3 char scrambling window] + [remaining old suffix]
            // Constrained to `maxUnits` visual width so switching NEVER triggers extra line wraps or page jump.
            const newCount = Math.floor(p * to.length);
            const settledPrefix = to.slice(0, newCount);
            const windowLen = Math.min(3, Math.max(2, Math.round(to.length * 0.25)));
            const oldStart = Math.min(from.length, Math.floor(p * from.length) + windowLen);
            const oldSuffix = from.slice(oldStart);

            const targetIsWide = (to.charCodeAt(Math.min(newCount, Math.max(0, to.length - 1))) || 65) > 127;
            let wave = '';
            const remainingBudget = Math.max(
              0,
              maxUnits - stringVisualUnits(settledPrefix) - stringVisualUnits(oldSuffix)
            );
            const maxWaveChars = Math.min(windowLen, Math.max(1, Math.floor(remainingBudget / (targetIsWide ? 2 : 1))));
            for (let k = 0; k < maxWaveChars; k += 1) {
              const seed = (tIdx * 17 + k * 11 + frameTick * 7) & 0xff;
              wave += pickWaveGlyph(targetIsWide && remainingBudget >= (k + 1) * 2, seed);
            }

            const composed = settledPrefix + wave + oldSuffix;
            node.nodeValue =
              stringVisualUnits(composed) <= maxUnits
                ? composed
                : trimToVisualUnits(composed, maxUnits);
          }
        }

        morphRafRef.current = window.requestAnimationFrame(tick);
      };

      morphRafRef.current = window.requestAnimationFrame(tick);
    },
    [cancelActiveMorph, language]
  );

  useEffect(() => {
    return () => {
      cancelActiveMorph();
    };
  }, [cancelActiveMorph]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    localStorage.setItem('language', language);
    document.documentElement.lang = language;
    window.dispatchEvent(new CustomEvent('languagechange', { detail: language }));
  }, [language]);

  const t = (key: string, params?: TranslationParams): string => {
    const value = resolveMessage(messages[language], key) ?? resolveMessage(messages.zh, key) ?? key;
    return interpolateMessage(value, params);
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, messages: messages[language] }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);

  if (typeof window === 'undefined' && process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true') {
    const fallbackT = (key: string, params?: TranslationParams): string => {
      const value = resolveMessage(messages.zh, key) ?? key;
      return interpolateMessage(value, params);
    };

    return {
      language: 'zh' as Language,
      setLanguage: () => {},
      t: fallbackT,
      messages: zhMessages,
    };
  }

  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
