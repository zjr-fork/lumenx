"use client";

/**
 * Liquid-glass enhancement for existing media-facing surfaces.
 *
 * This is an opt-in surface decorator, not a component system: it tags
 * existing DOM nodes, samples readable static media underneath them, and
 * attaches Chromium-only SVG displacement filters when the surface is safe.
 */
import { useSettingsStore } from "@/store/settingsStore";

type ThemeMode = "light" | "dark";
type InkMode = "light" | "dark";

type SurfaceTarget = {
  selector: string;
  key: string;
  lens?: boolean;
};

type RGB = { r: number; g: number; b: number };
type BackdropStats = {
  luminance: number;
  rgb: RGB;
  texture: number;
  chroma: number;
  readableImage: boolean;
};

type DisplacementMap = {
  dataUrl: string;
  maxOffset: number;
};

type SurfaceRecord = {
  element: HTMLElement;
  key: string;
  lens: boolean;
  svg?: SVGSVGElement;
  filter?: SVGFilterElement;
  image?: SVGFEImageElement;
  filterId?: string;
  lensRevision: number;
  materialAnimation?: Animation;
};

const SURFACES: SurfaceTarget[] = [
  // Settings sections sit over the Atelier bloom/grain wallpaper.
  { selector: "section.glass-panel.atelier-card", key: "settings-section", lens: false },

  // Project/library thumbnail controls and their contextual menu.
  { selector: ".atelier-proj-card button[aria-pressed]", key: "project-star", lens: false },
  { selector: ".atelier-proj-card .atelier-badge", key: "project-status", lens: false },
  { selector: ".atelier-proj-card [role='menu']", key: "project-actions-menu", lens: false },
  { selector: ".atelier-proj-card span.w-12.h-12", key: "project-preview-action", lens: false },
  { selector: ".glass-panel > span.absolute.right-2.top-2", key: "asset-shared-badge", lens: false },

  // Playground image/video card overlays (not the metadata footer below media).
  { selector: ".atelier-asset-card > div.relative > div.absolute.top-2.left-2 > span", key: "result-media-badge", lens: false },
  { selector: ".atelier-asset-card > div.relative > span.absolute.top-2.right-2", key: "result-saved-badge", lens: false },
  { selector: ".atelier-asset-card > div.relative > div.absolute.bottom-0 button", key: "result-media-action", lens: false },

  // The only lens candidate: 36px previous/next controls over a static image.
  { selector: ".fixed.inset-4 button.w-9.h-9", key: "detail-image-navigation", lens: true },

  // Comparison labels overlay active video; the dialog is animated, so CSS glass only.
  { selector: "[role='dialog'][class*='left-1/2'][class*='top-1/2'] > div.grid > div.relative > div.absolute.left-2.top-2", key: "compare-video-top-label", lens: false },
  { selector: "[role='dialog'][class*='left-1/2'][class*='top-1/2'] > div.grid > div.relative > div.absolute.bottom-2.left-2", key: "compare-video-bottom-label", lens: false },

  // Lightbox UI overlays can be over a live video or animated dialog; CSS glass only.
  { selector: "[role='dialog'] > div.absolute.right-4.top-4 button.h-9", key: "lightbox-toolbar-control", lens: false },
  { selector: "[role='dialog'] a.h-9.w-9", key: "lightbox-toolbar-link", lens: false },
  { selector: "[role='dialog'] button.h-12.w-12", key: "lightbox-navigation", lens: false },
  { selector: "[role='dialog'] > div.rounded-full.border", key: "lightbox-counter", lens: false },

  // Toasts float over arbitrary page content; their semantic/error tint is retained.
  { selector: ".fixed.bottom-4.right-4 > div[class*='w-[340px]']", key: "toast-card", lens: false },

  // Shared preview controls sit on static images or live video; all are CSS-only
  // because the magnifier is under 32px and the play affordances animate.
  { selector: "button.absolute.right-1.top-1.h-6.w-6", key: "preview-magnifier", lens: false },
  { selector: "div.absolute.inset-0.grid.place-items-center > div.grid.h-9.w-9", key: "preview-video-play", lens: false },
  { selector: "div.absolute.inset-0.grid.place-items-center > div.grid.h-11.w-11", key: "shot-video-play", lens: false },

  // Existing variant selector overlays on image viewers.
  { selector: "div.relative.w-full > div.absolute.bottom-2.left-2 > div.flex.items-center", key: "variant-zoom-hint", lens: false },
  { selector: "div.relative.w-full > div.absolute.inset-0.bg-overlay.z-10.backdrop-blur-sm", key: "variant-generating-overlay", lens: false },

  // Storyboard first-frame status badge, over the frame thumbnail.
  { selector: "div.w-full.aspect-video.relative > div.absolute.bottom-2.left-2", key: "storyboard-frame-status", lens: false },

  // Legacy AssetGrid hover overlay on generated image cards; it fades on hover.
  { selector: ".columns-2 .group.relative > div.absolute.inset-0.bg-gradient-to-t", key: "asset-grid-image-overlay", lens: false },

  // VideoCreator: labels, selection scrims and controls over frame thumbnails.
  { selector: ".grid-cols-1 > div.group.relative.aspect-video > div.absolute.inset-0.bg-overlay", key: "video-creator-frame-hover", lens: false },
  { selector: ".grid-cols-1 > div.group.relative.aspect-video > div.absolute.top-1.left-1", key: "video-creator-frame-number", lens: false },
  { selector: ".grid-cols-1 > div.group.relative.aspect-video > button.absolute.bottom-1.right-1", key: "video-creator-frame-action", lens: false },
  { selector: "div.relative.w-24.aspect-video > button.absolute.top-1.right-1", key: "video-creator-selected-image-remove", lens: false },
  { selector: "div.relative.aspect-video.bg-surface > div.absolute.inset-0.flex.items-center.justify-center.bg-overlay", key: "video-creator-image-loading", lens: false },

  // VideoAssembly numbered labels sit over moving video or still-frame thumbnails.
  { selector: "div.w-48.aspect-video.relative > div.absolute.top-2.left-2", key: "video-assembly-frame-number", lens: false },

  // Asset inspector's floating star/close controls; its mobile panel is a drawer.
  { selector: "aside.atelier-reveal > div.relative > button.absolute.top-3.left-3", key: "asset-inspector-star", lens: false },
  { selector: "aside.atelier-reveal > div.relative > button.absolute.top-3.right-3.w-8.h-8", key: "asset-inspector-close", lens: false },
  { selector: "aside.fixed.inset-0.z-50.w-full.atelier-reveal", key: "asset-inspector-panel", lens: false },

  // Character workbench reverse-generation note overlays its reference image.
  { selector: "div.bg-overlay.backdrop-blur-md.rounded-xl.p-6[class~='border-primary/30']", key: "character-upload-hint", lens: false },

  // Asset drawer is a sliding panel over the busy workbench; CSS glass only.
  { selector: ".fixed.inset-y-0.right-0.w-80.z-50", key: "asset-drawer", lens: false },

  // Input/result labels in the Studio video comparison strip.
  { selector: "div.flex.h-32.relative.group > div.relative > div.absolute.top-2", key: "video-queue-media-label", lens: false },

  // The task queue drawer slides over busy Studio content, so it stays CSS-only.
  { selector: "aside[aria-label='Task queue']", key: "task-queue-drawer", lens: false },
];

const MAP_CACHE = new Map<string, Promise<DisplacementMap>>();
const BACKGROUND_IMAGE_CACHE = new Map<string, Promise<HTMLImageElement | null>>();
let nextFilterId = 0;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isLightTheme(theme: string): boolean {
  return theme.endsWith("light");
}

function getThemeMode(theme: string): ThemeMode {
  return isLightTheme(theme) ? "light" : "dark";
}

function applyThemeScale(): void {
  const state = useSettingsStore.getState();
  const scale = isLightTheme(state.theme) ? state.glassTintLight : state.glassTintDark;
  document.documentElement.style.setProperty("--liquid-glass-tint-scale", String(clamp(scale, 0, 1.5)));
}

function ignoreSurfaceCandidate(candidate: Element, surface: HTMLElement): boolean {
  return candidate === surface || surface.contains(candidate) || candidate.contains(surface);
}

function getVisibleImageSource(candidate: Element): HTMLImageElement | HTMLCanvasElement | null {
  if (candidate instanceof HTMLImageElement) {
    return candidate.complete && candidate.naturalWidth > 0 && candidate.naturalHeight > 0
      ? candidate
      : null;
  }
  if (candidate instanceof HTMLCanvasElement && candidate.width > 0 && candidate.height > 0) {
    return candidate;
  }
  return null;
}

function extractCssImageUrl(backgroundImage: string): string | null {
  const match = backgroundImage.match(/url\((?:"|')?(.*?)(?:"|')?\)/i);
  return match?.[1] ?? null;
}

function loadBackgroundImage(url: string): Promise<HTMLImageElement | null> {
  const cached = BACKGROUND_IMAGE_CACHE.get(url);
  if (cached) return cached;

  const pending = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
    if (typeof image.decode === "function") {
      image.decode().then(() => resolve(image)).catch(() => resolve(null));
    }
  });
  BACKGROUND_IMAGE_CACHE.set(url, pending);
  return pending;
}

type ImageCandidate = {
  source: HTMLImageElement | HTMLCanvasElement;
  box: DOMRect;
  fit: string;
  position: string;
};

async function findImageCandidate(surface: HTMLElement, x: number, y: number): Promise<ImageCandidate | "video" | null> {
  const stack = document.elementsFromPoint(x, y);
  for (const candidate of stack) {
    if (ignoreSurfaceCandidate(candidate, surface)) continue;

    // The Atelier grain is a decorative noise layer, not the wallpaper's scene color.
    if (candidate.classList.contains("atelier-page-grain")) continue;

    if (candidate instanceof HTMLVideoElement) {
      return "video";
    }

    const visibleImage = getVisibleImageSource(candidate);
    if (visibleImage) {
      const style = getComputedStyle(candidate);
      return {
        source: visibleImage,
        box: candidate.getBoundingClientRect(),
        fit: candidate instanceof HTMLImageElement ? style.objectFit : "fill",
        position: candidate instanceof HTMLImageElement ? style.objectPosition : "50% 50%",
      };
    }

    const style = getComputedStyle(candidate);
    const url = extractCssImageUrl(style.backgroundImage);
    if (url) {
      const backgroundImage = await loadBackgroundImage(url);
      if (backgroundImage) {
        return {
          source: backgroundImage,
          box: candidate.getBoundingClientRect(),
          fit: style.backgroundSize.includes("contain") ? "contain" : "cover",
          position: style.backgroundPosition,
        };
      }
      return null;
    }
  }
  return null;
}

function parsePosition(value: string): { x: number; y: number } {
  const parts = value.split(/\s+/);
  const parse = (part: string | undefined): number => {
    if (!part) return 0.5;
    if (part.endsWith("%")) return clamp(parseFloat(part) / 100, 0, 1);
    if (part === "left" || part === "top") return 0;
    if (part === "right" || part === "bottom") return 1;
    return 0.5;
  };
  return { x: parse(parts[0]), y: parse(parts[1] ?? parts[0]) };
}

function mapPointToImage(
  candidate: ImageCandidate,
  clientX: number,
  clientY: number
): { x: number; y: number } {
  const sourceWidth = candidate.source instanceof HTMLImageElement
    ? candidate.source.naturalWidth
    : candidate.source.width;
  const sourceHeight = candidate.source instanceof HTMLImageElement
    ? candidate.source.naturalHeight
    : candidate.source.height;
  const box = candidate.box;
  if (!box.width || !box.height || !sourceWidth || !sourceHeight) return { x: -1, y: -1 };

  const fit = candidate.fit;
  let drawWidth = box.width;
  let drawHeight = box.height;
  if (fit === "cover" || fit === "contain") {
    const scale = fit === "cover"
      ? Math.max(box.width / sourceWidth, box.height / sourceHeight)
      : Math.min(box.width / sourceWidth, box.height / sourceHeight);
    drawWidth = sourceWidth * scale;
    drawHeight = sourceHeight * scale;
  }

  const position = parsePosition(candidate.position);
  const drawLeft = box.left + (box.width - drawWidth) * position.x;
  const drawTop = box.top + (box.height - drawHeight) * position.y;
  const x = ((clientX - drawLeft) / drawWidth) * sourceWidth;
  const y = ((clientY - drawTop) / drawHeight) * sourceHeight;
  return {
    x: clamp(x, 0, sourceWidth - 1),
    y: clamp(y, 0, sourceHeight - 1),
  };
}

const samplerCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
if (samplerCanvas) {
  samplerCanvas.width = 1;
  samplerCanvas.height = 1;
}

function readPixel(candidate: ImageCandidate, x: number, y: number): RGB | null {
  if (!samplerCanvas) return null;
  const context = samplerCanvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const point = mapPointToImage(candidate, x, y);
  if (point.x < 0 || point.y < 0) return null;
  try {
    context.clearRect(0, 0, 1, 1);
    context.drawImage(candidate.source, point.x, point.y, 1, 1, 0, 0, 1, 1);
    const pixel = context.getImageData(0, 0, 1, 1).data;
    return { r: pixel[0], g: pixel[1], b: pixel[2] };
  } catch {
    // Tainted canvases (CORS) and inaccessible sources must use dense theme tint.
    return null;
  }
}

function rgbLuminance(rgb: RGB): number {
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

function calculateBackdropStats(samples: RGB[]): BackdropStats | null {
  if (samples.length !== 15) return null;
  const ranked = samples
    .map((rgb) => ({ rgb, luminance: rgbLuminance(rgb) }))
    .sort((a, b) => a.luminance - b.luminance);
  const trimmed = ranked.slice(2, -2);
  const average = trimmed.reduce(
    (total, point) => ({
      r: total.r + point.rgb.r / trimmed.length,
      g: total.g + point.rgb.g / trimmed.length,
      b: total.b + point.rgb.b / trimmed.length,
    }),
    { r: 0, g: 0, b: 0 }
  );
  const chroma = trimmed.reduce((total, point) => {
    const maximum = Math.max(point.rgb.r, point.rgb.g, point.rgb.b);
    const minimum = Math.min(point.rgb.r, point.rgb.g, point.rgb.b);
    return total + (maximum - minimum) / 255 / trimmed.length;
  }, 0);
  return {
    luminance: rgbLuminance(average),
    rgb: average,
    texture: ranked[ranked.length - 1].luminance - ranked[0].luminance,
    chroma,
    readableImage: true,
  };
}

async function sampleBackdrop(surface: HTMLElement): Promise<BackdropStats | null> {
  const rect = surface.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const samples: RGB[] = [];

  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 5; column += 1) {
      const x = rect.left + rect.width * ((column + 0.5) / 5);
      const y = rect.top + rect.height * ((row + 0.5) / 3);
      const candidate = await findImageCandidate(surface, x, y);
      if (!candidate || candidate === "video") return null;
      const rgb = readPixel(candidate, x, y);
      if (!rgb) return null;
      samples.push(rgb);
    }
  }
  return calculateBackdropStats(samples);
}

function getStoredInk(theme: string, key: string): InkMode | null {
  try {
    const stored = localStorage.getItem("lumenx-liquid-glass:ink:" + theme + ":" + key);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

function saveInk(theme: string, key: string, ink: InkMode): void {
  try {
    localStorage.setItem("lumenx-liquid-glass:ink:" + theme + ":" + key, ink);
  } catch {
    // Storage may be disabled; the in-memory decision still works.
  }
}

function chooseInk(luminance: number, previous: InkMode | null, themeMode: ThemeMode): InkMode {
  if (themeMode === "dark") return "light";
  if (previous === "light" && luminance < 0.55) return "light";
  if (previous === "dark" && luminance > 0.45) return "dark";
  return luminance < 0.5 ? "light" : "dark";
}

function densityForBackdrop(stats: BackdropStats | null, ink: InkMode): number {
  if (!stats) return 1;
  const inkBrightness = ink === "light" ? 1 : 0;
  const closeness = 1 - Math.abs(stats.luminance - inkBrightness);
  return clamp(0.55 * closeness + 0.7 * stats.texture + 0.3 * stats.chroma, 0, 1);
}

function saturationForBackdrop(stats: BackdropStats | null): number {
  if (!stats) return 0.45;
  return Math.max(0.45, 1 - 0.75 * stats.chroma);
}

function wcagChannel(value: number): number {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function wcagLuminance(rgb: RGB): number {
  return 0.2126 * wcagChannel(rgb.r)
    + 0.7152 * wcagChannel(rgb.g)
    + 0.0722 * wcagChannel(rgb.b);
}

function mixRgb(background: RGB, foreground: RGB, amount: number): RGB {
  return {
    r: background.r * (1 - amount) + foreground.r * amount,
    g: background.g * (1 - amount) + foreground.g * amount,
    b: background.b * (1 - amount) + foreground.b * amount,
  };
}

function contrastRatio(a: number, b: number): number {
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

function contrastSafeDensity(
  stats: BackdropStats,
  mode: ThemeMode,
  ink: InkMode,
  startingDensity: number,
  tintScale: number,
  errorTone: boolean
): { density: number; passes: boolean } {
  if (!stats.readableImage || tintScale <= 0) return { density: startingDensity, passes: true };

  const minimum = errorTone ? 0.10 : mode === "dark" ? 0.16 : ink === "light" ? 0.10 : 0.06;
  const maximum = errorTone ? 0.20 : mode === "dark" ? 0.38 : ink === "light" ? 0.30 : 0.22;
  const tint = errorTone
    ? { r: 190, g: 35, b: 45 }
    : mode === "dark"
      ? { r: 20, g: 20, b: 24 }
      : ink === "light"
        ? { r: 16, g: 18, b: 22 }
        : { r: 255, g: 255, b: 255 };
  const inkColor = ink === "light" ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 };
  const inkOpacity = ink === "light" ? 0.94 : 0.86;
  const firstStep = Math.round(startingDensity * 4) / 4;

  for (let density = firstStep; density <= 1.001; density += 0.25) {
    const alpha = clamp((minimum + (maximum - minimum) * density) * tintScale, 0, 0.85);
    const background = mixRgb(stats.rgb, tint, alpha);
    const compositeInk = mixRgb(background, inkColor, inkOpacity);
    const ratio = contrastRatio(wcagLuminance(compositeInk), wcagLuminance(background));
    if (ratio >= 4.5) return { density, passes: true };
  }

  // Keep the specified ink opacity; max density is the only allowed contrast lever.
  return { density: 1, passes: false };
}

function cssAnimationFrame(style: CSSStyleDeclaration): PropertyIndexedKeyframes {
  return {
    "--liquid-glass-density": style.getPropertyValue("--liquid-glass-density").trim() || "0.5",
    "--liquid-glass-alpha-min": style.getPropertyValue("--liquid-glass-alpha-min").trim() || "6%",
    "--liquid-glass-alpha-max": style.getPropertyValue("--liquid-glass-alpha-max").trim() || "22%",
    "--liquid-glass-saturation-kept": style.getPropertyValue("--liquid-glass-saturation-kept").trim() || "1",
    "--liquid-glass-highlight-strength": style.getPropertyValue("--liquid-glass-highlight-strength").trim() || "1",
    "--liquid-glass-filter-saturation": style.getPropertyValue("--liquid-glass-filter-saturation").trim() || "1.8",
    "--liquid-glass-filter-brightness": style.getPropertyValue("--liquid-glass-filter-brightness").trim() || "1",
    "--liquid-glass-tint-color": style.getPropertyValue("--liquid-glass-tint-color").trim() || "rgb(255 255 255)",
    "--liquid-glass-ink-primary": style.getPropertyValue("--liquid-glass-ink-primary").trim() || "rgb(0 0 0 / 0.86)",
    "--liquid-glass-ink-secondary": style.getPropertyValue("--liquid-glass-ink-secondary").trim() || "rgb(60 60 67 / 0.70)",
    "--liquid-glass-icon-color": style.getPropertyValue("--liquid-glass-icon-color").trim() || "rgb(0 0 0)",
    "--liquid-glass-icon-opacity": style.getPropertyValue("--liquid-glass-icon-opacity").trim() || "0.86",
  } as PropertyIndexedKeyframes;
}

function isChromiumLensSupported(): boolean {
  const ua = navigator.userAgent;
  if (/Firefox|FxiOS|Safari\//i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua)) return false;
  if (!/Chrome|Chromium|Edg|OPR/i.test(ua)) return false;
  return typeof CSS !== "undefined" && CSS.supports("backdrop-filter", "url(#a)");
}

function hasNonTranslationTransform(transform: string): boolean {
  if (!transform || transform === "none") return false;
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    return Math.abs(matrix.a - 1) > 0.001
      || Math.abs(matrix.d - 1) > 0.001
      || Math.abs(matrix.b) > 0.001
      || Math.abs(matrix.c) > 0.001;
  } catch {
    return true;
  }
}

function canUseLens(surface: HTMLElement): boolean {
  const rect = surface.getBoundingClientRect();
  if (Math.min(rect.width, rect.height) < 32 || !isChromiumLensSupported()) return false;

  let node: HTMLElement | null = surface;
  while (node) {
    const style = getComputedStyle(node);
    if (style.willChange && style.willChange !== "auto") return false;
    if (style.animationName && style.animationName !== "none") return false;
    if (hasNonTranslationTransform(style.transform)) return false;
    if (style.filter !== "none" || style.perspective !== "none") return false;
    if (style.contain.includes("paint") || style.isolation === "isolate") return false;
    if (parseFloat(style.opacity) < 0.999) return false;
    node = node.parentElement;
  }
  return true;
}

function getNumericRadius(value: string, fallback: number): number {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildDisplacementMap(rim: number, radius: number): Promise<DisplacementMap> {
  const key = radius.toFixed(2) + ":" + rim.toFixed(2);
  const cached = MAP_CACHE.get(key);
  if (cached) return cached;

  const pending = new Promise<DisplacementMap>((resolve, reject) => {
    const canvas = document.createElement("canvas");
    const size = 128;
    const virtualSize = 36;
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) {
      reject(new Error("Unable to create the liquid-glass displacement map"));
      return;
    }

    const pixels = context.createImageData(size, size);
    const half = virtualSize / 2;
    const corner = clamp(radius, 0, half);
    const maximumOffset = 1.1 * rim;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const localX = (x / (size - 1)) * virtualSize;
        const localY = (y / (size - 1)) * virtualSize;
        const dx = Math.abs(localX - half) - (half - corner);
        const dy = Math.abs(localY - half) - (half - corner);
        const outsideX = Math.max(dx, 0);
        const outsideY = Math.max(dy, 0);
        const signedDistance = Math.hypot(outsideX, outsideY) + Math.min(Math.max(dx, dy), 0) - corner;
        const inwardDistance = -signedDistance;

        let inwardX = 0;
        let inwardY = 0;
        if (inwardDistance >= 0 && inwardDistance < rim) {
          let outwardX = 0;
          let outwardY = 0;
          if (dx > 0 || dy > 0) {
            outwardX = Math.sign(localX - half) * outsideX;
            outwardY = Math.sign(localY - half) * outsideY;
          } else if (dx > dy) {
            outwardX = Math.sign(localX - half);
          } else {
            outwardY = Math.sign(localY - half);
          }
          const length = Math.hypot(outwardX, outwardY) || 1;
          const offset = maximumOffset * Math.pow(1 - inwardDistance / rim, 2.6);
          inwardX = -(outwardX / length) * offset;
          inwardY = -(outwardY / length) * offset;
        }

        const index = (y * size + x) * 4;
        pixels.data[index] = clamp(Math.round(128 + (inwardX / maximumOffset) * 127), 0, 255);
        pixels.data[index + 1] = clamp(Math.round(128 + (inwardY / maximumOffset) * 127), 0, 255);
        pixels.data[index + 2] = 128;
        pixels.data[index + 3] = 255;
      }
    }

    context.putImageData(pixels, 0, 0);
    let dataUrl = "";
    try {
      dataUrl = canvas.toDataURL("image/png");
    } catch (error) {
      reject(error);
      return;
    }

    // Do not point feImage at the map until Chromium has decoded it.
    const decoded = new Image();
    decoded.onload = () => resolve({ dataUrl, maxOffset: maximumOffset });
    decoded.onerror = () => reject(new Error("Unable to decode the liquid-glass displacement map"));
    decoded.src = dataUrl;
    if (typeof decoded.decode === "function") {
      decoded.decode().then(
        () => resolve({ dataUrl, maxOffset: maximumOffset }),
        () => reject(new Error("Unable to decode the liquid-glass displacement map"))
      );
    }
  });

  MAP_CACHE.set(key, pending);
  pending.catch(() => MAP_CACHE.delete(key));
  return pending;
}

function createSvgFilter(record: SurfaceRecord, width: number, height: number): void {
  const namespace = "http://www.w3.org/2000/svg";
  const id = "liquid-glass-lens-" + (++nextFilterId);
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.style.position = "absolute";
  svg.style.width = "0";
  svg.style.height = "0";
  svg.style.overflow = "hidden";
  svg.style.pointerEvents = "none";

  const filter = document.createElementNS(namespace, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("filterUnits", "userSpaceOnUse");
  filter.setAttribute("primitiveUnits", "userSpaceOnUse");
  filter.setAttribute("color-interpolation-filters", "sRGB");
  filter.setAttribute("x", "-16");
  filter.setAttribute("y", "-16");
  filter.setAttribute("width", String(width + 32));
  filter.setAttribute("height", String(height + 32));

  const image = document.createElementNS(namespace, "feImage");
  image.setAttribute("x", "0");
  image.setAttribute("y", "0");
  image.setAttribute("width", String(width));
  image.setAttribute("height", String(height));
  image.setAttribute("preserveAspectRatio", "none");
  image.setAttribute("result", "rimMap");

  const redDisplace = document.createElementNS(namespace, "feDisplacementMap");
  redDisplace.setAttribute("in", "SourceGraphic");
  redDisplace.setAttribute("in2", "rimMap");
  redDisplace.setAttribute("xChannelSelector", "R");
  redDisplace.setAttribute("yChannelSelector", "G");
  redDisplace.setAttribute("result", "redBent");

  const greenDisplace = document.createElementNS(namespace, "feDisplacementMap");
  greenDisplace.setAttribute("in", "SourceGraphic");
  greenDisplace.setAttribute("in2", "rimMap");
  greenDisplace.setAttribute("xChannelSelector", "R");
  greenDisplace.setAttribute("yChannelSelector", "G");
  greenDisplace.setAttribute("result", "greenBent");

  const blueDisplace = document.createElementNS(namespace, "feDisplacementMap");
  blueDisplace.setAttribute("in", "SourceGraphic");
  blueDisplace.setAttribute("in2", "rimMap");
  blueDisplace.setAttribute("xChannelSelector", "R");
  blueDisplace.setAttribute("yChannelSelector", "G");
  blueDisplace.setAttribute("result", "blueBent");

  const redOnly = document.createElementNS(namespace, "feColorMatrix");
  redOnly.setAttribute("in", "redBent");
  redOnly.setAttribute("type", "matrix");
  redOnly.setAttribute("values", "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0");
  redOnly.setAttribute("result", "redOnly");

  const greenOnly = document.createElementNS(namespace, "feColorMatrix");
  greenOnly.setAttribute("in", "greenBent");
  greenOnly.setAttribute("type", "matrix");
  greenOnly.setAttribute("values", "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0");
  greenOnly.setAttribute("result", "greenOnly");

  const blueOnly = document.createElementNS(namespace, "feColorMatrix");
  blueOnly.setAttribute("in", "blueBent");
  blueOnly.setAttribute("type", "matrix");
  blueOnly.setAttribute("values", "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0");
  blueOnly.setAttribute("result", "blueOnly");

  const redGreen = document.createElementNS(namespace, "feBlend");
  redGreen.setAttribute("in", "redOnly");
  redGreen.setAttribute("in2", "greenOnly");
  redGreen.setAttribute("mode", "screen");
  redGreen.setAttribute("result", "redGreen");

  const combined = document.createElementNS(namespace, "feBlend");
  combined.setAttribute("in", "redGreen");
  combined.setAttribute("in2", "blueOnly");
  combined.setAttribute("mode", "screen");
  combined.setAttribute("result", "liquidGlassResult");

  filter.append(image, redDisplace, redOnly, greenDisplace, greenOnly, blueDisplace, blueOnly, redGreen, combined);
  const defs = document.createElementNS(namespace, "defs");
  defs.appendChild(filter);
  svg.appendChild(defs);
  document.body.appendChild(svg);

  record.svg = svg;
  record.filter = filter;
  record.image = image;
  record.filterId = id;
}

function updateFilterGeometry(record: SurfaceRecord, width: number, height: number, map: DisplacementMap): void {
  if (!record.filter || !record.image) return;
  record.filter.setAttribute("width", String(width + 32));
  record.filter.setAttribute("height", String(height + 32));
  record.image.setAttribute("width", String(width));
  record.image.setAttribute("height", String(height));
  record.image.setAttribute("href", map.dataUrl);
  const scale = 2 * map.maxOffset;
  record.filter.querySelectorAll("feDisplacementMap").forEach((node, index) => {
    const factor = index === 0 ? 1.15 : index === 1 ? 1 : 0.85;
    node.setAttribute("scale", String(scale * factor));
  });
}

async function attachLens(record: SurfaceRecord, readableStaticBackdrop: boolean): Promise<void> {
  const surface = record.element;
  if (!record.lens || !readableStaticBackdrop || !canUseLens(surface)) {
    surface.style.removeProperty("--liquid-glass-lens-url");
    return;
  }

  const rect = surface.getBoundingClientRect();
  const shortSide = Math.min(rect.width, rect.height);
  const rim = Math.max(4, Math.min(44, shortSide / 3.5));
  const computed = getComputedStyle(surface);
  const radius = Math.min(shortSide / 2, getNumericRadius(computed.borderTopLeftRadius, shortSide / 2));
  const revision = ++record.lensRevision;

  try {
    const map = await buildDisplacementMap(rim, radius);
    if (revision !== record.lensRevision || !surface.isConnected || !canUseLens(surface)) return;
    if (!record.filter) createSvgFilter(record, rect.width, rect.height);
    updateFilterGeometry(record, rect.width, rect.height, map);
    // The filter URL is assigned only after the map image has decoded.
    surface.style.setProperty("--liquid-glass-lens-url", "url(#" + record.filterId + ")");
  } catch {
    surface.style.removeProperty("--liquid-glass-lens-url");
  }
}

function decorateTone(record: SurfaceRecord): void {
  const element = record.element;
  if (element.classList.contains("border-red-500/40") || element.querySelector(".text-status-failed-fg, .text-red-400")) {
    element.dataset.glassTone = "error";
  } else {
    delete element.dataset.glassTone;
  }
}

function makeRecord(element: HTMLElement, key: string, lens: boolean): SurfaceRecord {
  element.classList.add("liquid-glass");
  element.dataset.liquidGlass = "true";
  element.dataset.liquidGlassKey = key;
  const record: SurfaceRecord = { element, key, lens, lensRevision: 0 };
  decorateTone(record);
  return record;
}

function sampleOrFallback(stats: BackdropStats | null, mode: ThemeMode): BackdropStats {
  if (stats) return stats;
  // Unreadable video/CORS/CSS layers use the active theme's ink and a dense tint.
  return {
    luminance: mode === "light" ? 0.75 : 0.15,
    rgb: mode === "light" ? { r: 200, g: 200, b: 200 } : { r: 30, g: 30, b: 30 },
    texture: 0,
    chroma: 0,
    readableImage: false,
  };
}

function groupByVisualRow(records: SurfaceRecord[]): SurfaceRecord[][] {
  const sorted = records
    .filter((record) => record.element.isConnected)
    .sort((a, b) => a.element.getBoundingClientRect().top - b.element.getBoundingClientRect().top);
  const rows: SurfaceRecord[][] = [];
  for (const record of sorted) {
    const rect = record.element.getBoundingClientRect();
    const tolerance = Math.max(12, Math.min(rect.height, 36) * 0.35);
    const row = rows.find((items) => {
      const firstTop = items[0].element.getBoundingClientRect().top;
      return Math.abs(firstTop - rect.top) <= tolerance;
    });
    if (row) row.push(record);
    else rows.push([record]);
  }
  return rows;
}

function applyBackdropState(
  record: SurfaceRecord,
  mode: ThemeMode,
  stats: BackdropStats | null,
  sharedInk: InkMode,
  theme: string
): void {
  const element = record.element;
  const before = cssAnimationFrame(getComputedStyle(element));
  const readableImage = !!stats?.readableImage;
  const rawDensity = readableImage && stats ? densityForBackdrop(stats, sharedInk) : 1;
  const tintScale = isLightTheme(theme)
    ? useSettingsStore.getState().glassTintLight
    : useSettingsStore.getState().glassTintDark;
  const safe = readableImage && stats
    ? contrastSafeDensity(stats, mode, sharedInk, rawDensity, tintScale, element.dataset.glassTone === "error")
    : { density: 1, passes: true };
  // Five density stops keep the default light-glass tint at 6/10/14/18/22 percent.
  const density = readableImage ? Math.round(safe.density * 4) / 4 : 1;

  element.dataset.glassTheme = mode;
  element.dataset.glassInk = sharedInk;
  if (!safe.passes) element.dataset.glassContrastLimited = "true";
  else delete element.dataset.glassContrastLimited;
  element.style.setProperty("--liquid-glass-density", String(density));
  element.style.setProperty(
    "--liquid-glass-saturation-kept",
    String(readableImage && stats ? saturationForBackdrop(stats) : 0.45)
  );
  const after = cssAnimationFrame(getComputedStyle(element));

  // Animate registered numeric/color properties through WAAPI, leaving each
  // component's existing transform/opacity/hover transition untouched.
  const reducedMotion = document.documentElement.classList.contains("no-motion")
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const changed = JSON.stringify(before) !== JSON.stringify(after);
  if (changed && !reducedMotion && typeof element.animate === "function") {
    record.materialAnimation?.cancel();
    record.materialAnimation = element.animate([before, after], {
      duration: 220,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "none",
    });
  }

  if (element.dataset.glassInk !== sharedInk || getStoredInk(theme, record.key) !== sharedInk) {
    saveInk(theme, record.key, sharedInk);
  }
}

export function installLiquidGlass(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};

  const records = new Map<HTMLElement, SurfaceRecord>();
  let frame = 0;
  let revision = 0;
  let disposed = false;
  let resizeObserver: ResizeObserver | null = null;
  let intersectionObserver: IntersectionObserver | null = null;

  const schedule = () => {
    if (disposed || frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      void refresh();
    });
  };

  const refresh = async () => {
    const currentRevision = ++revision;
    const theme = useSettingsStore.getState().theme;
    const mode = getThemeMode(theme);
    const found = new Set<HTMLElement>();

    for (const target of SURFACES) {
      const elements = Array.from(document.querySelectorAll<HTMLElement>(target.selector));
      elements
        .filter((element) => {
          const position = getComputedStyle(element).position;
          if (target.key === "task-queue-drawer") return position === "absolute";
          if (target.key === "asset-inspector-panel") return position === "fixed";
          return true;
        })
        .forEach((element, index) => {
        found.add(element);
        if (!records.has(element)) {
          const identity = element.id || element.getAttribute("aria-label") || element.getAttribute("title") || "surface";
          const record = makeRecord(element, target.key + ":" + identity + ":" + index, !!target.lens);
          records.set(element, record);
          resizeObserver?.observe(element);
          intersectionObserver?.observe(element);
        } else {
          const record = records.get(element)!;
          element.classList.add("liquid-glass");
          element.dataset.liquidGlass = "true";
          element.dataset.liquidGlassKey = record.key;
          decorateTone(record);
        }
      });
    }

    for (const [element, record] of records) {
      if (!found.has(element) || !element.isConnected) {
        resizeObserver?.unobserve(element);
        intersectionObserver?.unobserve(element);
        record.svg?.remove();
        element.classList.remove("liquid-glass");
        element.removeAttribute("data-liquid-glass");
        element.removeAttribute("data-liquid-glass-key");
        element.removeAttribute("data-glass-theme");
        element.removeAttribute("data-glass-ink");
        element.removeAttribute("data-glass-tone");
        element.removeAttribute("data-glass-contrast-limited");
        record.materialAnimation?.cancel();
        element.style.removeProperty("--liquid-glass-density");
        element.style.removeProperty("--liquid-glass-saturation-kept");
        element.style.removeProperty("--liquid-glass-lens-url");
        records.delete(element);
      }
    }

    const active = Array.from(records.values()).filter((record) => {
      const rect = record.element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const sampled = await Promise.all(active.map(async (record) => {
      const rect = record.element.getBoundingClientRect();
      const visible = rect.bottom > 0 && rect.top < window.innerHeight
        && rect.right > 0 && rect.left < window.innerWidth;
      return {
        record,
        stats: sampleOrFallback(visible ? await sampleBackdrop(record.element) : null, mode),
      };
    }));
    if (disposed || currentRevision !== revision) return;

    // Surfaces aligned in one row share one ink decision.
    for (const row of groupByVisualRow(active)) {
      const rowStats = sampled.filter((sample) => row.includes(sample.record)).map((sample) => sample.stats);
      const averageLuminance = rowStats.reduce((total, stats) => total + stats.luminance / rowStats.length, 0);
      const existing = row
        .map((record) => record.element.dataset.glassInk as InkMode | undefined)
        .find((ink): ink is InkMode => ink === "light" || ink === "dark")
        ?? getStoredInk(theme, row[0].key)
        ?? null;
      const ink = chooseInk(averageLuminance, existing, mode);

      row.forEach((record) => {
        const stats = sampled.find((sample) => sample.record === record)?.stats ?? null;
        applyBackdropState(record, mode, stats, ink, theme);
        void attachLens(record, !!stats?.readableImage);
      });
    }
  };

  applyThemeScale();
  void refresh();

  const unsubscribe = useSettingsStore.subscribe((state, previous) => {
    if (
      state.theme !== previous.theme
      || state.glassTintLight !== previous.glassTintLight
      || state.glassTintDark !== previous.glassTintDark
    ) {
      applyThemeScale();
      schedule();
    }
  });

  const mutationObserver = new MutationObserver((mutations) => {
    const relevant = mutations.some((mutation) => {
      const target = mutation.target;
      if (target instanceof HTMLElement && target.classList.contains("liquid-glass")) return false;
      if (target instanceof SVGElement && target.closest("svg[aria-hidden='true']")) return false;
      return true;
    });
    if (relevant) schedule();
  });
  mutationObserver.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["class", "src", "style"],
  });

  resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
  if (resizeObserver) {
    records.forEach((record) => resizeObserver.observe(record.element));
  }

  document.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("load", schedule, { passive: true });

  // Images may decode after the initial mount without changing their src.
  document.addEventListener("load", schedule, true);

  return () => {
    disposed = true;
    revision += 1;
    if (frame) window.cancelAnimationFrame(frame);
    unsubscribe();
    mutationObserver.disconnect();
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    document.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
    window.removeEventListener("load", schedule);
    document.removeEventListener("load", schedule, true);
    records.forEach((record) => {
      record.svg?.remove();
      record.element.classList.remove("liquid-glass");
      record.element.removeAttribute("data-liquid-glass");
      record.element.removeAttribute("data-liquid-glass-key");
      record.element.removeAttribute("data-glass-theme");
      record.element.removeAttribute("data-glass-ink");
      record.element.removeAttribute("data-glass-tone");
      record.element.removeAttribute("data-glass-contrast-limited");
      record.materialAnimation?.cancel();
      record.element.style.removeProperty("--liquid-glass-density");
      record.element.style.removeProperty("--liquid-glass-saturation-kept");
      record.element.style.removeProperty("--liquid-glass-lens-url");
    });
    records.clear();
    document.documentElement.style.removeProperty("--liquid-glass-tint-scale");
  };
}
