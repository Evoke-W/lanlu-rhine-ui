'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RhineMobius2DLogo } from '@/components/rhine-ui/RhineMobiusLogos';
import { getAuthBearerHeaders, syncSessionCookieFromStorage } from '@/lib/auth/session-token';

/**
 * 侧栏缩略图。
 *
 * 阅读器页面的 metadata 通常没有预生成缩略图（thumb_asset_id=0），旧实现直接
 * 用全尺寸页面原图当缩略图。一张 6336px 宽的漫画大图解码后约 240MB 内存，
 * 侧栏同时渲染十几张就会把浏览器渲染进程压垮（图片解码失败、显示错乱、
 * 甚至 "Aw, Snap" 崩溃）。原生客户端用 Glide 按控件尺寸降采样解码没有此问题。
 *
 * 这里用 createImageBitmap 的 resizeWidth 在解码阶段直接降采样，并把结果
 * 转成小尺寸 blob URL 渲染，内存占用与显示尺寸同量级。
 */

const CACHE_LIMIT = 300;
// src -> 已生成的小图 blob URL
const thumbCache = new Map<string, string>();
// src -> 进行中的生成任务，避免同一 URL 重复下载/解码
const inflight = new Map<string, Promise<string | null>>();

function cacheSet(key: string, url: string) {
  thumbCache.set(key, url);
  if (thumbCache.size > CACHE_LIMIT) {
    const oldestKey = thumbCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldUrl = thumbCache.get(oldestKey);
      thumbCache.delete(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
    }
  }
}

async function buildDownscaledThumbnail(src: string, targetWidth: number): Promise<string | null> {
  syncSessionCookieFromStorage();
  const response = await fetch(src, { credentials: 'include', headers: getAuthBearerHeaders() });
  if (!response.ok) {
    return null;
  }
  const blob = await response.blob();

  // 不支持 decode-time resize 的环境直接返回 null，由调用方回退到原图
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const resizeWidth = Math.max(32, Math.min(512, Math.round(targetWidth * dpr)));

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, {
      resizeWidth,
      resizeQuality: 'low',
      imageOrientation: 'from-image',
    } as ImageBitmapOptions);
  } catch {
    // 不支持 decode-time resize 时不要退化成全尺寸解码（那正是要避免的内存问题），
    // 交给调用方回退到原生 <img>。
    return null;
  }

  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 });
    return URL.createObjectURL(outBlob);
  } finally {
    bitmap.close();
  }
}

function getOrCreateThumbnail(src: string, targetWidth: number): Promise<string | null> {
  const cacheKey = `${Math.round(targetWidth)}|${src}`;
  const cached = thumbCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(cacheKey);
  if (pending) return pending;

  const task = buildDownscaledThumbnail(src, targetWidth)
    .then((url) => {
      if (url) cacheSet(cacheKey, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(cacheKey);
    });
  inflight.set(cacheKey, task);
  return task;
}

export function ReaderSidebarThumb({
  src,
  alt,
  widthPx,
  className,
  draggable,
  onThumbLoaded,
}: {
  src: string;
  alt: string;
  widthPx: number;
  className: string;
  draggable?: boolean;
  onThumbLoaded: (image: HTMLImageElement) => void;
}) {
  // 预生成缩略图（server-side thumbnail）无需降采样，直接走原生 img
  const needsDownscale = src.includes('/page?');
  const [objectUrl, setObjectUrl] = useState<string | null>(() => {
    if (!needsDownscale) return null;
    return thumbCache.get(`${Math.round(widthPx)}|${src}`) || null;
  });
  const [failed, setFailed] = useState(false);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [settledOutSrc, setSettledOutSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onThumbLoadedRef = useRef(onThumbLoaded);
  useEffect(() => {
    onThumbLoadedRef.current = onThumbLoaded;
  }, [onThumbLoaded]);

  useEffect(() => {
    setFailed(false);
    if (!needsDownscale) {
      setObjectUrl(null);
      return;
    }
    const cached = thumbCache.get(`${Math.round(widthPx)}|${src}`);
    if (cached) {
      setObjectUrl(cached);
      return;
    }
    setObjectUrl(null);
    let cancelled = false;
    getOrCreateThumbnail(src, widthPx).then((url) => {
      if (cancelled) return;
      if (url) {
        setObjectUrl(url);
      } else {
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [needsDownscale, src, widthPx]);

  // 降采样失败时回退到原图，保持旧行为可用
  const finalSrc = needsDownscale ? (objectUrl || (failed ? src : '')) : src;
  const imgLoaded = Boolean(finalSrc && loadedSrc === finalSrc);
  const logoSettledOut = Boolean(finalSrc && settledOutSrc === finalSrc);

  // Synchronously detect already-cached / blob-decoded <img> so the loading logo can NEVER remain stuck on top
  useLayoutEffect(() => {
    if (!finalSrc) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(finalSrc);
      onThumbLoadedRef.current(el);
    }
  }, [finalSrc]);

  useEffect(() => {
    if (!imgLoaded || !finalSrc) return;
    const timer = window.setTimeout(() => setSettledOutSrc(finalSrc), 230);
    return () => window.clearTimeout(timer);
  }, [finalSrc, imgLoaded]);

  const logoWidth = Math.min(72, Math.max(46, Math.round(widthPx * 0.56)));

  return (
    <div className="relative h-full w-full overflow-hidden">
      {!logoSettledOut ? (
        <div
          aria-hidden="true"
          data-thumb-loader={imgLoaded ? 'exiting' : 'active'}
          className={`pointer-events-none absolute inset-0 z-[1] flex items-center justify-center transition-[opacity,transform] duration-[220ms] ease-out ${
            imgLoaded ? 'opacity-0 -translate-y-1.5 scale-95' : 'opacity-100 translate-y-0 scale-100'
          }`}
        >
          <div className="rhine-thumb-logo-enter">
            <RhineMobius2DLogo width={logoWidth} surface="auto" accent="orange" active={!imgLoaded} />
          </div>
        </div>
      ) : null}

      {finalSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={finalSrc}
          alt={alt}
          className={`${className} transition-opacity duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          decoding="async"
          draggable={draggable}
          onLoad={(e) => {
            setLoadedSrc(finalSrc);
            onThumbLoadedRef.current(e.currentTarget);
          }}
        />
      ) : null}
    </div>
  );
}
