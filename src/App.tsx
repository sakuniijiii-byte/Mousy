import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Game, INITIAL_HUD, type Hud, type Quality } from './game/game';
import type { Action } from './game/input';
import refPhoto from './assets/ref/basement.webp';
import kitchenPhoto from './assets/ref/kitchen.webp';
import gardenCard from './assets/ref/garden_card.webp';
import houseCard from './assets/ref/house_card.webp';
import endingPet from './assets/ref/ending_pet.webp';
import endingHuman from './assets/ref/ending_human.webp';
import endingCat from './assets/ref/ending_cat.webp';
import endingKing from './assets/ref/ending_king.webp';
import endingColony from './assets/ref/ending_colony.webp';
const ENDING_ART: Record<string, string> = { pet: endingPet, human: endingHuman, cat: endingCat, king: endingKing, colony: endingColony };
import { CHAPTERS, DISTRICTS, ENDINGS, FINALE, MISSIONS, RULERS } from './game/story';
import {
  EMPTY_JOURNEY, journeyTotals, loadJourney, mergeJourney, resumeChapter, saveJourney, storyComplete, unlockedChapters,
  type Journey,
} from './game/journey';

const safe = (side: 'top' | 'right' | 'bottom' | 'left', px: number) => `calc(env(safe-area-inset-${side}, 0px) + ${px}px)`;

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}

const Icon = {
  jump: (
    <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 19V6" />
      <path d="M6 11l6-6 6 6" />
      <path d="M7 21h10" opacity=".5" />
    </svg>
  ),
  nose: (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3c-1 4-5 7-5 11a5 5 0 0 0 10 0c0-4-4-7-5-11z" />
      <path d="M9.5 15.5h.01M14.5 15.5h.01" strokeWidth="3" />
      <path d="M3 9c1.5.3 2.6 1 3.4 2M21 9c-1.5.3-2.6 1-3.4 2" opacity=".6" />
    </svg>
  ),
  paw: (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden>
      <ellipse cx="12" cy="16" rx="5" ry="4" />
      <circle cx="5.5" cy="11" r="2.1" />
      <circle cx="9.5" cy="6.5" r="2.2" />
      <circle cx="14.5" cy="6.5" r="2.2" />
      <circle cx="18.5" cy="11" r="2.1" />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden>
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  ),
  cheeseBig: (
    <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 17V10l11-5c4 0 7 2.5 7 5v7z" />
      <path d="M3 10h18" />
      <circle cx="9" cy="14" r="1" />
      <circle cx="15.5" cy="13.5" r="1.4" />
    </svg>
  ),
  wheel: (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 3.5v6.3M12 14.2v6.3M3.5 12h6.3M14.2 12h6.3" />
    </svg>
  ),
  cheese: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 17V10l11-5c4 0 7 2.5 7 5v7z" />
      <path d="M3 10h18" />
      <circle cx="9" cy="14" r="1" />
      <circle cx="15.5" cy="13.5" r="1.4" />
    </svg>
  ),
  window: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M12 3v18M4 12h16" />
    </svg>
  ),
};

function HoldButton(props: {
  action: Action;
  game: React.RefObject<Game | null>;
  className?: string;
  style?: CSSProperties;
  label: string;
  children: ReactNode;
}) {
  const { action, game, className, style, label, children } = props;
  const down = (e: RPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    game.current?.press(action);
  };
  const up = (e: RPointerEvent) => {
    e.preventDefault();
    game.current?.release(action);
  };
  return (
    <button
      type="button"
      aria-label={label}
      className={`hud-btn pointer-events-auto ${className ?? ''}`}
      style={style}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export default function App() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const [sens, setSens] = useState(1);
  const [portrait, setPortrait] = useState(false);

  useEffect(() => {
    const g = new Game(wrapRef.current!, layerRef.current!, (p) => setHud((h) => ({ ...h, ...p })));
    game.current = g;
    void g.init();
    const onResize = () => setPortrait(window.innerHeight > window.innerWidth * 1.1);
    onResize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      g.dispose();
      game.current = null;
    };
  }, []);

  // remember the player's settings between visits
  const save = useCallback((patch: Record<string, unknown>) => {
    try {
      localStorage.setItem('cheese-rider', JSON.stringify({ ...JSON.parse(localStorage.getItem('cheese-rider') || '{}'), ...patch }));
    } catch {
      /* private mode */
    }
  }, []);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem('cheese-rider') || '{}');
      if (typeof s.sens === 'number') {
        setSens(s.sens);
        game.current?.setSensitivity(s.sens);
      }
      if (typeof s.muted === 'boolean') game.current?.setMuted(s.muted);
      if (s.quality === 'low' || s.quality === 'med' || s.quality === 'high') game.current?.setQuality(s.quality);
    } catch {
      /* ignore */
    }
  }, []);
  const resume = useCallback(() => game.current?.setPaused(false), []);
  const toggleFs = useCallback(() => {
    const d = document;
    if (d.fullscreenElement) void d.exitFullscreen?.();
    else void d.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);
  const canFs = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

  const { phase, touch, chapter } = hud;
  // ---- one save file for the whole story
  const [journey, setJourney] = useState<Journey>(EMPTY_JOURNEY);
  const journeyRef = useRef<Journey>(EMPTY_JOURNEY);
  useEffect(() => {
    journeyRef.current = journey;
  }, [journey]);
  useEffect(() => {
    const j = loadJourney();
    // bring forward progress saved by older builds (they only stored a done list)
    try {
      const legacy = JSON.parse(localStorage.getItem('cheese-rider') || '{}').done;
      if (Array.isArray(legacy)) {
        const extra = legacy.filter((n: unknown): n is number => typeof n === 'number' && n >= 1 && n <= 4);
        j.done = [...new Set([...j.done, ...extra])].sort((a, b) => a - b);
      }
    } catch {
      /* ignore */
    }
    setJourney(j);
    game.current?.setJourney({ endings: j.endings });
  }, []);
  // fold each finished chapter into the journey (best crumbs, fastest time, endings)
  useEffect(() => {
    if (phase !== 'end') return;
    const cur = journeyRef.current;
    const next = mergeJourney(cur, chapter, hud.crumbs, hud.time, hud.endings);
    if (JSON.stringify(next) === JSON.stringify(cur)) return;
    setJourney(next);
    saveJourney(next);
    game.current?.setJourney({ endings: next.endings });
  }, [phase, chapter, hud.crumbs, hud.time, hud.endings]);
  const done = journey.done;
  const open = unlockedChapters(journey);
  const resumeAt = resumeChapter(journey);
  const totals = journeyTotals(journey);
  const fresh = journey.done.length === 0;
  const cardArt = (key: string) => (key === 'garden' ? gardenCard : key === 'house' ? houseCard : key === 'basement' ? refPhoto : kitchenPhoto);
  const devBuild = !!(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV;
  const unlockAll = () => {
    const next: Journey = { ...journeyRef.current, done: [1, 2, 3] };
    setJourney(next);
    saveJourney(next);
    game.current?.setJourney({ endings: next.endings });
  };
  const playing = phase === 'play';
  const showHud = playing && !hud.bars && !hud.paused;
  const kitchen = chapter === 2;
  const ch3 = chapter === 3;
  const house = chapter === 4;

  return (
    <div className="fixed inset-0 overflow-hidden bg-black text-[#f3ead9]">
      {/* 3D canvas */}
      <div ref={wrapRef} className="absolute inset-0" />
      {/* filmic overlays */}
      <div className="vignette pointer-events-none absolute inset-0" style={{ opacity: house ? 0.25 : ch3 ? 0.3 : kitchen ? 0.55 : 1 }} />
      <div className="grain pointer-events-none absolute inset-0" />
      {/* touch / mouse capture layer (thumb-stick lives in here) */}
      <div ref={layerRef} className="absolute inset-0" style={{ touchAction: 'none', cursor: 'grab', visibility: playing && !hud.paused ? 'visible' : 'hidden' }} />

      {/* cinematic bars */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bg-black transition-[height] duration-700 ease-out" style={{ height: hud.bars ? '11vh' : 0 }} />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black transition-[height] duration-700 ease-out" style={{ height: hud.bars ? '11vh' : 0 }} />

      {/* ---------- in-game HUD ---------- */}
      <div className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${showHud ? 'opacity-100' : 'opacity-0'}`}>
        <div className="absolute flex max-w-[72vw] flex-col items-start gap-1.5" style={{ top: safe('top', 14), left: safe('left', 14) }}>
          {hud.objective && (
            <div
              key={hud.objective}
              className="anim-rise flex max-w-full items-center gap-2 rounded-full border border-amber-200/20 bg-black/55 py-1.5 pl-2.5 pr-4 text-[13px] font-medium tracking-wide text-amber-100 backdrop-blur-sm sm:text-sm"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-300/90 text-black">{kitchen ? Icon.window : Icon.cheese}</span>
              <span className="truncate">{hud.objective}</span>
            </div>
          )}
          {hud.chapter >= 2 && (
            <div className="flex items-center gap-1.5 rounded-full border border-amber-200/20 bg-black/55 py-1 pl-2 pr-3 text-[13px] font-semibold tabular-nums text-amber-200 backdrop-blur-sm">
              <span key={hud.crumbs} className="anim-ping-once flex h-5 w-5 items-center justify-center text-amber-300">
                {Icon.cheese}
              </span>
              {hud.crumbs}
              <span className="font-normal text-amber-100/50">/ {hud.crumbsTotal}</span>
            </div>
          )}
          {house && (
            <div className="flex flex-col items-start gap-1.5">
              <div className="flex items-center gap-1.5 rounded-full border border-amber-200/25 bg-black/55 px-2.5 py-1 text-[13px] font-semibold text-amber-100 backdrop-blur-sm">
                <span>Crowns</span>
                <span className="text-amber-300">{hud.crowns} / 6</span>
                <span className="mx-1 text-stone-500">|</span>
                <span className="text-rose-300">♥</span>
                <span className="text-rose-200">{hud.affection} / {hud.affectionGoal}</span>
              </div>
              {hud.humanAlert > 0.05 && (
                <div className="anim-alert flex items-center gap-1.5 rounded-full border border-red-400/60 bg-red-950/70 px-2.5 py-1 text-[11px] font-semibold text-red-100 backdrop-blur-sm">
                  <span>HUMAN NEARBY</span>
                  <span className="h-1.5 w-12 overflow-hidden rounded-full bg-white/15"><span className="block h-full bg-red-400" style={{ width: Math.round(hud.humanAlert * 100) + '%' }} /></span>
                </div>
              )}
              {hud.hp < hud.maxHp && (
                <div className="flex items-center gap-0.5 rounded-full border border-red-300/25 bg-black/55 px-2.5 py-1 backdrop-blur-sm">
                  {Array.from({ length: hud.maxHp }, (_, i) => (
                    <span key={i} className={`text-[13px] leading-none ${i < hud.hp ? 'text-red-400' : 'text-stone-600'}`}>♥</span>
                  ))}
                </div>
              )}
              {hud.fat > 0.35 && (
                <div className="flex items-center gap-1.5 rounded-full border border-orange-300/30 bg-black/60 px-2.5 py-1 text-[11px] text-orange-200 backdrop-blur-sm">
                  <span>Roundness</span>
                  <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-500" style={{ width: Math.round(hud.fat * 100) + '%' }} /></span>
                </div>
              )}
            </div>
          )}
          {ch3 && (
            <>
              <div className="flex items-center gap-1 rounded-full border border-red-300/25 bg-black/55 px-2.5 py-1 backdrop-blur-sm">
                {Array.from({ length: hud.maxHp }, (_, i) => (
                  <span key={i} className={`text-sm leading-none transition-transform ${i < hud.hp ? 'scale-100 text-red-400' : 'scale-90 text-stone-600'}`}>♥</span>
                ))}
              </div>
              <div className="flex items-center gap-1.5 rounded-full border border-amber-200/20 bg-black/55 py-1 pl-2.5 pr-3 text-[13px] font-semibold tabular-nums text-amber-200 backdrop-blur-sm">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-300 shadow-[0_0_8px_#fbbf24]" />
                {hud.acorns} / 3
              </div>
            </>
          )}
        </div>
        {house && (
          <button
            type="button"
            aria-label="House map"
            className="hud-btn pointer-events-auto h-11 w-11 text-xs font-bold tracking-wider"
            style={{ top: safe('top', 10), right: safe('right', 68) }}
            onPointerDown={(e) => { e.preventDefault(); game.current?.toggleMap(); }}
          >
            MAP
          </button>
        )}
        <button
          type="button"
          aria-label="Pause"
          className="hud-btn pointer-events-auto h-11 w-11"
          style={{ top: safe('top', 10), right: safe('right', 12) }}
          onPointerDown={(e) => {
            e.preventDefault();
            if (showHud) game.current?.setPaused(true);
          }}
        >
          {Icon.pause}
        </button>

        {hud.tip && (
          <div className="absolute inset-x-0 flex justify-center px-16" style={{ top: safe('top', ch3 ? (portrait ? 152 : 140) : kitchen ? 92 : 58) }}>
            <div key={hud.tip} className="anim-rise rounded-lg bg-black/55 px-3 py-1.5 text-center text-xs text-stone-100/95 backdrop-blur-sm sm:text-[13px]">
              {hud.tip}
            </div>
          </div>
        )}

        {/* desktop interaction prompt */}
        {!touch && hud.prompt && (
          <div className="absolute inset-x-0 flex justify-center px-4" style={{ bottom: '22vh' }}>
            <div className="anim-rise flex items-center gap-2 rounded-full border border-amber-200/30 bg-black/65 py-1.5 pl-2 pr-4 text-sm text-amber-50 backdrop-blur-sm">
              <kbd className="rounded-md bg-amber-300 px-2 py-0.5 text-xs font-bold text-black">E</kbd>
              {hud.prompt}
            </div>
          </div>
        )}

        {/* touch buttons: an arc under the right thumb */}
        {touch && (
          <>
            <HoldButton action="jump" game={game} label="Jump" className={kitchen ? 'h-[86px] w-[86px]' : 'h-[76px] w-[76px]'} style={{ right: safe('right', 22), bottom: safe('bottom', 26) }}>
              {Icon.jump}
            </HoldButton>
            <HoldButton
              action="sniff"
              game={game}
              label="Sniff"
              className="h-[58px] w-[58px]"
              style={{ right: safe('right', ch3 ? 46 : house ? 122 : kitchen ? 122 : 112), bottom: safe('bottom', ch3 ? 128 : house ? 108 : 18), opacity: hud.sniffCd > 0 ? 0.45 : 1 }}
            >
              {Icon.nose}
            </HoldButton>
            {house && (
              <HoldButton action="attack" game={game} label="Throw cheese" className="h-[66px] w-[66px]" style={{ right: safe('right', 122), bottom: safe('bottom', 22) }}>
                {Icon.cheeseBig}
              </HoldButton>
            )}
            {house && hud.prompt && (
              <HoldButton action="act" game={game} label={hud.prompt} className="h-[66px] w-[66px] hot anim-ping" style={{ right: safe('right', 32), bottom: safe('bottom', 118) }}>
                {Icon.paw}
              </HoldButton>
            )}
            {house && !hud.prompt && (
              <HoldButton action="act" game={game} label={hud.riding ? 'Hop off the wheel' : 'Hop on the wheel'} className="h-[60px] w-[60px] opacity-70" style={{ right: safe('right', 34), bottom: safe('bottom', 118) }}>
                {Icon.wheel}
              </HoldButton>
            )}
            {ch3 && (
              <>
                <HoldButton action="attack" game={game} label="Throw cheese" className="h-[66px] w-[66px]" style={{ right: safe('right', 122), bottom: safe('bottom', 22) }}>
                  {Icon.cheeseBig}
                </HoldButton>
                <HoldButton action="act" game={game} label={hud.riding ? 'Hop off the wheel' : 'Hop on the wheel'} className={`h-[56px] w-[56px] ${hud.prompt ? 'hot anim-ping' : 'opacity-55'}`} style={{ right: safe('right', 34), bottom: safe('bottom', 196) }}>
                  {Icon.wheel}
                </HoldButton>
              </>
            )}
            {!hud.riding && !kitchen && !ch3 && !house && (
              <HoldButton
                action="act"
                game={game}
                label={hud.prompt || 'Interact'}
                className={`h-[64px] w-[64px] ${hud.prompt ? 'hot anim-ping' : 'opacity-40'}`}
                style={{ right: safe('right', 30), bottom: safe('bottom', 116) }}
              >
                {Icon.paw}
              </HoldButton>
            )}
            {hud.prompt && (
              <div
                className="anim-rise absolute rounded-full border border-amber-200/30 bg-black/70 px-3 py-1 text-[13px] font-medium text-amber-50 backdrop-blur-sm"
                style={{ right: safe('right', 104), bottom: safe('bottom', 136) }}
              >
                {hud.prompt}
              </div>
            )}
          </>
        )}
      </div>

{hud.boss && showHud && (
        <div className="pointer-events-none absolute inset-x-0 flex flex-col items-center gap-1 px-6" style={{ top: safe('top', portrait ? 152 : 58) }}>
          <p className="font-story text-sm tracking-wide text-amber-100 drop-shadow">{hud.boss}</p>
          <div className="h-2.5 w-[min(60vw,360px)] overflow-hidden rounded-full border border-white/25 bg-black/60">
            <div className="h-full bg-gradient-to-r from-red-500 to-amber-400 transition-[width] duration-300" style={{ width: `${Math.round(hud.bossHp * 100)}%` }} />
          </div>
        </div>
      )}
      {hud.banner && (
        <div key={hud.banner} className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="font-story anim-rise text-5xl tracking-wider text-amber-200 drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] sm:text-7xl">{hud.banner}</p>
        </div>
      )}

      {/* subtitles: the mouse's thoughts (shown during cut-scenes too) */}
      {hud.subtitle && (phase === 'intro' || playing) && !hud.paused && !hud.card && (
        <div className="pointer-events-none absolute inset-x-0 flex justify-center px-5" style={{ bottom: hud.bars ? '13vh' : touch ? safe('bottom', portrait ? 176 : 18) : '9vh' }}>
          <p
            key={hud.subtitle}
            style={touch && !portrait && !hud.bars ? { maxWidth: 'calc(100vw - 390px)' } : undefined}
            className={`font-story anim-rise max-w-[min(92vw,640px)] rounded-xl bg-black/55 px-4 py-2 text-center italic leading-snug text-amber-50 shadow-lg backdrop-blur-sm ${touch ? 'text-[15px] md:text-lg' : 'text-[17px] sm:text-xl'}`}
          >
            {hud.subtitle}
          </p>
        </div>
      )}

      {phase === 'intro' && (
        <button
          type="button"
          className="absolute z-10 rounded-full border border-white/20 bg-black/50 px-4 py-2 text-xs uppercase tracking-[0.2em] text-stone-200/80 backdrop-blur-sm active:scale-95"
          style={{ right: safe('right', 16), bottom: safe('bottom', 14) }}
          onPointerDown={(e) => {
            e.preventDefault();
            game.current?.skipIntro();
          }}
        >
          Skip
        </button>
      )}

      {/* checkpoint respawn blink */}
      <div className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-200" style={{ opacity: hud.blink }} />
      {/* ending fade */}
      <div className="pointer-events-none absolute inset-0 bg-[#fff1d6] transition-opacity duration-[1500ms] ease-in" style={{ opacity: hud.fade }} />

      {/* cinematic cut to black */}
      <div className="pointer-events-none absolute inset-0 z-20 bg-black transition-opacity duration-500 ease-out" style={{ opacity: hud.veil }} />

      {/* ending cinematic caption + skip */}
      {hud.cine && !hud.card && (
        <>
          <div className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-6" style={{ bottom: hud.bars ? '15vh' : '12vh' }}>
            <p
              key={hud.cine}
              className="font-story anim-rise max-w-[min(94vw,720px)] text-balance text-center text-[19px] leading-snug text-amber-50 drop-shadow-[0_2px_14px_rgba(0,0,0,0.95)] sm:text-2xl"
            >
              {hud.cine}
            </p>
          </div>
          <button
            type="button"
            onClick={() => game.current?.skipCutscene()}
            className="absolute z-30 rounded-full border border-white/20 bg-black/45 px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-stone-200/80 backdrop-blur-sm active:scale-95"
            style={{ right: safe('right', 16), bottom: hud.bars ? '12.5vh' : safe('bottom', 16) }}
          >
            Skip scene
          </button>
        </>
      )}

      {/* chapter card */}
      <div
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black text-center transition-opacity duration-700"
        style={{ opacity: hud.card ? 1 : 0 }}
      >
        {(() => {
          const c = CHAPTERS.find((q) => q.card === hud.card) ?? CHAPTERS[1];
          const art = c.card === 'garden' ? gardenCard : c.card === 'house' ? houseCard : c.card === 'basement' ? refPhoto : kitchenPhoto;
          return (
            <>
              <img src={art} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
              <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/20 to-black/80" />
              <p className="relative text-[11px] uppercase tracking-[0.5em] text-amber-200/80">Chapter {['', 'one', 'two', 'three', 'four'][c.n]}</p>
              <h2 className="font-story relative mt-1 text-5xl text-amber-50 drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] sm:text-7xl">{c.title}</h2>
              <p className="font-story relative mt-2 max-w-md px-6 text-sm italic text-stone-200/75 sm:text-base">{c.blurb}</p>
            </>
          );
        })()}
      </div>

      {/* ---------- loading ---------- */}
      {phase === 'loading' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black">
          <img src={refPhoto} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-[6px]" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-black/90" />
          <div className="relative flex w-[min(80vw,360px)] flex-col items-center gap-5">
            <h1 className="font-story text-4xl tracking-wide text-amber-100 sm:text-5xl">Cheese Rider</h1>
            <p className="text-xs uppercase tracking-[0.35em] text-stone-300/70">Waking the mouse…</p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-amber-300 transition-[width] duration-200" style={{ width: `${Math.round(hud.progress * 100)}%` }} />
            </div>
          </div>
        </div>
      )}

      {phase === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black px-8 text-center">
          <h1 className="font-story text-3xl text-amber-100">The basement stayed dark</h1>
          <p className="max-w-md text-sm text-stone-300/80">This game needs WebGL 2. Try a recent version of Chrome, Safari, Firefox or Edge.</p>
          <p className="max-w-md break-words text-xs text-stone-500">{hud.error}</p>
        </div>
      )}

      {/* ---------- title: the 3D scene (sleeping mouse) plays behind ---------- */}
      {phase === 'title' && (
        <div className="absolute inset-0 flex flex-col items-center justify-between gap-4 overflow-y-auto bg-gradient-to-b from-black/75 via-black/10 to-black/85 text-center" style={{ paddingTop: safe('top', 24), paddingBottom: safe('bottom', 18) }}>
          <div className="anim-rise px-6">
            <h1 className="font-story text-5xl leading-none tracking-wide text-amber-50 drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] sm:text-7xl">Cheese Rider</h1>
            <p className="font-story mt-2 text-base italic text-stone-200/80 sm:text-lg">A very small adventure</p>
            {storyComplete(journey) && (
              <p className="mt-2 inline-block rounded-full bg-amber-300/20 px-3 py-1 text-[10px] uppercase tracking-[0.3em] text-amber-200">Journey complete · {totals.endings} / 5 endings</p>
            )}
          </div>
          <div className="flex w-full flex-col items-center gap-3 px-5">
            <button
              type="button"
              onClick={() => game.current?.start(resumeAt)}
              className="anim-breathe rounded-full bg-amber-300 px-9 py-3.5 text-base font-semibold uppercase tracking-[0.2em] text-stone-950 transition-transform active:scale-95 sm:text-lg"
            >
              {fresh ? (touch ? 'Tap to wake up' : 'Click to wake up') : `Continue · Chapter ${resumeAt}`}
            </button>
            {!fresh && (
              <p className="font-story max-w-md text-sm italic text-amber-100/85">
                {CHAPTERS[resumeAt - 1].title} — {CHAPTERS[resumeAt - 1].blurb}
              </p>
            )}
            <div className="grid w-full max-w-2xl grid-cols-2 gap-2 text-left sm:grid-cols-4">
              {CHAPTERS.map((c) => {
                const unlocked = open.includes(c.n);
                const isDone = done.includes(c.n);
                const crown = c.n === resumeAt && !isDone;
                return (
                  <button
                    key={c.n}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => game.current?.start(c.n)}
                    className={`rounded-xl border px-3 py-2 backdrop-blur-sm transition-colors ${
                      crown ? 'border-amber-300/70 bg-amber-300/15' : unlocked ? 'border-white/20 bg-black/50 hover:border-amber-200/60' : 'border-white/10 bg-black/30'
                    } ${unlocked ? 'active:scale-95' : 'cursor-not-allowed opacity-55'}`}
                  >
                    <img
                      src={cardArt(c.card)}
                      alt=""
                      className={`mb-1.5 h-12 w-full rounded-md object-cover ${unlocked ? 'opacity-80' : 'opacity-25 grayscale'}`}
                    />
                    <p className={`text-[10px] uppercase tracking-[0.25em] ${crown ? 'text-amber-200' : 'text-amber-200/75'}`}>
                      Chapter {c.n} · {isDone ? '✓' : unlocked ? (crown ? 'Next' : 'Ready') : 'Locked'}
                    </p>
                    <p className="font-story text-[15px] leading-tight text-amber-50">{unlocked ? c.title : '???'}</p>
                    <p className="text-[10px] leading-snug text-stone-300/70">{unlocked ? c.sub : `Finish chapter ${c.n - 1}`}</p>
                  </button>
                );
              })}
            </div>
            {!fresh && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-stone-300/80">
                <span className="rounded-full bg-white/10 px-2.5 py-1">Chapters · {totals.chapters} / 4</span>
                <span className="rounded-full bg-white/10 px-2.5 py-1">Crumbs · {totals.crumbs}</span>
                <span className="rounded-full bg-white/10 px-2.5 py-1">Endings · {totals.endings} / 5</span>
                <button type="button" onClick={() => game.current?.start(1)} className="rounded-full px-2 py-1 underline underline-offset-4 hover:text-amber-100">
                  Start from the basement
                </button>
                {devBuild && (
                  <button type="button" onClick={unlockAll} className="rounded-full px-2 py-1 text-stone-400 underline underline-offset-4 hover:text-amber-100">
                    Unlock chapters (dev)
                  </button>
                )}
              </div>
            )}
            <p className="max-w-md text-xs leading-relaxed text-stone-300/75">
              {touch
                ? 'Left thumb moves · drag the right side to look · buttons to jump, sniff and search'
                : 'WASD move · drag to look · Space jump · E interact · F throw · Q sniff · M map · Esc pause'}
            </p>
            {touch && portrait && <p className="rounded-full bg-white/10 px-3 py-1 text-[11px] text-amber-100/90">Tip: rotate your phone for a wider view</p>}
            <p className="text-[10px] text-stone-400/60">3D models &amp; textures: Poly Haven (CC0) · Photos: Pexels · Chapter art: AI-generated</p>
          </div>
        </div>
      )}

      {/* ---------- house map (GTA-style fog-of-war + fast travel) ---------- */}
      {hud.mapOpen && house && playing && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-6">
          <div className="anim-rise relative flex max-h-[94vh] w-[min(96vw,940px)] flex-col overflow-y-auto rounded-2xl border border-amber-200/25 bg-[#171310] shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/15 px-4 py-2.5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.4em] text-amber-200/70">The Whole House</p>
                <h2 className="font-story text-2xl text-amber-50">House Map</h2>
              </div>
              <div className="flex items-center gap-3 text-xs text-stone-300">
                <span>Discovered {hud.districts.length} / 6</span>
                <span className="text-amber-300">Crowns {hud.crowns} / 6</span>
                <button type="button" onClick={() => game.current?.toggleMap()} className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-amber-100 active:scale-95">Close</button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:flex-row">
              <div
                className="relative h-[min(62vh,470px)] w-full shrink-0 overflow-hidden rounded-xl border border-amber-200/20 bg-[#241c16] md:h-[min(70vh,560px)] md:w-[min(60vw,500px)]"
                style={{ backgroundImage: 'repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(255,255,255,.025) 0 1px,transparent 1px 22px)' }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  game.current?.mapClick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
                }}
              >
                {DISTRICTS.map((d) => {
                  const open = hud.districts.includes(d.id);
                  const ruler = RULERS.find((q) => q.district === d.id)!;
                  const beaten = hud.defeated.includes(ruler.id);
                  const left = ((d.x0 + 32) / 104) * 100;
                  const top = ((d.z0 + 148) / 172) * 100;
                  const width = ((d.x1 - d.x0) / 104) * 100;
                  const height = ((d.z1 - d.z0) / 172) * 100;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onPointerDown={(e) => { e.stopPropagation(); game.current?.mapClick((d.x0 + d.x1 + 64) / 208, (d.z0 + d.z1 + 296) / 344); }}
                      className="absolute flex flex-col items-center justify-center overflow-hidden rounded-md border px-0.5 text-center leading-tight transition-transform active:scale-95"
                      style={{
                        left: left + '%', top: top + '%', width: width + '%', height: height + '%',
                        borderColor: hud.selected === d.id ? '#ffd27a' : open ? 'rgba(255,230,190,.35)' : 'rgba(255,255,255,.08)',
                        background: open ? d.colour + '33' : 'rgba(0,0,0,.55)',
                        boxShadow: hud.selected === d.id ? '0 0 22px rgba(255,205,110,.5) inset' : undefined,
                        cursor: open ? 'pointer' : 'default',
                      }}
                    >
                      {open ? (
                        <>
                          <span className="font-story text-[10px] leading-tight text-amber-50 sm:text-sm">{d.name}</span>
                          <span className="mt-0.5 hidden text-[8px] text-stone-300/80 sm:block sm:text-[10px]">{ruler.name}</span>
                          <span className="text-[10px]">{beaten ? '✓' : '♛'}</span>
                        </>
                      ) : (
                        <span className="text-2xl text-stone-600">?</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex w-full flex-col gap-2 overflow-y-auto md:w-72">
                <div className="rounded-xl border border-amber-200/15 bg-black/40 p-3">
                  <p className="text-[10px] uppercase tracking-[0.25em] text-amber-200/70">Current mission</p>
                  <p className="font-story mt-1 text-base text-amber-50">{MISSIONS.find(m => !hud.journal.includes('Mission complete: ' + m.title))?.title || 'All missions complete'}</p>
                  <p className="mt-1 text-xs text-stone-300/80">{hud.objective}</p>
                </div>
                <div className="rounded-xl border border-amber-200/15 bg-black/40 p-3">
                  <p className="text-[10px] uppercase tracking-[0.25em] text-amber-200/70">Districts</p>
                  {DISTRICTS.map((d) => {
                    const open = hud.districts.includes(d.id);
                    const ruler = RULERS.find(q => q.district === d.id)!;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={!open}
                        onClick={() => {
                          if (hud.selected === d.id) game.current?.mapClick((d.x0 + d.x1 + 64) / 208, (d.z0 + d.z1 + 296) / 344);
                          else game.current?.selectDistrict(d.id);
                        }}
                        className={`mt-1.5 block w-full rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${hud.selected === d.id ? 'border-amber-300 bg-amber-300/15 text-amber-50' : open ? 'border-white/10 bg-white/5 text-stone-200 hover:border-amber-200/50' : 'border-white/5 bg-black/30 text-stone-600'}`}
                      >
                        <span className="font-semibold">{open ? d.name : '???'}</span>
                        {open && <span className="block text-[10px] text-stone-400">{d.ruler} · {d.puzzle}</span>}
                        {open && hud.selected === d.id && <span className="mt-1 block text-[10px] text-amber-300">Tap this district again to fast travel · {ruler.crown}</span>}
                      </button>
                    );
                  })}
                </div>
                <div className="rounded-xl border border-amber-200/15 bg-black/40 p-3">
                  <p className="text-[10px] uppercase tracking-[0.25em] text-amber-200/70">Journal</p>
                  <div className="mt-1 max-h-32 overflow-y-auto text-[11px] leading-relaxed text-stone-300">
                    {hud.journal.length ? hud.journal.slice(-8).map((line, i) => <p key={i} className="mb-1">• {line}</p>) : <p>Nothing written yet.</p>}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- the final choice ---------- */}
      {house && hud.choice.length > 0 && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="anim-rise w-[min(94vw,520px)] overflow-hidden rounded-2xl border border-amber-200/30 bg-[#171310]/95 shadow-[0_20px_80px_rgba(0,0,0,0.75)]">
            <div className="border-b border-amber-200/15 px-5 py-3">
              <p className="text-[10px] uppercase tracking-[0.4em] text-amber-200/70">Choose</p>
              <h2 className="font-story text-2xl text-amber-50">{hud.choiceTitle || 'What now?'}</h2>
            </div>
            <div className="flex flex-col gap-2 p-4">
              {hud.choice.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => game.current?.pickChoice(o.id)}
                  className={`group rounded-xl border px-4 py-3 text-left transition-colors active:scale-[0.99] ${
                    o.id === 'none'
                      ? 'border-white/10 bg-white/[0.03] text-stone-300'
                      : 'border-amber-200/25 bg-amber-200/[0.07] text-amber-50 hover:border-amber-200/70 hover:bg-amber-200/15'
                  }`}
                >
                  <span className="font-story block text-base">{o.label}</span>
                  {o.note && <span className="mt-0.5 block text-[11px] text-stone-400 group-hover:text-stone-300">{o.note}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- pause ---------- */}
      {hud.paused && playing && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 px-5 backdrop-blur-md">
          <div className="anim-rise flex max-h-[92vh] w-[min(92vw,380px)] flex-col gap-4 overflow-y-auto rounded-2xl border border-amber-200/15 bg-stone-950/90 p-6 shadow-2xl">
            <div className="text-center">
              <h2 className="font-story text-3xl text-amber-100">Paused</h2>
              <p className="mt-0.5 text-[11px] uppercase tracking-[0.3em] text-stone-400">{house ? 'Chapter 4 · The Whole House' : ch3 ? 'Chapter 3 · The Garden' : kitchen ? 'Chapter 2 · The Kitchen' : 'Chapter 1 · The Basement'}</p>
            </div>
            <button type="button" onClick={resume} className="rounded-xl bg-amber-300 py-3 text-sm font-semibold uppercase tracking-[0.2em] text-stone-950 active:scale-[0.98]">
              Resume
            </button>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-stone-300">Sound</span>
              <button type="button" onClick={() => { game.current?.setMuted(!hud.muted); save({ muted: !hud.muted }); }} className="min-w-[84px] rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-amber-100 active:scale-95">
                {hud.muted ? 'Off' : 'On'}
              </button>
            </div>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-stone-300">Graphics</span>
              <div className="flex overflow-hidden rounded-lg border border-white/15">
                {(['low', 'med', 'high'] as Quality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => { game.current?.setQuality(q); save({ quality: q }); }}
                    className={`px-3 py-2 capitalize ${hud.quality === q ? 'bg-amber-300 font-semibold text-stone-950' : 'bg-white/5 text-stone-200'}`}
                  >
                    {q === 'med' ? 'Medium' : q}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="shrink-0 text-stone-300">Look speed</span>
              <input
                type="range"
                className="slider w-full max-w-[190px]"
                min={0.4}
                max={2.2}
                step={0.1}
                value={sens}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSens(v);
                  game.current?.setSensitivity(v);
                  save({ sens: v });
                }}
              />
            </label>
            {house && (
              <div className="rounded-xl border border-white/15 bg-white/5 p-2.5">
                <p className="text-[10px] uppercase tracking-[0.25em] text-amber-200/70">Endings discovered · {hud.endings.length} / 5</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(['pet', 'human', 'cat', 'king', 'colony'] as const).map(k => {
                    const got = hud.endings.includes(k);
                    return (
                      <button key={k} type="button" disabled={!got} onClick={() => game.current?.chooseEnding(k)} className={`rounded-full border px-2 py-1 text-[10px] ${got ? 'border-amber-200/40 bg-black/30 text-amber-100 hover:border-amber-200/70 active:scale-95' : 'border-white/10 bg-black/20 text-stone-500'}`}>
                        {got ? '✓ ' : '· '}{got ? ENDINGS[k].title : '???'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex gap-3">
              {canFs && (
                <button type="button" onClick={toggleFs} className="flex-1 rounded-xl border border-white/15 bg-white/5 py-2.5 text-sm text-stone-200 active:scale-[0.98]">
                  Fullscreen
                </button>
              )}
              <button type="button" onClick={() => game.current?.restart()} className="flex-1 rounded-xl border border-white/15 bg-white/5 py-2.5 text-sm text-stone-200 active:scale-[0.98]">
                Restart chapter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- chapter one complete ---------- */}
      {phase === 'end' && chapter === 1 && (
        <div className="absolute inset-0 overflow-y-auto bg-[#fff1d6] text-stone-900"><div className="flex min-h-full flex-col items-center justify-center gap-3 px-6 py-5 text-center sm:gap-4">
          <p className="anim-rise text-[11px] uppercase tracking-[0.5em] text-amber-800/80">Chapter one complete</p>
          <h2 className="font-story anim-rise text-4xl sm:text-6xl">Out of the dark</h2>
          <p className="font-story anim-rise max-w-md text-lg italic text-stone-700">The tunnel climbs towards a crack of warm light…</p>
          <div className="anim-rise rounded-full bg-stone-900/10 px-5 py-2 text-sm font-medium tracking-wide text-stone-800">Escape time · {fmtTime(hud.time)}</div>
          <button
            type="button"
            onClick={() => game.current?.nextChapter()}
            className="anim-rise mt-1 rounded-full bg-stone-900 px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.2em] text-amber-100 active:scale-95"
          >
            Continue · Chapter two: The Kitchen
          </button>
          <p className="text-xs text-stone-600">Chapter 1 of 4 · {totals.crumbs} crumbs carried so far</p>
          <button type="button" onClick={() => game.current?.restart()} className="text-xs font-medium uppercase tracking-[0.2em] text-stone-600 underline-offset-4 hover:underline">
            Replay the basement
          </button>
        </div></div>
      )}
      {phase === 'end' && ch3 && (
        <div className="absolute inset-0 overflow-y-auto bg-[#eaf6ff] text-stone-900"><div className="flex min-h-full flex-col items-center justify-center gap-3 px-6 py-5 text-center sm:gap-4">
          <p className="anim-rise text-[11px] uppercase tracking-[0.5em] text-sky-800/80">Chapter three complete</p>
          <h2 className="font-story anim-rise text-4xl sm:text-6xl">Through the garden gate</h2>
          <p className="font-story anim-rise max-w-md text-base italic text-stone-700 sm:text-lg">The gate swings open onto wet grass — and the kitchen door is still unlatched. One house. Every room in it. Waiting.</p>
          <div className="anim-rise flex flex-wrap items-center justify-center gap-2 text-sm font-medium tracking-wide text-stone-800">
            <span className="rounded-full bg-stone-900/10 px-5 py-2">Time · {fmtTime(hud.time)}</span>
            <span className="rounded-full bg-amber-500/25 px-5 py-2">Crumbs · {hud.crumbs} / {hud.crumbsTotal}{hud.crumbs === hud.crumbsTotal ? ' ★' : ''}</span>
          </div>
          <button
            type="button"
            onClick={() => game.current?.nextChapter()}
            className="anim-rise mt-1 rounded-full bg-stone-900 px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.2em] text-amber-100 active:scale-95"
          >
            Continue · Chapter four: The Whole House
          </button>
          <p className="max-w-md text-xs leading-relaxed text-stone-600">Back through the kitchen door, into six rooms, six rulers and a colony that lives behind the boiler.</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={() => game.current?.restart()} className="text-xs font-medium uppercase tracking-[0.2em] text-stone-600 underline-offset-4 hover:underline">
              Play the garden again
            </button>
            <button type="button" onClick={() => game.current?.playChapter(1)} className="text-xs font-medium uppercase tracking-[0.2em] text-stone-600 underline-offset-4 hover:underline">
              The Basement
            </button>
          </div>
        </div></div>
      )}
      {phase === 'end' && house && (() => {
        const e = ENDINGS[hud.ending] || ENDINGS.pet;
        return (
        <div className="absolute inset-0 overflow-y-auto text-stone-900" style={{ background: e.colour }}><div className="flex min-h-full flex-col items-center justify-center gap-3 px-6 py-5 text-center sm:gap-4">
          <img src={ENDING_ART[e.id] || endingPet} alt="" className="anim-rise h-40 w-full max-w-md rounded-2xl object-cover shadow-xl sm:h-56" />
          <p className="anim-rise text-[11px] uppercase tracking-[0.4em] text-stone-600">{e.subtitle}</p>
          <h2 className="font-story anim-rise text-4xl sm:text-6xl">{e.title}</h2>
          <p className="font-story anim-rise max-w-xl text-base italic leading-relaxed text-stone-700 sm:text-lg">{e.text}</p>
          <div className="anim-rise flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-stone-700">
            <span className="rounded-full bg-stone-900/10 px-4 py-2">Crowns · {hud.crowns} / 6</span>
            <span className="rounded-full bg-stone-900/10 px-4 py-2">Affection · {hud.affection} / {hud.affectionGoal}</span>
            <span className="rounded-full bg-stone-900/10 px-4 py-2">Crumbs · {hud.crumbs}</span>
            <span className="rounded-full bg-stone-900/10 px-4 py-2">Endings · {hud.endings.length} / 5</span>
            <span className="rounded-full bg-stone-900/10 px-4 py-2">Time · {fmtTime(hud.time)}</span>
          </div>
          <div className="anim-rise w-full max-w-xl pt-1">
            <p className="mb-1 flex items-center justify-center gap-2 text-[10px] uppercase tracking-[0.35em] text-stone-500">
              <span>The five endings · {hud.endings.length} discovered</span>
            </p>
            <p className="mb-2 text-[10px] normal-case tracking-normal text-stone-500">Tap a discovered ending to watch its scene again.</p>
            <div className="grid grid-cols-5 gap-1.5">
              {(['pet', 'human', 'cat', 'king', 'colony'] as const).map((k) => {
                const got = hud.endings.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={!got}
                    onClick={() => game.current?.chooseEnding(k)}
                    className={`overflow-hidden rounded-lg border text-left transition-transform ${
                      k === e.id ? 'border-stone-900 shadow-lg' : got ? 'border-stone-900/25 hover:border-stone-900/60 active:scale-95' : 'border-stone-900/10'
                    }`}
                  >
                    <img src={ENDING_ART[k]} alt="" className={`h-12 w-full object-cover sm:h-16 ${got ? '' : 'opacity-30 grayscale'}`} />
                    <span className={`block px-1 pb-1 pt-0.5 text-[9px] leading-tight sm:text-[10px] ${got ? 'text-stone-800' : 'text-stone-500'}`}>
                      {k === e.id ? '▶ ' : ''}{got ? ENDINGS[k].title : '???'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button type="button" onClick={() => game.current?.restart()} className="rounded-full bg-stone-900 px-6 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-amber-100 active:scale-95">Walk the house again</button>
            <button type="button" onClick={() => game.current?.playChapter(1)} className="text-xs font-medium uppercase tracking-[0.2em] text-stone-600 underline-offset-4 hover:underline">Begin again in the basement</button>
          </div>
          <div className="anim-rise mt-1 w-full max-w-xl rounded-2xl border border-stone-900/15 bg-white/45 px-4 py-3 text-left">
            <p className="text-[10px] uppercase tracking-[0.35em] text-stone-500">
              {storyComplete(journey) ? 'The whole story' : `Your journey · ${totals.chapters} of 4 chapters`}
            </p>
            <p className="font-story mt-1 text-sm leading-relaxed text-stone-700">{FINALE.text}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-medium text-stone-700">
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">Basement {done.includes(1) ? '✓' : '·'}</span>
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">Kitchen {done.includes(2) ? '✓' : '·'}</span>
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">Garden {done.includes(3) ? '✓' : '·'}</span>
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">House {done.includes(4) ? '✓' : '·'}</span>
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">Crumbs · {totals.crumbs}</span>
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">Time · {fmtTime(totals.time)}</span>
              <span className="rounded-full bg-stone-900/10 px-2.5 py-1">Endings · {totals.endings} / 5</span>
            </div>
            <p className="mt-2 text-[10px] italic text-stone-500">{FINALE.coda}</p>
          </div>
        </div></div>); })()}
      {phase === 'end' && kitchen && (
        <div className="absolute inset-0 overflow-y-auto bg-[#fff1d6] text-stone-900"><div className="flex min-h-full flex-col items-center justify-center gap-3 px-6 py-5 text-center sm:gap-4">
          <p className="anim-rise text-[11px] uppercase tracking-[0.5em] text-amber-800/80">Chapter two complete</p>
          <h2 className="font-story anim-rise text-4xl sm:text-6xl">Into the garden</h2>
          <p className="font-story anim-rise max-w-md text-base italic text-stone-700 sm:text-lg">Grass, sky, and somewhere behind him… the soft thump of four paws landing on the windowsill.</p>
          <div className="anim-rise flex flex-wrap items-center justify-center gap-2 text-sm font-medium tracking-wide text-stone-800">
            <span className="rounded-full bg-stone-900/10 px-5 py-2">Climb time · {fmtTime(hud.time)}</span>
            <span className="rounded-full bg-amber-500/25 px-5 py-2">
              Crumbs · {hud.crumbs} / {hud.crumbsTotal}
              {hud.crumbs === hud.crumbsTotal ? ' ★' : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => game.current?.nextChapter()}
            className="anim-rise mt-1 rounded-full bg-stone-900 px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.2em] text-amber-100 active:scale-95"
          >
            Continue · Chapter three: The Garden
          </button>
          <p className="text-xs text-stone-600">Chapter 2 of 4 · {totals.crumbs} crumbs carried so far</p>
          <div className="flex gap-4">
            <button type="button" onClick={() => game.current?.restart()} className="text-xs font-medium uppercase tracking-[0.2em] text-stone-600 underline-offset-4 hover:underline">
              Climb again
            </button>
            <button type="button" onClick={() => game.current?.playChapter(1)} className="text-xs font-medium uppercase tracking-[0.2em] text-stone-600 underline-offset-4 hover:underline">
              The Basement
            </button>
          </div>
          <p className="text-xs text-stone-600">To be continued…</p>
        </div></div>
      )}
    </div>
  );
}
