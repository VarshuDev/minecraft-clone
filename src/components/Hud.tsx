import { useState, useEffect } from "react";
import { ITEMS } from "@/game/blocks";
import type { CameraMode, MinecraftHudState } from "@/game/engine";
import { Icon } from "./Icons";
import { ItemIcon } from "./ItemIcon";

interface HudProps {
  hud: MinecraftHudState;
  muted: boolean;
  isTouch?: boolean;
  isModalOpen?: boolean;
  onPause: () => void;
  onToggleMute: () => void;
  onSelectSlot: (slotIndex: number) => void;
  onOpenCrafting: () => void;
  onToggleF3: () => void;
  onToggleHud?: () => void;
  onToggleCamera?: () => void;
  onToggleCinematic?: () => void;
  onOpenChat?: () => void;
  onRequestLock?: () => void;
}

const CAMERA_LABELS: Record<CameraMode, { short: string; full: string }> = {
  first_person: { short: "1P", full: "First Person" },
  third_person_back: { short: "3B", full: "Third Person (Back)" },
  third_person_shoulder: { short: "3S", full: "Over-the-Shoulder" },
  third_person_front: { short: "3F", full: "Third Person (Front)" },
};

function formatDayClock(ticks: number): string {
  // 0 = 06:00 sunrise, 6000 = 12:00 noon, 12000 = 18:00 sunset, 18000 = 00:00 midnight
  const totalMinutes = Math.floor((((ticks + 6000) % 24000) / 24000) * 1440);
  const hh = Math.floor(totalMinutes / 60);
  const mm = Math.floor(totalMinutes % 60);
  return `${hh < 10 ? "0" : ""}${hh}:${mm < 10 ? "0" : ""}${mm}`;
}

function compassShort(deg: number): string {
  const dirs = ["S", "SW", "W", "NW", "N", "NE", "E", "SE"];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function Hud({
  hud,
  muted,
  isTouch = false,
  isModalOpen = false,
  onPause,
  onToggleMute,
  onSelectSlot,
  onOpenCrafting,
  onToggleF3,
  onToggleHud,
  onToggleCamera,
  onToggleCinematic,
  onOpenChat,
  onRequestLock,
}: HudProps) {
  const [tooltipName, setTooltipName] = useState<string>("");
  const [tooltipKey, setTooltipKey] = useState<number>(0);
  const [tooltipVisible, setTooltipVisible] = useState(false);

  // Show held item tooltip smoothly on slot change (auto-fades without jarring bounce)
  useEffect(() => {
    const held = hud.hotbar[hud.selectedSlot];
    if (hud.heldName) {
      let title = hud.heldName;
      if (held?.enchantments && Object.keys(held.enchantments).length > 0) {
        const lore = Object.entries(held.enchantments)
          .map(
            ([id, lvl]) =>
              `${id.charAt(0).toUpperCase() + id.slice(1).replace("_", " ")} ${["I", "II", "III", "IV", "V"][Number(lvl) - 1] || lvl}`,
          )
          .join(", ");
        title += ` · ${lore}`;
      }
      setTooltipName(title);
      setTooltipKey((k) => k + 1);
      setTooltipVisible(true);
      const timer = setTimeout(() => setTooltipVisible(false), 2100);
      return () => clearTimeout(timer);
    } else {
      setTooltipVisible(false);
    }
  }, [hud.selectedSlot, hud.heldName, hud.hotbar]);

  // F1 Clean Screenshot / Immersion Mode
  if (hud.hudHidden) {
    return null;
  }

  const hearts = Array.from({ length: 10 }, (_, i) => {
    const val = hud.health - i * 2;
    if (val >= 2) return "full";
    if (val === 1) return "half";
    return "empty";
  });

  const drumsticks = Array.from({ length: 10 }, (_, i) => {
    const val = hud.hunger - i * 2;
    if (val >= 2) return "full";
    if (val === 1) return "half";
    return "empty";
  });

  const showOxygen = hud.inWater || hud.oxygen < hud.maxOxygen;
  const bubbles = Array.from({ length: 10 }, (_, i) => {
    const val = hud.oxygen - i * 2;
    if (val >= 2) return "full";
    if (val === 1) return "half";
    return "empty";
  });

  const armorShields = Array.from({ length: 10 }, (_, i) => {
    const val = hud.armorPoints - i * 2;
    if (val >= 2) return "full";
    if (val === 1) return "half";
    return "empty";
  });

  const camMeta = CAMERA_LABELS[hud.cameraMode] ?? CAMERA_LABELS.first_person;
  const isDay = hud.debug.dayTimeTicks < 12000 || hud.debug.dayTimeTicks > 23000;
  const clockStr = formatDayClock(hud.debug.dayTimeTicks);
  const lowHp = hud.gameMode === "survival" && hud.health > 0 && hud.health <= 6;
  const crosshairTint = hud.targetMob
    ? hud.targetMob.isHostile
      ? "bg-rose-400"
      : "bg-emerald-300"
    : "bg-white/95";

  const zoomMultiplier = hud.isZooming ? (75 / Math.max(10, hud.zoomFov)).toFixed(1) : null;

  return (
    <div className="no-select pointer-events-none absolute inset-0 z-10 font-pixel">
      {/* Underwater Ocean Tint & Vignette */}
      {hud.underwater && (
        <div className="pointer-events-none absolute inset-0 bg-[#00487c]/32 backdrop-blur-[0.6px] transition-opacity duration-300">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(4,20,52,0.62)_100%)]" />
        </div>
      )}

      {/* Low Health Pulse Vignette */}
      {lowHp && !hud.hurtFlash && (
        <div
          className="anim-low-hp pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(circle at center, transparent 52%, rgba(185, 28, 28, 0.55) 100%)",
          }}
        />
      )}

      {/* Hurt Vignette Flash */}
      {hud.hurtFlash && (
        <div
          className="anim-flash pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(circle at center, rgba(220, 38, 38, 0.14) 30%, rgba(220, 38, 38, 0.62) 100%)",
          }}
        />
      )}

      {/* Spyglass Zoom Lens Vignette */}
      {hud.isZooming && (
        <div className="anim-spyglass pointer-events-none absolute inset-0">
          <div
            className="absolute inset-0"
            style={{
              background: "radial-gradient(circle at center, transparent 36%, rgba(0, 0, 0, 0.82) 78%)",
            }}
          />
          <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 shadow-[0_0_24px_rgba(0,0,0,0.6)_inset]" />
          <div className="wc-hud-pill absolute bottom-28 left-1/2 -translate-x-1/2 rounded-full px-3 py-0.5 text-[9px] tracking-widest text-amber-200">
            ZOOM {zoomMultiplier}× · SCROLL
          </div>
        </div>
      )}

      {/* Dynamic Crosshair + Mining & Bow Charge Bars */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
        <div
          className={`relative h-4 w-4 transition-transform duration-100 ${
            hud.targetMob ? "scale-125" : hud.crosshairActive ? "scale-110" : "scale-100 opacity-90"
          } ${!hud.targetMob ? "mix-blend-difference" : ""}`}
        >
          <div className={`absolute left-[7px] top-0 h-4 w-[2px] ${crosshairTint} shadow-[0_0_2px_rgba(0,0,0,0.9)]`} />
          <div className={`absolute left-0 top-[7px] h-[2px] w-4 ${crosshairTint} shadow-[0_0_2px_rgba(0,0,0,0.9)]`} />
        </div>

        {/* Mining progress bar directly beneath crosshair */}
        {hud.mineProgress > 0.02 && (
          <div className="mt-2 h-1 w-10 overflow-hidden rounded-full border border-black/80 bg-black/70">
            <div
              className="h-full bg-emerald-400 transition-all duration-75"
              style={{ width: `${Math.min(100, Math.round(hud.mineProgress * 100))}%` }}
            />
          </div>
        )}

        {/* Bow charge progress bar directly beneath crosshair */}
        {(hud.bowCharge ?? 0) > 0 && (
          <div className="mt-2 h-1.5 w-10 overflow-hidden rounded-full border border-black/80 bg-black/75">
            <div
              className={`h-full transition-all duration-75 ${
                (hud.bowCharge ?? 0) >= 0.9 ? "bg-emerald-400" : "bg-amber-400"
              }`}
              style={{ width: `${Math.min(100, Math.round((hud.bowCharge ?? 0) * 100))}%` }}
            />
          </div>
        )}
      </div>

      {/* Desktop Pointer-Unlock Hint Pill */}
      {!hud.pointerLocked && !isTouch && !isModalOpen && (
        <div className="pointer-events-auto absolute left-1/2 top-[60%] -translate-x-1/2">
          <button
            type="button"
            onClick={onRequestLock}
            className="wc-hud-pill anim-fade flex items-center gap-2 rounded-full border-emerald-400/40 px-4 py-1.5 text-[9px] tracking-wider text-emerald-100 hover:border-emerald-300 hover:bg-emerald-950/70 transition-colors"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>CLICK TO LOOK AROUND</span>
            <span className="wc-keycap rounded px-1.5 py-0.5 text-[7px] text-white/75">ESC PAUSE</span>
          </button>
        </div>
      )}

      {/* Top Header Controls */}
      <header className="pointer-events-auto absolute inset-x-0 top-0 flex items-start justify-between p-2.5 sm:p-3.5">
        {/* Top-Left Status Cluster */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="wc-hud-pill rounded-sm px-2 py-1 text-[9px] tracking-wider text-white">
              {hud.gameMode.toUpperCase()}
            </span>
            {hud.dimension === "the_end" ? (
              <span className="rounded-sm border border-purple-400/70 bg-purple-950/80 px-2 py-1 text-[9px] font-bold text-purple-200 backdrop-blur-xs">
                🌌 END
              </span>
            ) : hud.dimension === "nether" ? (
              <span className="rounded-sm border border-red-400/70 bg-red-950/80 px-2 py-1 text-[9px] font-bold text-red-200 backdrop-blur-xs">
                🔥 NETHER
              </span>
            ) : (
              <span className="hidden rounded-sm border border-emerald-400/35 bg-emerald-950/65 px-2 py-1 text-[9px] text-emerald-200 backdrop-blur-xs sm:inline">
                {hud.debug.biome || "Overworld"}
              </span>
            )}
            {hud.dimension === "overworld" && (
              <span
                className={`hidden rounded-sm border px-2 py-1 text-[9px] backdrop-blur-xs sm:inline-flex items-center gap-1 ${
                  isDay
                    ? "border-amber-400/40 bg-amber-950/55 text-amber-200"
                    : "border-indigo-400/40 bg-indigo-950/65 text-indigo-200"
                }`}
              >
                <span>{isDay ? "☀" : "☾"}</span>
                <span>{clockStr}</span>
              </span>
            )}
            {hud.weather === "rain" && (
              <span className="rounded-sm border border-sky-400/70 bg-sky-950/70 px-2 py-1 text-[9px] text-sky-200 backdrop-blur-xs">
                🌧 RAIN
              </span>
            )}
            {hud.weather === "thunder" && (
              <span className="rounded-sm border border-amber-400/80 bg-amber-950/80 px-2 py-1 text-[9px] text-amber-200 animate-pulse backdrop-blur-xs">
                ⚡ STORM
              </span>
            )}
          </div>

          {/* Compact Telemetry Row */}
          {!hud.isF3Open && (
            <div className="hidden sm:flex items-center gap-1.5">
              <span className="wc-hud-pill inline-flex items-center gap-2 rounded-sm px-2 py-0.5 text-[8.5px] text-white/80">
                <span>
                  {Math.floor(hud.debug.x)} / {Math.floor(hud.debug.y)} / {Math.floor(hud.debug.z)}
                </span>
                <span className="text-emerald-300/90">
                  {compassShort(hud.yawDeg)} {hud.yawDeg}°
                </span>
              </span>
              {hud.flying && (
                <span className="rounded-sm border border-cyan-400/60 bg-cyan-950/75 px-1.5 py-0.5 text-[8px] text-cyan-200">
                  FLY
                </span>
              )}
              {hud.sneaking && (
                <span className="rounded-sm border border-white/30 bg-zinc-900/75 px-1.5 py-0.5 text-[8px] text-zinc-200">
                  SNEAK
                </span>
              )}
              {hud.sprinting && !hud.sneaking && (
                <span className="rounded-sm border border-amber-400/50 bg-amber-950/70 px-1.5 py-0.5 text-[8px] text-amber-200">
                  SPRINT
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Toolbar */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          {!isTouch && (
            <>
              <button
                type="button"
                onClick={onToggleHud}
                className="btn-icon !h-8 !w-8 text-[9px] text-white/75"
                title="Hide HUD / Screenshot Mode (F1)"
              >
                F1
              </button>
              <button
                type="button"
                onClick={onToggleF3}
                className={`btn-icon !h-8 !w-8 text-[9px] ${
                  hud.isF3Open ? "!border-emerald-400 !text-emerald-300" : "text-white/75"
                }`}
                title="Debug Telemetry (F3)"
              >
                F3
              </button>
              <button
                type="button"
                onClick={onToggleCamera}
                className={`btn-icon !h-8 min-w-[34px] !w-auto px-1.5 text-[9px] ${
                  hud.cameraMode !== "first_person" ? "!border-sky-400/80 !text-sky-200" : "text-white/80"
                }`}
                title={`Camera: ${camMeta.full} (F5 to cycle)`}
              >
                {camMeta.short}
              </button>
              <button
                type="button"
                onClick={onToggleCinematic}
                className={`btn-icon !h-8 !w-8 text-[9px] ${
                  hud.cinematicMode ? "!border-amber-400 !text-amber-300" : "text-white/70"
                }`}
                title="Smooth Cinematic Camera (F6)"
              >
                F6
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onOpenChat}
            className="btn-icon !h-8 !w-8 text-[11px] text-white/85"
            title="Chat & Commands (T or /)"
          >
            💬
          </button>
          <button
            type="button"
            onClick={onOpenCrafting}
            className="btn-icon !h-8 !w-8 text-[10px] text-white/85"
            title="Inventory & Crafting (E)"
          >
            E
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="btn-icon !h-8 !w-8 text-[14px] text-white/85"
            title={muted ? "Unmute Audio" : "Mute Audio"}
          >
            <Icon name={muted ? "mute" : "sound"} />
          </button>
          <button
            type="button"
            onClick={onPause}
            className="btn-icon !h-8 !w-8 text-[14px] text-white/85"
            title="Pause & Settings (Esc)"
          >
            <Icon name="pause" />
          </button>
        </div>
      </header>

      {/* Top-Center WAILA Target Mob / Block Pill */}
      {!hud.boss && !hud.isF3Open && hud.targetMob ? (
        <div className="wc-hud-pill pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 hidden sm:flex items-center gap-2 rounded-full px-3 py-1 text-[9px] text-white">
          <span
            className={`h-2 w-2 rounded-full ${hud.targetMob.isHostile ? "bg-rose-400" : "bg-emerald-400"}`}
          />
          <span className={`font-bold tracking-wide ${hud.targetMob.isHostile ? "text-rose-200" : "text-amber-100"}`}>
            {hud.targetMob.name}
          </span>
          <div className="h-2 w-16 overflow-hidden rounded-full border border-black/80 bg-zinc-800">
            <div
              className={`h-full transition-all duration-150 ${hud.targetMob.isHostile ? "bg-rose-500" : "bg-emerald-500"}`}
              style={{
                width: `${Math.max(0, Math.min(100, (hud.targetMob.health / hud.targetMob.maxHealth) * 100))}%`,
              }}
            />
          </div>
          <span className="text-[8px] text-zinc-300">
            {Math.ceil(hud.targetMob.health)}/{hud.targetMob.maxHealth}
          </span>
        </div>
      ) : (
        hud.targetBlock &&
        !hud.boss &&
        !hud.isF3Open && (
          <div className="wc-hud-pill pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 hidden sm:flex items-center gap-2 rounded-full px-3 py-1 text-[9px] text-white">
            <span className="font-bold tracking-wide text-emerald-200">{hud.targetBlock.name}</span>
            {hud.mineProgress > 0.02 ? (
              <span className="text-[8px] text-amber-300">{Math.round(hud.mineProgress * 100)}%</span>
            ) : (
              hud.targetBlockTool && (
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[7px] uppercase text-white/65">
                  {hud.targetBlockTool}
                </span>
              )
            )}
          </div>
        )
      )}

      {/* Ender Dragon Boss Health Bar */}
      {hud.boss && (
        <div className="pointer-events-none absolute left-1/2 top-12 -translate-x-1/2 flex flex-col items-center gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider text-fuchsia-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              🐉 {hud.boss.name.toUpperCase()}
            </span>
            <span className="text-[9px] text-fuchsia-200/85">
              {hud.boss.health} / {hud.boss.maxHealth}
            </span>
          </div>
          <div className="relative h-3.5 w-72 sm:w-96 overflow-hidden rounded-full border-2 border-black/80 bg-black/75 shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
            <div
              className="h-full bg-gradient-to-r from-purple-600 via-fuchsia-500 to-pink-500 transition-all duration-200"
              style={{ width: `${Math.max(0, Math.min(100, (hud.boss.health / hud.boss.maxHealth) * 100))}%` }}
            />
            <div className="absolute inset-0 flex justify-between px-2 pointer-events-none opacity-40">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="h-full w-[1px] bg-black" />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Active Potion Status Effects */}
      {hud.statusEffects && hud.statusEffects.length > 0 && (
        <div className="pointer-events-none absolute top-14 right-3 flex flex-col items-end gap-1.5 z-20">
          {hud.statusEffects.map((eff) => {
            const mins = Math.floor(eff.duration / 60);
            const secs = eff.duration % 60;
            const timeStr = `${mins}:${secs < 10 ? "0" : ""}${secs}`;
            return (
              <div
                key={eff.id}
                className="wc-hud-pill flex items-center gap-1.5 rounded-sm px-2.5 py-1 transition-all"
                style={{ borderColor: `${eff.color}99` }}
              >
                <span className="text-xs">{eff.icon}</span>
                <span className="text-[9px] font-bold tracking-wide" style={{ color: eff.color }}>
                  {eff.name}
                </span>
                <span className="text-[8px] text-zinc-300 font-mono">{timeStr}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Upgraded F3 Debug Overlay */}
      {hud.isF3Open && (
        <div className="absolute inset-x-3 top-14 flex justify-between gap-2 text-[9px] leading-relaxed tracking-wide text-white drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
          <div className="wc-hud-pill space-y-0.5 rounded-sm p-2.5">
            <div className="text-emerald-300 font-bold">WolfCraft 3D · Voxel Engine</div>
            <div>FPS: {hud.debug.fps} · Entities: {hud.entityCount}</div>
            <div>
              XYZ: {hud.debug.x.toFixed(1)} / {hud.debug.y.toFixed(1)} / {hud.debug.z.toFixed(1)}
            </div>
            <div>
              Chunk: {hud.debug.chunkX} / {hud.debug.chunkZ} ({hud.debug.loadedChunks} loaded)
            </div>
            <div>
              Facing: {hud.debug.facing} ({hud.yawDeg}°)
            </div>
            <div>
              Dimension: {hud.dimension === "the_end" ? "The End" : hud.dimension === "nether" ? "The Nether" : "Overworld"} · {hud.debug.biome}
            </div>
            <div>
              Camera: {camMeta.full}
              {hud.cinematicMode ? " · Cinematic" : ""}
              {hud.isZooming ? ` · Zoom ${zoomMultiplier}×` : ""}
            </div>
            <div>
              Day Time: {clockStr} ({hud.debug.dayTimeTicks} / 24000) · Seed: {hud.debug.seed}
            </div>
          </div>

          {hud.targetBlock && (
            <div className="wc-hud-pill space-y-0.5 self-start rounded-sm p-2.5 text-right">
              <div className="text-amber-300 font-bold">Target Block</div>
              <div>{hud.targetBlock.name}</div>
              <div>
                {hud.targetBlock.x}, {hud.targetBlock.y}, {hud.targetBlock.z}
              </div>
              {hud.targetBlockTool && <div className="text-zinc-300">Tool: {hud.targetBlockTool}</div>}
            </div>
          )}
        </div>
      )}

      {/* Unified Bottom Centered HUD Stack (never overlaps on any viewport size!) */}
      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {/* Contextual State Pills */}
        {(hud.isBlocking || hud.isGliding || hud.cinematicMode) && (
          <div className="flex items-center gap-1.5">
            {hud.isBlocking && (
              <div className="wc-hud-pill flex items-center gap-1.5 rounded-full border-zinc-400/70 px-3 py-0.5 text-[9px] text-zinc-100">
                <span>🛡️</span>
                <span>BLOCKING</span>
              </div>
            )}
            {hud.isGliding && (
              <div className="wc-hud-pill flex items-center gap-1.5 rounded-full border-cyan-400/80 px-3 py-0.5 text-[9px] text-cyan-200 animate-pulse">
                <span>🪶</span>
                <span>GLIDING</span>
              </div>
            )}
            {hud.cinematicMode && (
              <div className="wc-hud-pill flex items-center gap-1.5 rounded-full border-amber-400/60 px-2.5 py-0.5 text-[8px] text-amber-200">
                <span>🎥</span>
                <span>CINEMATIC (F6)</span>
              </div>
            )}
          </div>
        )}

        {/* Smoothly Fading Held Item Tooltip */}
        {tooltipVisible && tooltipName && (
          <div key={tooltipKey} className="anim-tooltip wc-hud-pill rounded-sm px-3 py-0.5 text-center text-[10px] tracking-wider text-white">
            {tooltipName}
          </div>
        )}

        {/* Survival Status Bars (Armor + Hearts / Oxygen + Hunger) */}
        {hud.gameMode === "survival" && (
          <div className="flex w-[372px] max-w-[94vw] items-end justify-between px-0.5">
            {/* Left Column: Armor + Health Hearts */}
            <div className="flex flex-col items-start gap-1">
              {hud.armorPoints > 0 && (
                <div className="flex gap-1">
                  {armorShields.map((s, i) => (
                    <span key={`armor-${i}`} className="relative inline-block h-3.5 w-3.5" title={`Armor: ${hud.armorPoints}/20`}>
                      <svg viewBox="0 0 16 16" className="h-full w-full drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
                        <path
                          d="M8 1 L14 3 L13 10 C12 13 8 15 8 15 C8 15 4 13 3 10 L2 3 Z"
                          fill="#2a2a2a"
                          stroke="#111111"
                          strokeWidth="1.2"
                        />
                        {s === "full" && (
                          <path
                            d="M8 2 L13 3.8 L12.2 9.5 C11.3 12 8 13.8 8 13.8 C8 13.8 4.7 12 3.8 9.5 L3 3.8 Z"
                            fill="#d4d4d8"
                            stroke="#ffffff"
                            strokeWidth="0.6"
                          />
                        )}
                        {s === "half" && (
                          <path
                            d="M8 2 L8 13.8 C8 13.8 4.7 12 3.8 9.5 L3 3.8 L8 2 Z"
                            fill="#d4d4d8"
                            stroke="#ffffff"
                            strokeWidth="0.6"
                          />
                        )}
                      </svg>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex gap-1">
                {hearts.map((h, i) => (
                  <span
                    key={i}
                    className={`relative inline-block h-4 w-4 ${hud.health <= 4 ? "animate-pulse" : ""}`}
                    title={`Health: ${hud.health}/${hud.maxHealth}`}
                  >
                    <svg viewBox="0 0 16 16" className="h-full w-full drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]">
                      <path
                        d="M 8,14 L 2,8 C 0,6 0,2 4,1 C 6,1 7,3 8,4 C 9,3 10,1 12,1 C 16,2 16,6 14,8 Z"
                        fill="#2a0d0d"
                        stroke="#110505"
                        strokeWidth="1.2"
                      />
                      {h === "full" && (
                        <>
                          <path
                            d="M 8,13 L 3,8 C 1.2,6.2 1.2,2.8 4,2 C 5.6,2 6.6,3.4 8,4.5 C 9.4,3.4 10.4,2 12,2 C 14.8,2.8 14.8,6.2 13,8 Z"
                            fill="#e02525"
                          />
                          <circle cx="4.5" cy="4.2" r="1" fill="#ff8a8a" />
                        </>
                      )}
                      {h === "half" && (
                        <path
                          d="M 8,13 L 3,8 C 1.2,6.2 1.2,2.8 4,2 C 5.6,2 6.6,3.4 8,4.5 L 8,13 Z"
                          fill="#e02525"
                        />
                      )}
                    </svg>
                  </span>
                ))}
              </div>
            </div>

            {/* Right Column: Oxygen Bubbles + Hunger Drumsticks */}
            <div className="flex flex-col items-end gap-1">
              {showOxygen && (
                <div className="flex gap-1">
                  {bubbles.map((b, i) => (
                    <span key={i} className="relative inline-block h-3.5 w-3.5" title={`Oxygen: ${hud.oxygen}/${hud.maxOxygen}`}>
                      {b === "full" ? (
                        <svg viewBox="0 0 16 16" className="h-full w-full drop-shadow">
                          <circle cx="8" cy="8" r="7" fill="#1b85db" stroke="#00356b" strokeWidth="1.5" />
                          <circle cx="6" cy="5" r="2" fill="#75d6ff" />
                        </svg>
                      ) : b === "half" ? (
                        <svg viewBox="0 0 16 16" className="h-full w-full drop-shadow">
                          <circle cx="8" cy="8" r="4.5" fill="#1b85db" stroke="#00356b" strokeWidth="1.5" />
                          <circle cx="7" cy="6" r="1.5" fill="#75d6ff" />
                        </svg>
                      ) : (
                        <span className="block h-3.5 w-3.5" />
                      )}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-row-reverse gap-1">
                {drumsticks.map((d, i) => (
                  <span
                    key={i}
                    className={`relative inline-block h-4 w-4 ${hud.hunger <= 4 ? "animate-pulse" : ""}`}
                    title={`Hunger: ${hud.hunger}/${hud.maxHunger}`}
                  >
                    <svg viewBox="0 0 16 16" className="h-full w-full drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]">
                      <path
                        d="M12 2 C14 2 15 4 14 6 C13 7.5 11 9 9 10 L7 12 L5 11 L8 8 C9 6 10 3 12 2 Z"
                        fill="#241b12"
                        stroke="#120d08"
                        strokeWidth="1.2"
                      />
                      {d === "full" && (
                        <>
                          <path
                            d="M12 3 C13.5 3 14 4.5 13.5 5.5 C12.5 7 10.5 8.5 8.5 9.5 L7.5 8.5 C8.5 6.5 10 3.5 12 3 Z"
                            fill="#bd6e28"
                            stroke="#753d10"
                            strokeWidth="0.8"
                          />
                          <circle cx="11.5" cy="4.5" r="1.2" fill="#e89d46" />
                          <line x1="7" y1="10" x2="4" y2="13" stroke="#f0efe8" strokeWidth="2" strokeLinecap="round" />
                        </>
                      )}
                      {d === "half" && (
                        <>
                          <path
                            d="M12 3 C13.5 3 14 4.5 13.5 5.5 C12.5 7 10.5 8.5 9.5 9 C9.5 7.5 10.5 4.5 12 3 Z"
                            fill="#bd6e28"
                            stroke="#753d10"
                            strokeWidth="0.8"
                          />
                          <line x1="7" y1="10" x2="4" y2="13" stroke="#f0efe8" strokeWidth="2" strokeLinecap="round" />
                        </>
                      )}
                    </svg>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Experience (XP) Level Bar */}
        {hud.gameMode === "survival" && (
          <div className="relative flex w-[368px] max-w-[92vw] flex-col items-center">
            {hud.level > 0 && (
              <span
                className="text-[11px] font-bold text-[#80ff20] -mb-1 z-10"
                style={{
                  textShadow: "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 4px #40aa00",
                }}
              >
                {hud.level}
              </span>
            )}
            <div className="relative h-1.5 w-full overflow-hidden rounded-full border border-black/80 bg-black/70">
              <div
                className="h-full bg-gradient-to-r from-[#4ade80] via-[#80ff20] to-[#bef264] transition-all duration-150"
                style={{ width: `${Math.min(100, Math.max(0, hud.xp))}%` }}
              />
            </div>
          </div>
        )}

        {/* 9-Slot Glass-Bevel Hotbar */}
        <footer className="pointer-events-auto">
          <div className="flex items-center gap-0.5 rounded-sm border-2 border-black/80 bg-zinc-900/75 p-1 backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)]">
            {hud.hotbar.map((slot, index) => {
              const isSelected = index === hud.selectedSlot;
              const def = slot ? ITEMS[slot.item] : null;
              const isEnchanted = !!(slot?.enchantments && Object.keys(slot.enchantments).length > 0);

              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => onSelectSlot(index)}
                  className={`relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-2xs border-2 transition-all duration-100 ${
                    isSelected
                      ? "z-10 -translate-y-0.5 border-white bg-zinc-700/90 shadow-[0_0_12px_rgba(255,255,255,0.45),inset_0_1px_0_rgba(255,255,255,0.35)]"
                      : "border-zinc-700/80 bg-zinc-800/70 hover:border-zinc-500 hover:bg-zinc-700/75"
                  }`}
                  title={def ? `${def.name} (${index + 1})` : `Slot ${index + 1}`}
                >
                  <span className="absolute left-0.5 top-0 text-[7px] text-white/35">{index + 1}</span>
                  {isEnchanted && (
                    <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_4px_#e879f9]" />
                  )}

                  {slot && def ? (
                    <div className="relative flex items-center justify-center">
                      <ItemIcon item={slot.item} size={27} enchanted={isEnchanted} />
                      {slot.count > 1 && (
                        <span className="absolute -bottom-1.5 -right-1.5 text-[8.5px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                          {slot.count}
                        </span>
                      )}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </footer>
      </div>
    </div>
  );
}
