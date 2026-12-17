import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  attachClonedJerseyModelToRig,
  buildMatchKitFromEditorial,
  ClubKitCustomConfig,
  COLLAR_TILES,
  createJerseyRig3D,
  createSharedJerseyAssets,
  disposeSharedJerseyAssets,
  EDITORIAL_CLUBS,
  EditorialClubSpec,
  getCachedJerseyGlbTemplate,
  JerseyRig3D,
  loadJerseyGlbTemplate,
  PATTERN_TILES,
  SHORTS_TILES,
  TRIM_OPTIONS,
  updateJerseyRigAppearance,
} from './editorialJersey3D';
import { KitColors } from '../game/types';
import { soundEngine } from '../game/sound';

interface LockerRoomModalProps {
  initialKit: KitColors;
  awayKit: KitColors;
  onSaveKit: (kit: KitColors) => void;
  onEquipKit?: (kit: KitColors) => void;
  onPlayWithKit?: (kit: KitColors) => void;
  onClose: () => void;
}

type ConfigTabId = 'pattern' | 'trim' | 'collar' | 'shorts';

// Exact rAF Easing Curves
const easeOut4 = (t: number): number => 1 - Math.pow(1 - t, 4);
const easeInOut3 = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function wrapClubIndex(idx: number): number {
  const n = EDITORIAL_CLUBS.length;
  return ((idx % n) + n) % n;
}

/** Shortest signed modular distance in [-2.5, +2.5) for 5-slot wrapping carousel */
function wrapSlotDelta(delta: number): number {
  const n = EDITORIAL_CLUBS.length;
  let d = ((delta + n * 0.5) % n + n) % n - n * 0.5;
  if (d < -n * 0.5) d += n;
  return d;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const LockerRoomModal: React.FC<LockerRoomModalProps> = ({
  initialKit,
  onSaveKit,
  onEquipKit,
  onPlayWithKit,
  onClose,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const initialKitRef = useRef<KitColors>(initialKit);
  const callbacksRef = useRef({
    onSaveKit,
    onEquipKit,
    onPlayWithKit,
    onClose,
  });
  callbacksRef.current = {
    onSaveKit,
    onEquipKit,
    onPlayWithKit,
    onClose,
  };

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    soundEngine.startLockerRoomMusic();

    const mountKit = initialKitRef.current;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Start on index 1 (Emerald Royals) as specified, or match mountKit if user already selected another editorial club
    const matchedClubIdx = EDITORIAL_CLUBS.findIndex(
      (c) =>
        c.code.toUpperCase() === mountKit.shortName.toUpperCase() ||
        c.presetId === mountKit.id
    );
    const initialIndex = matchedClubIdx >= 0 ? matchedClubIdx : 1;

    // Per-club mutable kit configurations (initialized from each club's editorial spec + custom kit overrides)
    const clubConfigs: ClubKitCustomConfig[] = EDITORIAL_CLUBS.map((club, idx) => {
      const base = { ...club.defaultConfig };
      if (idx === initialIndex && mountKit && mountKit.id === 'custom-club-kit') {
        base.pattern = mountKit.pattern || base.pattern;
        if (mountKit.secondary) {
          base.trimHex = mountKit.secondary;
          const matchedTrim = TRIM_OPTIONS.find(
            (t) => t.hex.toLowerCase() === mountKit.secondary.toLowerCase()
          );
          if (matchedTrim) base.trim = matchedTrim.id;
        }
        if (mountKit.shortsColor) {
          base.shortsHex = mountKit.shortsColor;
          const matchedShorts = SHORTS_TILES.find(
            (s) =>
              s.hex && s.hex.toLowerCase() === mountKit.shortsColor.toLowerCase()
          );
          if (matchedShorts) {
            base.shorts = matchedShorts.id;
          } else if (
            mountKit.shortsColor.toLowerCase() === club.primary.toLowerCase()
          ) {
            base.shorts = 'match';
          }
        }
      }
      return base;
    });

    let activeIndex = initialIndex;
    let equippedIndex = initialIndex;
    let activeTab: ConfigTabId = 'pattern';

    // =========================================================================
    // 1. Construct Vanilla HTML / CSS Editorial Stage Inside Host
    // =========================================================================
    host.innerHTML = '';

    const stage = document.createElement('div');
    stage.className = 'ekc-stage';
    stage.setAttribute('data-testid', 'locker-room-modal');
    stage.setAttribute('role', 'dialog');
    stage.setAttribute('aria-modal', 'true');
    stage.setAttribute('aria-label', 'Editorial Team and 3D Jersey Configurator');
    host.appendChild(stage);

    const applyClubPaletteVariables = (club: EditorialClubSpec) => {
      stage.style.setProperty('--panel', club.panel);
      stage.style.setProperty('--panel-hi', club.panelHi);
      stage.style.setProperty('--plus', club.plus);
      stage.style.setProperty('--tint', club.tint);
      stage.style.setProperty('--on', club.on);
      stage.style.setProperty('--accent', club.accent);
    };
    applyClubPaletteVariables(EDITORIAL_CLUBS[activeIndex]);

    // Obsidian Broadcast Stadium Environment Backdrop (matches Title Page atmosphere)
    const backdropLayer = document.createElement('div');
    backdropLayer.setAttribute('aria-hidden', 'true');
    backdropLayer.style.cssText =
      'position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;';
    backdropLayer.innerHTML = `
      <img
        src="/src/assets/images/stadium_pitch_backdrop_1796486617315.jpg"
        alt=""
        style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.26;filter:brightness(0.42) contrast(1.18) saturate(0.88);transform:scale(1.04);"
      />
      <div style="position:absolute;inset:0;background:radial-gradient(ellipse 68% 58% at 50% 46%, color-mix(in srgb, var(--accent) 24%, transparent) 0%, rgba(6, 9, 17, 0.86) 64%, #060911 100%);transition:background 0.7s cubic-bezier(0.45,0,0.2,1);"></div>
      <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(6, 9, 17, 0.78) 0%, rgba(6, 9, 17, 0.18) 38%, rgba(6, 9, 17, 0.32) 68%, rgba(6, 9, 17, 0.92) 100%);"></div>
    `;
    stage.appendChild(backdropLayer);

    // Top Navigation Bar (z-index: 6)
    const topNav = document.createElement('header');
    topNav.style.cssText =
      'position:absolute;top:0;left:0;right:0;z-index:6;display:flex;align-items:center;justify-content:space-between;pointer-events:auto;';
    stage.appendChild(topNav);

    const brandBtn = document.createElement('button');
    brandBtn.type = 'button';
    brandBtn.setAttribute('data-testid', 'editorial-brand-close');
    brandBtn.style.cssText =
      'background:none;border:none;padding:0;font-family:"Inter Tight",sans-serif;font-weight:700;color:#F4F7FB;letter-spacing:0.04em;cursor:pointer;display:inline-flex;align-items:center;gap:8px;text-shadow:0 2px 12px rgba(0,0,0,0.5);';
    brandBtn.innerHTML = `<span style="opacity:0.6;font-size:0.9em;">←</span><span>PITCH STRIKER</span>`;
    topNav.appendChild(brandBtn);

    const navRight = document.createElement('nav');
    navRight.style.cssText = 'display:flex;align-items:center;';
    topNav.appendChild(navRight);

    const clubsNavBtn = document.createElement('button');
    clubsNavBtn.type = 'button';
    clubsNavBtn.setAttribute('data-testid', 'nav-clubs-btn');
    clubsNavBtn.style.cssText =
      'background:none;border:none;font-family:"Inter Tight",sans-serif;font-weight:600;color:rgba(244,247,251,0.82);cursor:pointer;transition:color 0.2s ease;';
    clubsNavBtn.textContent = 'Clubs';
    navRight.appendChild(clubsNavBtn);

    const selectedBadge = document.createElement('div');
    selectedBadge.setAttribute('data-testid', 'selected-club-badge');
    selectedBadge.style.cssText =
      'display:inline-flex;align-items:center;gap:6px;border-radius:9999px;background-color:rgba(12,16,26,0.78);border:1px solid var(--accent);color:#F4F7FB;backdrop-filter:blur(14px);font-family:"Inter Tight",sans-serif;font-weight:600;box-shadow:0 0 18px color-mix(in srgb, var(--accent) 28%, transparent);transition:border-color 0.7s cubic-bezier(0.45,0,0.2,1),box-shadow 0.7s cubic-bezier(0.45,0,0.2,1);will-change:transform;';
    selectedBadge.textContent = `Selected: ${EDITORIAL_CLUBS[equippedIndex].code}`;
    navRight.appendChild(selectedBadge);

    const kickOffNavBtn = document.createElement('button');
    kickOffNavBtn.type = 'button';
    kickOffNavBtn.setAttribute('data-testid', 'nav-kickoff-btn');
    kickOffNavBtn.style.cssText =
      'display:inline-flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,0.22);border-radius:9999px;background-color:var(--accent);color:#FFFFFF;font-family:"Inter Tight",sans-serif;font-weight:700;letter-spacing:0.03em;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,0.45),0 0 22px color-mix(in srgb, var(--accent) 45%, transparent);transition:transform 0.2s ease,background-color 0.7s cubic-bezier(0.45,0,0.2,1),box-shadow 0.7s cubic-bezier(0.45,0,0.2,1);';
    kickOffNavBtn.innerHTML = `<span>Kick Off</span><span aria-hidden="true">→</span>`;
    navRight.appendChild(kickOffNavBtn);

    // Center Rounded Pill Panel (z-index: 2, 253u x 629u, morphs to full-height left panel)
    const pillEl = document.createElement('div');
    pillEl.className = 'ekc-pill';
    pillEl.setAttribute('role', 'button');
    pillEl.setAttribute('tabindex', '0');
    pillEl.setAttribute('data-testid', 'configurator-pill');
    pillEl.setAttribute(
      'aria-label',
      `Configure ${EDITORIAL_CLUBS[activeIndex].fullName} kit`
    );
    stage.appendChild(pillEl);

    const pillTopRow = document.createElement('div');
    pillTopRow.style.cssText =
      'position:absolute;top:0;left:0;right:0;display:flex;flex-direction:column;align-items:center;text-align:center;pointer-events:none;';
    pillEl.appendChild(pillTopRow);

    const pillCodeEl = document.createElement('span');
    pillCodeEl.style.cssText =
      'font-family:"Inter Tight",sans-serif;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;';
    pillCodeEl.textContent = EDITORIAL_CLUBS[activeIndex].code;
    pillTopRow.appendChild(pillCodeEl);

    const pillHintEl = document.createElement('span');
    pillHintEl.style.cssText =
      'font-family:"Inter Tight",sans-serif;font-weight:500;opacity:0.68;letter-spacing:0.04em;';
    pillHintEl.textContent = 'Click to configure';
    pillTopRow.appendChild(pillHintEl);

    const pillWatermarkEl = document.createElement('div');
    pillWatermarkEl.className = 'ekc-watermark';
    pillWatermarkEl.style.cssText =
      'position:absolute;left:50%;top:47%;transform:translate(-50%,-50%);user-select:none;';
    pillWatermarkEl.textContent = EDITORIAL_CLUBS[activeIndex].mark;
    pillEl.appendChild(pillWatermarkEl);

    const pillBottomRow = document.createElement('div');
    pillBottomRow.style.cssText =
      'position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:center;text-align:center;pointer-events:none;';
    pillEl.appendChild(pillBottomRow);

    const pillOvrEl = document.createElement('span');
    pillOvrEl.style.cssText =
      'font-family:"Inter Tight",sans-serif;font-weight:700;letter-spacing:0.1em;font-variant-numeric:tabular-nums;';
    pillOvrEl.textContent = `${EDITORIAL_CLUBS[activeIndex].ovr} OVR`;
    pillBottomRow.appendChild(pillOvrEl);

    const pillDragHintEl = document.createElement('span');
    pillDragHintEl.style.cssText =
      'font-family:"Inter Tight",sans-serif;font-weight:500;opacity:0;transition:opacity 0.35s ease;letter-spacing:0.06em;text-transform:uppercase;';
    pillDragHintEl.textContent = '← Drag jersey to rotate ±45° →';
    pillBottomRow.appendChild(pillDragHintEl);

    // 45u Round "+" Equip Button (z-index: 4)
    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'ekc-plus-btn';
    plusBtn.setAttribute('data-testid', 'plus-equip-btn');
    plusBtn.setAttribute('aria-label', 'Equip active club kit');
    plusBtn.innerHTML = `
      <svg viewBox="0 0 20 20" width="52%" height="52%" fill="none" aria-hidden="true">
        <path d="M10 4.2v11.6M4.2 10h11.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    `;
    stage.appendChild(plusBtn);

    // Lower-Left Masked Hero Title (z-index: 1, 132u)
    const titleMaskWrap = document.createElement('div');
    titleMaskWrap.style.cssText =
      'position:absolute;z-index:1;overflow:hidden;pointer-events:none;';
    stage.appendChild(titleMaskWrap);

    const titleCurrentEl = document.createElement('div');
    titleCurrentEl.setAttribute('data-testid', 'editorial-hero-title');
    titleCurrentEl.style.cssText =
      'white-space:nowrap;will-change:transform;color:#F4F7FB;letter-spacing:-0.035em;line-height:0.96;text-shadow:0 12px 36px rgba(0,0,0,0.65);';
    titleMaskWrap.appendChild(titleCurrentEl);

    const titleIncomingEl = document.createElement('div');
    titleIncomingEl.style.cssText =
      'position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;color:#F4F7FB;letter-spacing:-0.035em;line-height:0.96;transform:translateY(105%);text-shadow:0 12px 36px rgba(0,0,0,0.65);';
    titleMaskWrap.appendChild(titleIncomingEl);

    const renderTitleMarkup = (el: HTMLElement, club: EditorialClubSpec) => {
      el.innerHTML = `<span style="font-weight:700;font-family:'Inter Tight',sans-serif;">${club.firstWord}</span> <span class="ekc-font-editorial" style="color:var(--accent);transition:color 0.7s cubic-bezier(0.45,0,0.2,1);">${club.secondWord}</span>`;
    };
    renderTitleMarkup(titleCurrentEl, EDITORIAL_CLUBS[activeIndex]);

    // Lower-Right Counter ("02 / 05") + Two 34u Round Prev/Next Arrows (z-index: 4)
    const controlsWrap = document.createElement('div');
    controlsWrap.style.cssText =
      'position:absolute;z-index:4;display:flex;align-items:center;pointer-events:auto;';
    stage.appendChild(controlsWrap);

    const counterEl = document.createElement('span');
    counterEl.setAttribute('data-testid', 'editorial-club-counter');
    counterEl.style.cssText =
      'font-family:"Inter Tight",sans-serif;font-weight:600;font-variant-numeric:tabular-nums;color:rgba(244,247,251,0.85);letter-spacing:0.06em;';
    const formatCounter = (idx: number) =>
      `0${idx + 1} / 0${EDITORIAL_CLUBS.length}`;
    counterEl.textContent = formatCounter(activeIndex);
    controlsWrap.appendChild(counterEl);

    const prevArrowBtn = document.createElement('button');
    prevArrowBtn.type = 'button';
    prevArrowBtn.className = 'ekc-arrow-btn';
    prevArrowBtn.setAttribute('data-testid', 'prev-club-btn');
    prevArrowBtn.setAttribute('aria-label', 'Previous club');
    prevArrowBtn.innerHTML = `
      <svg viewBox="0 0 18 18" width="48%" height="48%" fill="none" aria-hidden="true">
        <path d="M11 4.2 6.2 9l4.8 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;
    controlsWrap.appendChild(prevArrowBtn);

    const nextArrowBtn = document.createElement('button');
    nextArrowBtn.type = 'button';
    nextArrowBtn.className = 'ekc-arrow-btn';
    nextArrowBtn.setAttribute('data-testid', 'next-club-btn');
    nextArrowBtn.setAttribute('aria-label', 'Next club');
    nextArrowBtn.innerHTML = `
      <svg viewBox="0 0 18 18" width="48%" height="48%" fill="none" aria-hidden="true">
        <path d="M7 4.2 11.8 9 7 13.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;
    controlsWrap.appendChild(nextArrowBtn);

    // 5 Invisible DOM Slot Anchors inside a clipped layer (so off-edge slots never expand stage scrollWidth)
    const slotsClipLayer = document.createElement('div');
    slotsClipLayer.style.cssText =
      'position:absolute;inset:0;overflow:clip;pointer-events:none;z-index:2;';
    stage.appendChild(slotsClipLayer);

    const slotEls: HTMLDivElement[] = Array.from({ length: 5 }, (_, i) => {
      const el = document.createElement('div');
      el.setAttribute('data-slot-club', EDITORIAL_CLUBS[i].code);
      el.style.cssText =
        'position:absolute;left:0;top:0;pointer-events:none;visibility:hidden;';
      slotsClipLayer.appendChild(el);
      return el;
    });

    // Transparent Full-Screen Three.js WebGL Canvas Container at z-index: 3 (pointer-events: none)
    const canvasLayer = document.createElement('div');
    canvasLayer.style.cssText =
      'position:fixed;inset:0;z-index:3;pointer-events:none;overflow:hidden;';
    stage.appendChild(canvasLayer);

    // Right Column "Configure / the kit" Panel on #EFF1F4 (z-index: 5)
    const configPanel = document.createElement('aside');
    configPanel.setAttribute('data-testid', 'configure-kit-panel');
    configPanel.style.cssText =
      'position:absolute;z-index:5;display:flex;flex-direction:column;justify-content:center;opacity:0;pointer-events:none;will-change:transform,opacity;';
    stage.appendChild(configPanel);

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.setAttribute('data-testid', 'config-back-btn');
    backBtn.style.cssText =
      'align-self:flex-start;display:inline-flex;align-items:center;gap:6px;border-radius:9999px;border:1px solid rgba(255,255,255,0.14);background:rgba(12,16,26,0.75);backdrop-filter:blur(16px);color:#F4F7FB;font-family:"Inter Tight",sans-serif;font-weight:600;cursor:pointer;transition:transform 0.2s ease,border-color 0.2s ease;';
    backBtn.textContent = '← Back';
    configPanel.appendChild(backBtn);

    const configHeading = document.createElement('h2');
    configHeading.style.cssText =
      'margin:0;color:#F4F7FB;letter-spacing:-0.03em;line-height:0.95;text-shadow:0 8px 28px rgba(0,0,0,0.5);';
    configHeading.innerHTML = `<span style="display:block;font-weight:700;font-family:'Inter Tight',sans-serif;">Configure</span><span class="ekc-font-editorial" style="display:block;color:var(--accent);transition:color 0.7s cubic-bezier(0.45,0,0.2,1);">the kit</span>`;
    configPanel.appendChild(configHeading);

    // 4 Icon Tabs (--accent active)
    const tabsRow = document.createElement('div');
    tabsRow.setAttribute('role', 'tablist');
    tabsRow.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;';
    configPanel.appendChild(tabsRow);

    const TAB_SPECS: ReadonlyArray<{
      id: ConfigTabId;
      label: string;
      iconSvg: string;
    }> = [
      {
        id: 'pattern',
        label: 'Pattern',
        iconSvg:
          '<svg viewBox="0 0 16 16" width="14" height="14" fill="none"><rect x="2" y="2" width="12" height="12" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M6 2v12M10 2v12" stroke="currentColor" stroke-width="1.3"/></svg>',
      },
      {
        id: 'trim',
        label: 'Trim',
        iconSvg:
          '<svg viewBox="0 0 16 16" width="14" height="14" fill="none"><circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
      },
      {
        id: 'collar',
        label: 'Collar',
        iconSvg:
          '<svg viewBox="0 0 16 16" width="14" height="14" fill="none"><path d="M3 4.5 8 11l5-6.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      },
      {
        id: 'shorts',
        label: 'Shorts',
        iconSvg:
          '<svg viewBox="0 0 16 16" width="14" height="14" fill="none"><path d="M3.2 3h9.6l.9 9.5H9.4L8 8.6l-1.4 3.9H2.3L3.2 3Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
      },
    ];

    const tabButtons = new Map<ConfigTabId, HTMLButtonElement>();
    for (const tab of TAB_SPECS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ekc-tab-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-testid', `config-tab-${tab.id}`);
      btn.setAttribute('data-active', String(tab.id === activeTab));
      btn.innerHTML = `${tab.iconSvg}<span>${tab.label}</span>`;
      btn.addEventListener('click', () => {
        activeTab = tab.id;
        for (const [id, b] of tabButtons.entries()) {
          b.setAttribute('data-active', String(id === activeTab));
        }
        renderOptionTiles();
      });
      tabsRow.appendChild(btn);
      tabButtons.set(tab.id, btn);
    }

    // 4 Option Tiles Container (--tint active)
    const tilesGrid = document.createElement('div');
    tilesGrid.style.cssText =
      'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));';
    configPanel.appendChild(tilesGrid);

    // "Play With This Kit →" CTA below the tiles
    const actionsRow = document.createElement('div');
    actionsRow.style.cssText = 'display:flex;align-items:center;gap:12px;';
    configPanel.appendChild(actionsRow);

    const playCtaBtn = document.createElement('button');
    playCtaBtn.type = 'button';
    playCtaBtn.setAttribute('data-testid', 'save-kit-button');
    playCtaBtn.style.cssText =
      'flex:1;display:inline-flex;align-items:center;justify-content:space-between;border:1px solid rgba(255,255,255,0.22);border-radius:9999px;background-color:var(--accent);color:#FFFFFF;font-family:"Inter Tight",sans-serif;font-weight:700;cursor:pointer;box-shadow:0 14px 36px rgba(0,0,0,0.48),0 0 28px color-mix(in srgb, var(--accent) 42%, transparent);transition:transform 0.22s cubic-bezier(0.22,1,0.36,1),background-color 0.7s cubic-bezier(0.45,0,0.2,1);';
    playCtaBtn.innerHTML = `<span>Play With This Kit</span><span aria-hidden="true">→</span>`;
    actionsRow.appendChild(playCtaBtn);

    // =========================================================================
    // 2. Three.js Transparent Full-Screen WebGL Scene, Studio Lighting & 5 Jerseys
    // =========================================================================
    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.cssText =
      'width:100%;height:100%;display:block;pointer-events:none;';
    canvasLayer.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Subtle Studio Reflection Environment via PMREMGenerator
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      30,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      100
    );
    camera.position.set(0, 0, 14);
    camera.lookAt(0, 0, 0);

    // 3-Point Studio Lighting Rig + PCF Soft Shadows
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xd8dee9, 0.78);
    hemiLight.position.set(0, 10, 6);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.35);
    keyLight.position.set(-3.4, 4.8, 7.5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 25;
      keyLight.shadow.camera.left = -8;
      keyLight.shadow.camera.right = 8;
      keyLight.shadow.camera.top = 5;
      keyLight.shadow.camera.bottom = -5;
      keyLight.shadow.radius = 4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef4ff, 0.62);
    fillLight.position.set(4.5, 1.8, 6.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.86);
    rimLight.position.set(0.5, 5.2, -5.5);
    scene.add(rimLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const sharedAssets = createSharedJerseyAssets(maxAnisotropy);
    const preloadedTemplate = getCachedJerseyGlbTemplate();
    const jerseyRigs: JerseyRig3D[] = EDITORIAL_CLUBS.map((club, idx) => {
      const rig = createJerseyRig3D(
        club,
        clubConfigs[idx],
        sharedAssets,
        maxAnisotropy,
        !isSoftwareGl,
        preloadedTemplate
      );
      scene.add(rig.root);
      return rig;
    });

    if (preloadedTemplate && !isSoftwareGl) {
      renderer.compile(scene, camera);
    } else if (!preloadedTemplate) {
      loadJerseyGlbTemplate()
        .then((templateScene) => {
          if (disposed) return;
          for (let i = 0; i < jerseyRigs.length; i++) {
            attachClonedJerseyModelToRig(
              jerseyRigs[i],
              templateScene,
              !isSoftwareGl
            );
            updateJerseyRigAppearance(
              jerseyRigs[i],
              EDITORIAL_CLUBS[i],
              clubConfigs[i]
            );
          }
          if (!isSoftwareGl) {
            renderer.compile(scene, camera);
          }
        })
        .catch((err) => {
          console.error('Failed to load JERSEY_GLB:', err);
        });
    }

    // =========================================================================
    // 3. Dynamic Option Tiles Renderer (Live 3D Texture & Mesh Re-render)
    // =========================================================================
    function refreshActiveJersey3D() {
      const club = EDITORIAL_CLUBS[activeIndex];
      const cfg = clubConfigs[activeIndex];
      updateJerseyRigAppearance(jerseyRigs[activeIndex], club, cfg);
      renderer.render(scene, camera);
      // If active club is also the equipped club, sync immediately
      if (equippedIndex === activeIndex) {
        const nextKit = buildMatchKitFromEditorial(club, cfg);
        callbacksRef.current.onEquipKit?.(nextKit);
      }
    }

    function renderOptionTiles() {
      tilesGrid.innerHTML = '';
      const club = EDITORIAL_CLUBS[activeIndex];
      const cfg = clubConfigs[activeIndex];
      const uVal = layoutMetrics.unit;

      if (activeTab === 'pattern') {
        for (const item of PATTERN_TILES) {
          const isSelected = cfg.pattern === item.id;
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'ekc-tile-btn';
          tile.setAttribute('data-testid', `pattern-${item.id}`);
          tile.setAttribute('data-active', String(isSelected));
          tile.style.padding = `${14 * uVal}px ${16 * uVal}px`;
          tile.style.minHeight = `${82 * uVal}px`;

          tile.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
              <span style="font-size:${11 * uVal}px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:rgba(226,232,240,0.56);">PATTERN</span>
              <span style="width:${10 * uVal}px;height:${10 * uVal}px;border-radius:999px;background:${isSelected ? 'var(--accent)' : 'rgba(255,255,255,0.16)'};box-shadow:${isSelected ? '0 0 10px var(--accent)' : 'none'};"></span>
            </div>
            <div>
              <div style="font-size:${15 * uVal}px;font-weight:700;color:#F4F7FB;">${item.label}</div>
              <div style="font-size:${11.5 * uVal}px;font-weight:500;color:rgba(226,232,240,0.62);">${item.subtitle}</div>
            </div>
          `;
          tile.addEventListener('click', () => {
            cfg.pattern = item.id;
            refreshActiveJersey3D();
            renderOptionTiles();
          });
          tilesGrid.appendChild(tile);
        }
      } else if (activeTab === 'trim') {
        for (const item of TRIM_OPTIONS) {
          const isSelected = cfg.trim === item.id;
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'ekc-tile-btn';
          tile.setAttribute('data-testid', `trim-${item.id}`);
          tile.setAttribute('data-active', String(isSelected));
          tile.style.padding = `${14 * uVal}px ${16 * uVal}px`;
          tile.style.minHeight = `${82 * uVal}px`;

          tile.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
              <span style="width:${22 * uVal}px;height:${22 * uVal}px;border-radius:999px;background:${item.hex};border:1.5px solid rgba(255,255,255,0.28);box-shadow:inset 0 1px 2px rgba(0,0,0,0.25);"></span>
              <span style="font-size:${11 * uVal}px;font-family:'JetBrains Mono',monospace;font-weight:600;color:rgba(226,232,240,0.58);">${item.hex}</span>
            </div>
            <div style="margin-top:${8 * uVal}px;">
              <div style="font-size:${15 * uVal}px;font-weight:700;color:#F4F7FB;">${item.label}</div>
              <div style="font-size:${11.5 * uVal}px;font-weight:500;color:rgba(226,232,240,0.62);">Piping, cuffs &amp; crest trim</div>
            </div>
          `;
          tile.addEventListener('click', () => {
            cfg.trim = item.id;
            cfg.trimHex = item.hex;
            refreshActiveJersey3D();
            renderOptionTiles();
          });
          tilesGrid.appendChild(tile);
        }
      } else if (activeTab === 'collar') {
        for (const item of COLLAR_TILES) {
          const isSelected = cfg.collar === item.id;
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'ekc-tile-btn';
          tile.setAttribute('data-testid', `collar-${item.id}`);
          tile.setAttribute('data-active', String(isSelected));
          tile.style.padding = `${14 * uVal}px ${16 * uVal}px`;
          tile.style.minHeight = `${82 * uVal}px`;

          tile.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
              <span style="font-size:${11 * uVal}px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:rgba(226,232,240,0.56);">NECKLINE</span>
              <span style="width:${10 * uVal}px;height:${10 * uVal}px;border-radius:999px;background:${isSelected ? 'var(--accent)' : 'rgba(255,255,255,0.16)'};box-shadow:${isSelected ? '0 0 10px var(--accent)' : 'none'};"></span>
            </div>
            <div>
              <div style="font-size:${15 * uVal}px;font-weight:700;color:#F4F7FB;">${item.label}</div>
              <div style="font-size:${11.5 * uVal}px;font-weight:500;color:rgba(226,232,240,0.62);">${item.subtitle}</div>
            </div>
          `;
          tile.addEventListener('click', () => {
            cfg.collar = item.id;
            refreshActiveJersey3D();
            renderOptionTiles();
          });
          tilesGrid.appendChild(tile);
        }
      } else {
        for (const item of SHORTS_TILES) {
          const resolvedHex = item.hex ?? club.primary;
          const isSelected = cfg.shorts === item.id;
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'ekc-tile-btn';
          tile.setAttribute('data-testid', `shorts-${item.id}`);
          tile.setAttribute('data-active', String(isSelected));
          tile.style.padding = `${14 * uVal}px ${16 * uVal}px`;
          tile.style.minHeight = `${82 * uVal}px`;

          tile.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
              <span style="width:${22 * uVal}px;height:${22 * uVal}px;border-radius:6px;background:${resolvedHex};border:1.5px solid rgba(255,255,255,0.28);"></span>
              <span style="font-size:${11 * uVal}px;font-family:'JetBrains Mono',monospace;font-weight:600;color:rgba(226,232,240,0.58);">${resolvedHex.toUpperCase()}</span>
            </div>
            <div style="margin-top:${8 * uVal}px;">
              <div style="font-size:${15 * uVal}px;font-weight:700;color:#F4F7FB;">${item.label}</div>
              <div style="font-size:${11.5 * uVal}px;font-weight:500;color:rgba(226,232,240,0.62);">Match shorts &amp; hem band</div>
            </div>
          `;
          tile.addEventListener('click', () => {
            cfg.shorts = item.id;
            cfg.shortsHex = resolvedHex;
            refreshActiveJersey3D();
            renderOptionTiles();
          });
          tilesGrid.appendChild(tile);
        }
      }
    }

    // =========================================================================
    // 4. Proportional Layout Engine (Desktop 1440×956 & Mobile 390×844)
    // =========================================================================
    const layoutMetrics = {
      vw: window.innerWidth,
      vh: window.innerHeight,
      isMobile: false,
      u: 1,
      m: 1,
      unit: 1,
      fx: 0,
      fy: 0,
    };

    function updateLayoutMetrics() {
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(320, window.innerHeight);
      const isMobile = vw < 820 || vw / vh < 0.9;
      const u = Math.min(vw / 1440, vh / 956);
      const m = Math.min(vw / 390, vh / 844);
      const unit = isMobile ? m : u;
      const fx = isMobile ? (vw - 390 * m) * 0.5 : (vw - 1440 * u) * 0.5;
      const fy = isMobile ? (vh - 844 * m) * 0.5 : (vh - 956 * u) * 0.5;

      layoutMetrics.vw = vw;
      layoutMetrics.vh = vh;
      layoutMetrics.isMobile = isMobile;
      layoutMetrics.u = u;
      layoutMetrics.m = m;
      layoutMetrics.unit = unit;
      layoutMetrics.fx = fx;
      layoutMetrics.fy = fy;

      stage.style.setProperty('--u', `${unit}px`);

      // Top Nav positioning
      const padX = isMobile ? 20 * m : fx + 58 * u;
      const padY = isMobile ? 18 * m : fy + 38 * u;
      topNav.style.padding = `${padY}px ${padX}px`;
      brandBtn.style.fontSize = `${(isMobile ? 15 : 17) * unit}px`;
      navRight.style.gap = `${(isMobile ? 12 : 20) * unit}px`;
      clubsNavBtn.style.fontSize = `${(isMobile ? 13 : 15) * unit}px`;
      selectedBadge.style.fontSize = `${(isMobile ? 12 : 13.5) * unit}px`;
      selectedBadge.style.padding = `${7 * unit}px ${14 * unit}px`;
      kickOffNavBtn.style.fontSize = `${(isMobile ? 12.5 : 14) * unit}px`;
      kickOffNavBtn.style.padding = `${8 * unit}px ${16 * unit}px`;

      // Pill typography
      pillTopRow.style.top = `${34 * unit}px`;
      pillTopRow.style.gap = `${4 * unit}px`;
      pillCodeEl.style.fontSize = `${(isMobile ? 18 : 22) * unit}px`;
      pillHintEl.style.fontSize = `${(isMobile ? 10 : 11.5) * unit}px`;
      pillWatermarkEl.style.fontSize = `${(isMobile ? 200 : 280) * unit}px`;
      pillBottomRow.style.bottom = `${(isMobile ? 70 : 82) * unit}px`;
      pillBottomRow.style.gap = `${6 * unit}px`;
      pillOvrEl.style.fontSize = `${(isMobile ? 14 : 16) * unit}px`;
      pillDragHintEl.style.fontSize = `${(isMobile ? 10 : 11) * unit}px`;

      // Lower-Left Masked Hero Title (132u desktop)
      const titleFontSize = isMobile ? 54 * m : 132 * u;
      titleMaskWrap.style.left = `${padX}px`;
      titleMaskWrap.style.bottom = `${isMobile ? 68 * m : fy + 38 * u}px`;
      titleMaskWrap.style.height = `${titleFontSize * 1.14}px`;
      titleCurrentEl.style.fontSize = `${titleFontSize}px`;
      titleIncomingEl.style.fontSize = `${titleFontSize}px`;

      // Lower-Right Counter + Two 34u Round Arrows
      controlsWrap.style.right = `${padX}px`;
      controlsWrap.style.bottom = `${isMobile ? 22 * m : fy + 58 * u}px`;
      controlsWrap.style.gap = `${10 * unit}px`;
      counterEl.style.fontSize = `${(isMobile ? 13 : 15) * unit}px`;
      counterEl.style.marginRight = `${8 * unit}px`;
      const arrowDim = 34 * unit;
      prevArrowBtn.style.width = `${arrowDim}px`;
      prevArrowBtn.style.height = `${arrowDim}px`;
      nextArrowBtn.style.width = `${arrowDim}px`;
      nextArrowBtn.style.height = `${arrowDim}px`;

      // Right Column "Configure / the kit" Panel Layout
      if (isMobile) {
        configPanel.style.left = `${18 * m}px`;
        configPanel.style.right = `${18 * m}px`;
        configPanel.style.top = `${vh * 0.47}px`;
        configPanel.style.bottom = `${16 * m}px`;
        configPanel.style.gap = `${12 * m}px`;
      } else {
        const leftPanelW = fx + 602 * u;
        configPanel.style.left = `${leftPanelW + 76 * u}px`;
        configPanel.style.right = `${fx + 72 * u}px`;
        configPanel.style.top = `${fy + 118 * u}px`;
        configPanel.style.bottom = `${fy + 84 * u}px`;
        configPanel.style.gap = `${22 * u}px`;
      }

      backBtn.style.padding = `${8 * unit}px ${16 * unit}px`;
      backBtn.style.fontSize = `${13 * unit}px`;
      configHeading.style.fontSize = `${(isMobile ? 38 : 68) * unit}px`;
      tabsRow.style.gap = `${8 * unit}px`;
      for (const b of tabButtons.values()) {
        b.style.padding = `${9 * unit}px ${16 * unit}px`;
        b.style.fontSize = `${13 * unit}px`;
      }
      tilesGrid.style.gap = `${12 * unit}px`;
      playCtaBtn.style.padding = `${16 * unit}px ${26 * unit}px`;
      playCtaBtn.style.fontSize = `${16 * unit}px`;

      camera.aspect = vw / vh;
      camera.updateProjectionMatrix();
      renderer.setSize(vw, vh);

      renderOptionTiles();
    }

    // =========================================================================
    // 5. rAF Choreography State Machine (Intro, Instant Interruptible Carousel Glide, Drag, Pill Morph)
    // =========================================================================
    const startTime = performance.now();
    let introProgress = prefersReducedMotion ? 1 : 0;

    // Continuous floating carousel index (starts at 1 = Emerald Royals)
    let carouselPos = activeIndex;

    // Instant, interruptible club switch glide (zero dead delay before sliding!)
    type SwitchPhase = 'idle' | 'sliding';
    let switchPhase: SwitchPhase = 'idle';
    let switchStartTime = 0;
    let switchFromPos = activeIndex;
    let switchFromIdx = activeIndex;
    let switchToIdx = activeIndex;
    let switchDir: 1 | -1 = 1;
    let pillOpacity = 1;
    let titleSlideProgress = 1;

    // Pointer drag state on carousel stage
    let isPointerDown = false;
    let isDraggingCarousel = false;
    let isDraggingInspect = false;
    let dragStartX = 0;
    let dragCurrentX = 0;
    let dragBasePos = activeIndex;
    let dragSnapActive = false;
    let dragSnapStartTime = 0;
    let dragSnapFromPos = activeIndex;
    let dragSnapToIdx = activeIndex;

    // Active jersey inspect yaw (±45° when configurator is open)
    let inspectYawRad = 0;
    let targetInspectYawRad = 0;
    let dragStartInspectYaw = 0;

    // Responsive Pill-to-Panel Morph state:
    // Opening: 520ms smooth spring out with subtle 4% right-edge spring settle
    // Closing: 440ms inOut3 back to 0.0
    type ConfigMorphPhase = 'closed' | 'opening' | 'open' | 'closing';
    let morphPhase: ConfigMorphPhase = 'closed';
    let morphPhaseStart = 0;
    let morphStartProgress = 0;
    let morphWidthFactor = 0; // 0 = pill, 1 = panel
    let morphProgress = 0; // 0 = carousel, 1 = configurator open

    // Idle autoplay timer (paused on interaction or open configurator)
    let lastInteractionTime = performance.now();
    let isPointerHoveringStage = false;

    const markInteraction = () => {
      lastInteractionTime = performance.now();
    };

    function applyActiveClubDOM(idx: number) {
      const club = EDITORIAL_CLUBS[idx];
      applyClubPaletteVariables(club);
      pillCodeEl.textContent = club.code;
      pillWatermarkEl.textContent = club.mark;
      pillOvrEl.textContent = `${club.ovr} OVR`;
      pillEl.setAttribute('aria-label', `Configure ${club.fullName} kit`);
      counterEl.textContent = formatCounter(idx);
      renderOptionTiles();
    }

    function requestClubStep(dir: 1 | -1) {
      if (morphPhase !== 'closed') return;
      const nextIdx = wrapClubIndex(activeIndex + dir);
      if (prefersReducedMotion) {
        activeIndex = nextIdx;
        carouselPos = activeIndex;
        renderTitleMarkup(titleCurrentEl, EDITORIAL_CLUBS[activeIndex]);
        titleCurrentEl.style.transform = 'translateY(0%)';
        titleIncomingEl.style.transform = 'translateY(105%)';
        applyActiveClubDOM(activeIndex);
        return;
      }

      // Immediately retarget from current live carouselPos with zero initial delay
      dragSnapActive = false;
      switchFromPos = carouselPos;
      switchFromIdx = activeIndex;
      switchToIdx = nextIdx;
      activeIndex = nextIdx;
      switchDir = dir;
      switchPhase = 'sliding';
      switchStartTime = performance.now();

      applyActiveClubDOM(activeIndex);
      renderTitleMarkup(titleCurrentEl, EDITORIAL_CLUBS[switchFromIdx]);
      renderTitleMarkup(titleIncomingEl, EDITORIAL_CLUBS[switchToIdx]);
      titleSlideProgress = 0;
    }

    function openConfigurator() {
      markInteraction();
      if (morphPhase === 'open' || morphPhase === 'opening') {
        return;
      }
      if (prefersReducedMotion) {
        morphPhase = 'open';
        morphWidthFactor = 1;
        morphProgress = 1;
        renderOptionTiles();
        return;
      }
      morphStartProgress = morphProgress;
      morphPhase = 'opening';
      morphPhaseStart = performance.now();
      renderOptionTiles();
    }

    function closeConfigurator() {
      markInteraction();
      if (morphPhase === 'closed' || morphPhase === 'closing') {
        return;
      }
      targetInspectYawRad = 0;
      if (prefersReducedMotion) {
        morphPhase = 'closed';
        morphWidthFactor = 0;
        morphProgress = 0;
        return;
      }
      morphStartProgress = morphProgress;
      morphPhase = 'closing';
      morphPhaseStart = performance.now();
    }

    // =========================================================================
    // 6. "+" Button Flying Mini-Jersey Arc (850ms inOut3, -sin(πt)*120u) & Squish
    // =========================================================================
    function triggerPlusEquipAnimation() {
      markInteraction();
      equippedIndex = activeIndex;
      const club = EDITORIAL_CLUBS[activeIndex];
      const cfg = clubConfigs[activeIndex];
      const builtKit = buildMatchKitFromEditorial(club, cfg);
      callbacksRef.current.onEquipKit?.(builtKit);

      const startRect = plusBtn.getBoundingClientRect();
      const targetRect = selectedBadge.getBoundingClientRect();
      const startX = startRect.left + startRect.width * 0.5;
      const startY = startRect.top + startRect.height * 0.5;
      const endX = targetRect.left + targetRect.width * 0.5;
      const endY = targetRect.top + targetRect.height * 0.5;

      if (prefersReducedMotion) {
        selectedBadge.textContent = `Selected: ${club.code}`;
        return;
      }

      // Create mini jersey sprite clone
      const sprite = document.createElement('div');
      const spriteSize = Math.max(42, 54 * layoutMetrics.unit);
      sprite.style.cssText = `
        position:fixed;
        left:0;
        top:0;
        width:${spriteSize}px;
        height:${spriteSize}px;
        z-index:20;
        pointer-events:none;
        will-change:transform,opacity;
        filter:drop-shadow(0 10px 18px rgba(14,20,38,0.24));
      `;

      // Paint crisp mini jersey SVG using the active club's primary & trim
      const trimColor = cfg.trimHex || club.secondary;
      sprite.innerHTML = `
        <svg viewBox="0 0 64 64" width="100%" height="100%">
          <path d="M21 10 L10 17 L4 31 L14 37 L18 28 V54 H46 V28 L50 37 L60 31 L54 17 L43 10 C38 16 26 16 21 10 Z"
            fill="${club.primary}" stroke="${trimColor}" stroke-width="3.5" stroke-linejoin="round"/>
          <text x="32" y="39" text-anchor="middle" fill="${trimColor}" font-family="'Inter Tight',sans-serif" font-weight="800" font-size="16">${club.squadNumber}</text>
        </svg>
      `;
      stage.appendChild(sprite);

      const flyStart = performance.now();
      const flyDur = 850;
      const arcLift = 120 * layoutMetrics.unit;

      const stepFly = (now: number) => {
        const rawT = clamp01((now - flyStart) / flyDur);
        const e = easeInOut3(rawT);
        const x = lerp(startX, endX, e);
        const y = lerp(startY, endY, e) - Math.sin(Math.PI * rawT) * arcLift;
        const scale = lerp(1.05, 0.42, e);
        const rot = lerp(0, 14, e);
        sprite.style.transform = `translate3d(${x - spriteSize * 0.5}px, ${y - spriteSize * 0.5}px, 0) scale(${scale}) rotate(${rot}deg)`;
        sprite.style.opacity = String(rawT > 0.88 ? 1 - (rawT - 0.88) / 0.12 : 1);

        if (rawT < 1) {
          requestAnimationFrame(stepFly);
        } else {
          sprite.remove();
          selectedBadge.textContent = `Selected: ${club.code}`;
          if (typeof selectedBadge.animate === 'function') {
            selectedBadge.animate(
              [
                { transform: 'scale(1, 1)' },
                { transform: 'scale(1.18, 0.84)' },
                { transform: 'scale(0.93, 1.07)' },
                { transform: 'scale(1.04, 0.98)' },
                { transform: 'scale(1, 1)' },
              ],
              {
                duration: 420,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              }
            );
          }
        }
      };
      requestAnimationFrame(stepFly);
    }

    // =========================================================================
    // 7. Wire Interactive Event Listeners (Buttons, Keyboard, Wheel, Pointer Drag)
    // =========================================================================
    pillEl.addEventListener('click', (e) => {
      if (isDraggingCarousel || isDraggingInspect) return;
      e.stopPropagation();
      if (morphPhase === 'closed') {
        openConfigurator();
      }
    });

    pillEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (morphPhase === 'closed') {
          openConfigurator();
        }
      }
    });

    plusBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerPlusEquipAnimation();
    });

    prevArrowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      markInteraction();
      requestClubStep(-1);
    });

    nextArrowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      markInteraction();
      requestClubStep(1);
    });

    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeConfigurator();
    });

    clubsNavBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      markInteraction();
      if (morphPhase !== 'closed') {
        closeConfigurator();
      } else {
        const club = EDITORIAL_CLUBS[equippedIndex];
        const cfg = clubConfigs[equippedIndex];
        callbacksRef.current.onSaveKit(buildMatchKitFromEditorial(club, cfg));
      }
    });

    brandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const club = EDITORIAL_CLUBS[equippedIndex];
      const cfg = clubConfigs[equippedIndex];
      callbacksRef.current.onSaveKit(buildMatchKitFromEditorial(club, cfg));
    });

    const handleConfirmAndPlay = () => {
      equippedIndex = activeIndex;
      const club = EDITORIAL_CLUBS[activeIndex];
      const cfg = clubConfigs[activeIndex];
      const builtKit = buildMatchKitFromEditorial(club, cfg);
      if (callbacksRef.current.onPlayWithKit) {
        callbacksRef.current.onPlayWithKit(builtKit);
      } else {
        callbacksRef.current.onSaveKit(builtKit);
      }
    };

    playCtaBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleConfirmAndPlay();
    });

    kickOffNavBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleConfirmAndPlay();
    });

    // Keyboard navigation: ArrowLeft, ArrowRight, Enter, Escape
    const handleKeyDown = (e: KeyboardEvent) => {
      markInteraction();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        requestClubStep(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        requestClubStep(1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (morphPhase !== 'closed') {
          closeConfigurator();
        } else {
          const club = EDITORIAL_CLUBS[equippedIndex];
          const cfg = clubConfigs[equippedIndex];
          callbacksRef.current.onSaveKit(buildMatchKitFromEditorial(club, cfg));
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });

    // Gesture-locked Mouse Wheel / Trackpad handler (prevents double-skips)
    let wheelGestureLocked = false;
    let lastWheelAbsDelta = 0;
    let wheelUnlockTimer = 0;

    const handleWheel = (e: WheelEvent) => {
      if (morphPhase !== 'closed') return;
      markInteraction();
      const primaryDelta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const absDelta = Math.abs(primaryDelta);

      // If delta decays significantly, unlock gesture early for next intentional flick
      if (absDelta < lastWheelAbsDelta * 0.45 && absDelta < 12) {
        wheelGestureLocked = false;
      }
      lastWheelAbsDelta = absDelta;

      if (wheelGestureLocked || absDelta < 14) return;
      wheelGestureLocked = true;
      window.clearTimeout(wheelUnlockTimer);
      wheelUnlockTimer = window.setTimeout(() => {
        wheelGestureLocked = false;
      }, 460);

      requestClubStep(primaryDelta > 0 ? 1 : -1);
    };
    stage.addEventListener('wheel', handleWheel, { passive: true });

    // Pointer Drag on Stage (Carousel swipe >8px fades pill & snaps ±1 in 650ms out3;
    // when configurator is open, dragging left panel rotates active 3D jersey ±45°)
    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('button') ||
        target?.closest('[data-testid="configure-kit-panel"]')
      ) {
        return;
      }
      markInteraction();
      isPointerDown = true;
      isDraggingCarousel = false;
      isDraggingInspect = false;
      dragStartX = e.clientX;
      dragCurrentX = e.clientX;
      dragBasePos = carouselPos;
      dragStartInspectYaw = targetInspectYawRad;
    };

    const handlePointerMove = (e: PointerEvent) => {
      isPointerHoveringStage = true;
      if (!isPointerDown) return;
      markInteraction();
      dragCurrentX = e.clientX;
      const dx = dragCurrentX - dragStartX;

      if (morphPhase === 'open') {
        if (Math.abs(dx) > 4) {
          isDraggingInspect = true;
          const maxRad = THREE.MathUtils.degToRad(45);
          const norm = dx / Math.max(180, 260 * layoutMetrics.unit);
          targetInspectYawRad = Math.max(
            -maxRad,
            Math.min(maxRad, dragStartInspectYaw + norm * maxRad)
          );
        }
        return;
      }

      if (morphPhase !== 'closed' || switchPhase !== 'idle') return;

      if (Math.abs(dx) > 8) {
        isDraggingCarousel = true;
        dragSnapActive = false;
        const slotSpanPx = Math.max(220, 380 * layoutMetrics.unit);
        carouselPos = wrapClubIndex(dragBasePos - dx / slotSpanPx);
      }
    };

    const handlePointerUp = () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      markInteraction();

      if (isDraggingInspect) {
        setTimeout(() => {
          isDraggingInspect = false;
        }, 0);
        return;
      }

      if (isDraggingCarousel) {
        const dx = dragCurrentX - dragStartX;
        const threshold = Math.max(42, 64 * layoutMetrics.unit);
        const stepDir: 1 | -1 | 0 =
          dx < -threshold ? 1 : dx > threshold ? -1 : 0;
        const targetIdx = wrapClubIndex(activeIndex + stepDir);

        dragSnapFromPos = carouselPos;
        dragSnapToIdx = targetIdx;
        dragSnapStartTime = performance.now();
        dragSnapActive = true;

        if (targetIdx !== activeIndex) {
          activeIndex = targetIdx;
          renderTitleMarkup(titleCurrentEl, EDITORIAL_CLUBS[activeIndex]);
          titleCurrentEl.style.transform = 'translateY(0%)';
          titleIncomingEl.style.transform = 'translateY(105%)';
          applyActiveClubDOM(activeIndex);
        }

        setTimeout(() => {
          isDraggingCarousel = false;
        }, 0);
      }
    };

    stage.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    stage.addEventListener('pointerleave', () => {
      isPointerHoveringStage = false;
    });

    const handleResize = () => {
      updateLayoutMetrics();
    };
    window.addEventListener('resize', handleResize);
    updateLayoutMetrics();

    // =========================================================================
    // 8. Main rAF Choreography & 3D Projection Loop (Full Native 60–120 FPS)
    // =========================================================================
    let frameId = 0;
    let disposed = false;

    function tick() {
      if (disposed) return;
      if (stage.scrollLeft !== 0) stage.scrollLeft = 0;
      if (stage.scrollTop !== 0) stage.scrollTop = 0;
      const now = performance.now();

      // 8A. Load Intro (900ms snappy staggered slide-in + pill rise)
      if (!prefersReducedMotion && introProgress < 1) {
        introProgress = clamp01((now - startTime) / 900);
      } else {
        introProgress = 1;
      }

      // 8B. Idle Autoplay (after 12s idle pause when not interacting & configurator closed)
      if (
        !prefersReducedMotion &&
        introProgress >= 1 &&
        morphPhase === 'closed' &&
        switchPhase === 'idle' &&
        !isPointerDown &&
        !dragSnapActive &&
        !isPointerHoveringStage &&
        now - lastInteractionTime > 12000
      ) {
        lastInteractionTime = now;
        requestClubStep(1);
      }

      // 8C. Instant-Response Club Switch Glide (500ms easeOut4 carousel + 440ms masked title + subtle pill breath):
      if (switchPhase === 'sliding') {
        const t = clamp01((now - switchStartTime) / 500);
        const e = easeOut4(t);
        const delta = wrapSlotDelta(switchToIdx - switchFromPos);
        carouselPos = wrapClubIndex(switchFromPos + delta * e);

        // Subtle pill breath during club switch (stays visible instead of disappearing for 300ms)
        pillOpacity = 1 - Math.sin(Math.PI * t) * 0.14;

        // Masked vertical title swap (-105% / +105%)
        titleSlideProgress = clamp01((now - switchStartTime) / 440);
        const te = easeOut4(titleSlideProgress);
        const outY = -105 * switchDir * te;
        const inY = 105 * switchDir * (1 - te);
        titleCurrentEl.style.transform = `translateY(${outY}%)`;
        titleIncomingEl.style.transform = `translateY(${inY}%)`;

        if (t >= 1) {
          carouselPos = switchToIdx;
          pillOpacity = 1;
          renderTitleMarkup(titleCurrentEl, EDITORIAL_CLUBS[switchToIdx]);
          titleCurrentEl.style.transform = 'translateY(0%)';
          titleIncomingEl.style.transform = 'translateY(105%)';
          switchPhase = 'idle';
        }
      }

      // 8D. Pointer Drag Snap (460ms out4)
      if (isDraggingCarousel) {
        pillOpacity = lerp(pillOpacity, 0.25, 0.22);
      } else if (dragSnapActive) {
        const t = clamp01((now - dragSnapStartTime) / 460);
        const e = easeOut4(t);
        const delta = wrapSlotDelta(dragSnapToIdx - dragSnapFromPos);
        carouselPos = wrapClubIndex(dragSnapFromPos + delta * e);
        pillOpacity = lerp(0.35, 1, e);
        if (t >= 1) {
          carouselPos = dragSnapToIdx;
          pillOpacity = 1;
          dragSnapActive = false;
        }
      } else if (switchPhase === 'idle') {
        pillOpacity = 1;
      }

      // 8E. Responsive Pill-to-Panel Morph Choreography:
      // 520ms smooth spring-out open -> 440ms easeInOut3 close
      if (morphPhase === 'opening') {
        const t = clamp01((now - morphPhaseStart) / 520);
        const e = easeOut4(t);
        const springOvershoot = Math.sin(Math.PI * t) * 0.045 * (1 - t);
        morphProgress = lerp(morphStartProgress, 1.0, e);
        morphWidthFactor = morphProgress + springOvershoot;
        if (t >= 1) {
          morphWidthFactor = 1.0;
          morphProgress = 1.0;
          morphPhase = 'open';
        }
      } else if (morphPhase === 'closing') {
        const t = clamp01((now - morphPhaseStart) / 440);
        const e = easeInOut3(t);
        morphProgress = lerp(morphStartProgress, 0.0, e);
        morphWidthFactor = morphProgress;
        if (t >= 1) {
          morphWidthFactor = 0;
          morphProgress = 0;
          morphPhase = 'closed';
        }
      }

      // 8F. Compute Pill Geometry & Apply to DOM
      const { vw, vh, isMobile, u, m, unit, fx, fy } = layoutMetrics;
      const introPillE = easeOut4(clamp01((introProgress - 0.08) / 0.72));
      const introRiseY = (1 - introPillE) * 140 * unit;

      const basePillW = isMobile ? 210 * m : 253 * u;
      const basePillH = isMobile ? 430 * m : 629 * u;
      const basePillX = isMobile
        ? vw * 0.5 - basePillW * 0.5
        : fx + (720 - 126.5) * u;
      const basePillY = (isMobile ? fy + 118 * m : fy + 148 * u) + introRiseY;
      const basePillRadius = basePillW * 0.5;

      const mpEased = easeInOut3(morphProgress);
      const targetPanelW = isMobile ? vw : fx + 602 * u;
      const targetPanelH = isMobile ? vh * 0.44 : vh;

      const curPillX = lerp(basePillX, 0, Math.min(1, morphWidthFactor));
      const curPillY = lerp(basePillY, 0, mpEased);
      const curPillW = isMobile
        ? lerp(basePillW, targetPanelW, Math.min(1, morphWidthFactor))
        : lerp(basePillW, targetPanelW, morphWidthFactor);
      const curPillH = isMobile
        ? lerp(basePillH, targetPanelH, morphWidthFactor)
        : lerp(basePillH, targetPanelH, mpEased);

      const leftRadius = lerp(basePillRadius, 0, mpEased);
      const rightRadius = isMobile
        ? lerp(basePillRadius, 36 * m, mpEased)
        : lerp(basePillRadius, 80 * u, mpEased);

      pillEl.style.transform = `translate3d(${curPillX.toFixed(1)}px, ${curPillY.toFixed(1)}px, 0)`;
      pillEl.style.width = `${Math.max(10, curPillW).toFixed(1)}px`;
      pillEl.style.height = `${Math.max(10, curPillH).toFixed(1)}px`;
      if (isMobile) {
        pillEl.style.borderRadius = `${leftRadius.toFixed(1)}px ${leftRadius.toFixed(1)}px ${rightRadius.toFixed(1)}px ${rightRadius.toFixed(1)}px`;
      } else {
        pillEl.style.borderRadius = `${leftRadius.toFixed(1)}px ${rightRadius.toFixed(1)}px ${rightRadius.toFixed(1)}px ${leftRadius.toFixed(1)}px`;
      }

      const effectivePillOpacity =
        morphProgress > 0.01 ? 1 : pillOpacity * introPillE;
      pillEl.style.opacity = effectivePillOpacity.toFixed(3);
      pillEl.style.cursor = morphPhase === 'closed' ? 'pointer' : 'grab';
      pillHintEl.style.opacity = (1 - mpEased).toFixed(3);
      pillDragHintEl.style.opacity = mpEased > 0.8 ? '0.72' : '0';

      // Position 45u "+" Equip Button at bottom of pill
      const plusDim = 45 * unit;
      const plusCenterX = basePillX + basePillW * 0.5;
      const plusCenterY = basePillY + basePillH - 36 * unit;
      plusBtn.style.width = `${plusDim}px`;
      plusBtn.style.height = `${plusDim}px`;
      plusBtn.style.left = `${plusCenterX}px`;
      plusBtn.style.top = `${plusCenterY}px`;
      plusBtn.style.transform = 'translate(-50%, -50%)';
      const plusVis = (1 - mpEased) * pillOpacity * introPillE;
      plusBtn.style.opacity = plusVis.toFixed(3);
      plusBtn.style.pointerEvents =
        plusVis > 0.6 && morphPhase === 'closed' ? 'auto' : 'none';

      // Fade Carousel Title & Controls during Morph; Reveal Right Configurator Column
      const carouselHudAlpha = (1 - mpEased) * introPillE;
      titleMaskWrap.style.opacity = carouselHudAlpha.toFixed(3);
      controlsWrap.style.opacity = carouselHudAlpha.toFixed(3);
      controlsWrap.style.pointerEvents =
        carouselHudAlpha > 0.5 ? 'auto' : 'none';

      const configAlpha = clamp01((mpEased - 0.25) / 0.75);
      configPanel.style.opacity = configAlpha.toFixed(3);
      configPanel.style.transform = `translate3d(${(1 - configAlpha) * 28 * unit}px, 0, 0)`;
      configPanel.style.pointerEvents =
        morphPhase === 'open' || configAlpha > 0.75 ? 'auto' : 'none';

      // 8G. Project 5 Carousel DOM Slot Coordinates into 3D Three.js World Space
      const visH =
        2 *
        camera.position.z *
        Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const visW = visH * camera.aspect;
      const jerseyModelHeight = 1.92; // Vertical span of sculpted 3D jersey mesh

      const centerSlotX = isMobile ? vw * 0.5 : fx + 720 * u;
      const centerSlotY = isMobile ? fy + 300 * m : fy + 424 * u;
      const step1X = isMobile ? vw * 0.56 : Math.max(380 * u, vw * 0.268);
      const step2X = isMobile ? vw * 1.08 : Math.max(710 * u, vw * 0.512);

      // Smoothly damp inspect rotation
      inspectYawRad = lerp(inspectYawRad, targetInspectYawRad, 0.14);
      const idleYawRad =
        Math.sin(now * 0.00125) * THREE.MathUtils.degToRad(10);
      const idleFloatPx = Math.sin(now * 0.0018) * 5.5 * unit;

      for (let i = 0; i < EDITORIAL_CLUBS.length; i++) {
        const rig = jerseyRigs[i];
        const rel = wrapSlotDelta(i - carouselPos);
        const absRel = Math.abs(rel);

        // Staggered intro slide-in per slot
        const slotDelay = Math.min(0.32, absRel * 0.09);
        const slotIntroE = easeOut4(
          clamp01((introProgress - slotDelay) / (1 - slotDelay))
        );
        const introOffsetX = (1 - slotIntroE) * (rel >= 0 ? 180 : -180) * unit;
        const introOffsetY = (1 - slotIntroE) * 45 * unit;

        // Horizontal slot screen coordinate (with outer 2 jerseys peeking off viewport edges)
        let dxPx = 0;
        if (absRel <= 1) {
          dxPx = rel * step1X;
        } else {
          dxPx =
            Math.sign(rel) * (step1X + (absRel - 1) * (step2X - step1X));
        }

        // Height in screen pixels (center largest overhanging pill; flanks smaller)
        const baseCenterH = isMobile ? 236 * m : 392 * u;
        const baseFlank1H = isMobile ? 162 * m : 272 * u;
        const baseFlank2H = isMobile ? 128 * m : 220 * u;

        let slotHeightPx = baseCenterH;
        if (absRel <= 1) {
          slotHeightPx = lerp(baseCenterH, baseFlank1H, absRel);
        } else if (absRel <= 2) {
          slotHeightPx = lerp(baseFlank1H, baseFlank2H, absRel - 1);
        } else {
          slotHeightPx = lerp(baseFlank2H, baseFlank2H * 0.65, absRel - 2);
        }

        let slotScreenX = centerSlotX + dxPx + introOffsetX;
        let slotScreenY =
          centerSlotY +
          absRel * 12 * unit +
          (absRel < 0.35 ? idleFloatPx * (1 - absRel / 0.35) : 0) +
          introOffsetY;

        // If morphing into "Configure the Kit" left panel:
        // Active jersey flies smoothly (inOut3) and scales up into the left panel while side jerseys fade out
        const isActiveClub = i === activeIndex;
        if (mpEased > 0.001) {
          if (isActiveClub) {
            const panelTargetX = isMobile
              ? vw * 0.5
              : (fx + 602 * u) * 0.5;
            const panelTargetY = isMobile
              ? vh * 0.23 + idleFloatPx * 0.5
              : vh * 0.5 + idleFloatPx * 0.6;
            const panelTargetH = isMobile ? 235 * m : 510 * u;

            slotScreenX = lerp(slotScreenX, panelTargetX, mpEased);
            slotScreenY = lerp(slotScreenY, panelTargetY, mpEased);
            slotHeightPx = lerp(slotHeightPx, panelTargetH, mpEased);
          } else {
            // Side jerseys drift outward and scale down during morph
            slotScreenX += Math.sign(rel || 1) * 140 * unit * mpEased;
            slotHeightPx *= 1 - mpEased * 0.92;
          }
        }

        // Sync hidden DOM slot element via transform so it never alters layout scroll bounds
        const slotEl = slotEls[i];
        slotEl.style.transform = `translate3d(${(slotScreenX - slotHeightPx * 0.45).toFixed(1)}px, ${(slotScreenY - slotHeightPx * 0.5).toFixed(1)}px, 0)`;
        slotEl.style.width = `${(slotHeightPx * 0.9).toFixed(1)}px`;
        slotEl.style.height = `${slotHeightPx.toFixed(1)}px`;

        // Project screen pixel coordinates (slotScreenX, slotScreenY) to 3D world space
        const worldX = (slotScreenX / vw - 0.5) * visW;
        const worldY = (0.5 - slotScreenY / vh) * visH;
        const worldZ = isActiveClub
          ? lerp(0.35, 0.55, mpEased)
          : -absRel * 0.28;
        const worldScale =
          Math.max(0.001, (slotHeightPx / vh) * (visH / jerseyModelHeight)) *
          slotIntroE;

        rig.root.visible =
          (!mpEased || isActiveClub || mpEased < 0.96) && absRel < 2.45;
        rig.root.position.set(worldX, worldY, worldZ);
        rig.root.scale.setScalar(worldScale);

        // Gentle slow idle yaw (±10°) on center jersey + drag-to-inspect rotation (±45°) when configurator is open
        const centerWeight = clamp01(1 - absRel);
        const totalYaw =
          idleYawRad * centerWeight +
          (isActiveClub ? inspectYawRad * mpEased : -rel * 0.14);
        rig.jerseyGroup.rotation.y = totalYaw;
        rig.jerseyGroup.rotation.x = isActiveClub
          ? Math.sin(now * 0.001) * 0.025
          : 0.02;
      }

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    // =========================================================================
    // 9. Clean WebGL & Event Disposal on Unmount
    // =========================================================================
    return () => {
      disposed = true;
      soundEngine.stopLockerRoomMusic();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearTimeout(wheelUnlockTimer);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('resize', handleResize);
      envTarget.dispose();
      disposeSharedJerseyAssets(sharedAssets, jerseyRigs);
      renderer.dispose();
      host.innerHTML = '';
    };
  }, []);

  return <div ref={mountRef} />;
};
