import { type CameraMode } from "@/game/engine";
import { DEFAULT_SETTINGS, type GameSettings } from "@/game/storage";

const CAMERA_MODES: Array<{ id: CameraMode; label: string; hint: string }> = [
  { id: "first_person", label: "1P", hint: "First Person" },
  { id: "third_person_back", label: "3B", hint: "3P Back" },
  { id: "third_person_shoulder", label: "3S", hint: "Shoulder" },
  { id: "third_person_front", label: "3F", hint: "Front" },
];

export function PauseScreen({
  settings,
  cameraMode = "first_person",
  cinematicMode = false,
  onUpdateSettings,
  onSetCameraMode,
  onToggleCinematic,
  onResume,
  onSaveAndQuit,
}: {
  settings: GameSettings;
  cameraMode?: CameraMode;
  cinematicMode?: boolean;
  onUpdateSettings: (settings: Partial<GameSettings>) => void;
  onSetCameraMode?: (mode: CameraMode) => void;
  onToggleCinematic?: () => void;
  onResume: () => void;
  onSaveAndQuit: () => void;
}) {
  return (
    <div className="wc-modal-backdrop fixed inset-0 z-40 flex items-center justify-center p-4 font-pixel text-white anim-fade">
      <div className="anim-pop scroll-thin max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-sm border-2 border-white/15 bg-zinc-950/92 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-[0.14em] text-white">PAUSED</h2>
            <p className="mt-0.5 text-[8px] text-white/50">Camera, controls &amp; video settings</p>
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings(DEFAULT_SETTINGS)}
            className="rounded-xs border border-white/15 bg-white/5 px-2 py-1 text-[8px] text-white/65 hover:border-amber-400/60 hover:text-amber-200 transition-colors"
            title="Reset all camera & video settings to default"
          >
            RESET
          </button>
        </div>

        {/* Camera & Controls Section */}
        <div className="mb-3 space-y-2.5 rounded-xs border border-emerald-500/20 bg-black/45 p-3 text-left text-[9px]">
          <div className="text-[8px] font-bold tracking-[0.14em] text-emerald-300">CAMERA &amp; FEEL</div>

          {/* Camera Perspective Selector */}
          {onSetCameraMode && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/75">PERSPECTIVE (F5):</span>
              <div className="flex gap-1">
                {CAMERA_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSetCameraMode(m.id)}
                    title={m.hint}
                    className={`rounded-xs border px-2 py-0.5 text-[8px] transition-colors ${
                      cameraMode === m.id
                        ? "border-sky-400 bg-sky-600/80 text-white"
                        : "border-white/10 bg-black/60 text-white/55 hover:text-white"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Field of View */}
          <label className="block space-y-1">
            <div className="flex justify-between text-white/75">
              <span>FOV</span>
              <span className="text-emerald-300">{settings.fov}°</span>
            </div>
            <input
              type="range"
              min={60}
              max={110}
              step={1}
              value={settings.fov}
              onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
              className="wc-slider w-full"
            />
          </label>

          {/* Mouse Sensitivity */}
          <label className="block space-y-1">
            <div className="flex justify-between text-white/75">
              <span>SENSITIVITY</span>
              <span className="text-emerald-300">{settings.mouseSensitivity.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.5}
              step={0.1}
              value={settings.mouseSensitivity}
              onChange={(e) => onUpdateSettings({ mouseSensitivity: Number(e.target.value) })}
              className="wc-slider w-full"
            />
          </label>

          {/* Third-Person Distance */}
          <label className="block space-y-1">
            <div className="flex justify-between text-white/75">
              <span>3P DISTANCE ([ / ])</span>
              <span className="text-emerald-300">{settings.thirdPersonDistance.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={2.0}
              max={6.5}
              step={0.2}
              value={settings.thirdPersonDistance}
              onChange={(e) => onUpdateSettings({ thirdPersonDistance: Number(e.target.value) })}
              className="wc-slider w-full"
            />
          </label>

          {/* Toggles Grid */}
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[8px]">
            <button
              type="button"
              onClick={() => onUpdateSettings({ dynamicFov: !settings.dynamicFov })}
              className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                settings.dynamicFov ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200" : "border-white/10 bg-black/50 text-white/50"
              }`}
            >
              <span>DYN FOV</span>
              <span>{settings.dynamicFov ? "ON" : "OFF"}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ viewBobbing: !settings.viewBobbing })}
              className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                settings.viewBobbing ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200" : "border-white/10 bg-black/50 text-white/50"
              }`}
            >
              <span>BOBBING</span>
              <span>{settings.viewBobbing ? "ON" : "OFF"}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ invertY: !settings.invertY })}
              className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                settings.invertY ? "border-amber-500/70 bg-amber-950/60 text-amber-200" : "border-white/10 bg-black/50 text-white/50"
              }`}
            >
              <span>INVERT Y</span>
              <span>{settings.invertY ? "ON" : "OFF"}</span>
            </button>
            {onToggleCinematic && (
              <button
                type="button"
                onClick={onToggleCinematic}
                className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                  cinematicMode ? "border-amber-500/70 bg-amber-950/60 text-amber-200" : "border-white/10 bg-black/50 text-white/50"
                }`}
              >
                <span>SMOOTH (F6)</span>
                <span>{cinematicMode ? "ON" : "OFF"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Video & Audio Section */}
        <div className="mb-3 space-y-2.5 rounded-xs border border-white/10 bg-black/45 p-3 text-left text-[9px]">
          <div className="text-[8px] font-bold tracking-[0.14em] text-sky-300">VIDEO &amp; AUDIO</div>
          <div className="flex items-center justify-between">
            <span className="text-white/75">RENDER CHUNKS:</span>
            <div className="flex gap-1">
              {[2, 3, 4, 5].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onUpdateSettings({ renderDistance: d })}
                  className={`rounded-xs border px-2 py-0.5 ${
                    settings.renderDistance === d
                      ? "border-emerald-400 bg-emerald-600 text-white"
                      : "border-white/10 bg-black/60 text-white/55 hover:text-white"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[8px]">
            <button
              type="button"
              onClick={() => onUpdateSettings({ shadows: !settings.shadows })}
              className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                settings.shadows ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200" : "border-red-500/40 bg-red-950/40 text-red-200"
              }`}
            >
              <span>SHADOWS</span>
              <span>{settings.shadows ? "ON" : "OFF"}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ muted: !settings.muted })}
              className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                !settings.muted ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200" : "border-red-500/40 bg-red-950/40 text-red-200"
              }`}
            >
              <span>AUDIO</span>
              <span>{!settings.muted ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>

        {/* Compact Keybind Cheat Sheet */}
        <div className="mb-4 rounded-xs border border-white/10 bg-black/35 px-2.5 py-2 text-[7.5px] leading-relaxed text-white/60">
          <span className="text-amber-300">KEYS:</span> Z/C Zoom · F5 Camera · F6 Smooth · F1 Hide HUD · F3 Debug · [ / ] 3P Dist · Shift Sneak · E Bag · T Chat
        </div>

        {/* Primary Actions */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full rounded-xs border-2 border-emerald-400 bg-emerald-600 py-2.5 text-[11px] font-bold tracking-wider text-white shadow-[0_3px_0_#14532d] hover:bg-emerald-500 active:translate-y-0.5 transition-all"
          >
            BACK TO GAME
          </button>
          <button
            type="button"
            onClick={onSaveAndQuit}
            className="w-full rounded-xs border border-white/20 bg-black/55 py-2 text-[10px] tracking-wider text-white/80 hover:border-white/40 hover:bg-black/80 hover:text-white transition-colors"
          >
            SAVE &amp; QUIT TO TITLE
          </button>
        </div>
      </div>
    </div>
  );
}

export function DeathScreen({
  level = 0,
  biome = "Overworld",
  coords,
  onRespawn,
  onTitle,
}: {
  level?: number;
  biome?: string;
  coords?: [number, number, number];
  onRespawn: () => void;
  onTitle: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 font-pixel text-white backdrop-blur-xs anim-fade"
      style={{
        background: "radial-gradient(circle at center, rgba(127, 29, 29, 0.72), rgba(15, 5, 5, 0.92))",
      }}
    >
      <div className="anim-pop w-full max-w-sm rounded-sm border-2 border-red-800/80 bg-zinc-950/90 p-6 text-center shadow-[0_24px_64px_rgba(127,29,29,0.55)]">
        <h2 className="mb-2 text-3xl font-bold tracking-[0.2em] text-red-400 drop-shadow-[0_3px_0_#450a0a]">
          YOU DIED!
        </h2>
        <p className="mb-4 text-[10px] text-white/65">The wilds claimed another explorer.</p>

        <div className="mb-5 flex flex-wrap items-center justify-center gap-2 text-[8px] text-white/75">
          <span className="rounded-xs border border-white/15 bg-black/50 px-2 py-1">LVL {level}</span>
          <span className="rounded-xs border border-white/15 bg-black/50 px-2 py-1">{biome}</span>
          {coords && (
            <span className="rounded-xs border border-white/15 bg-black/50 px-2 py-1">
              {Math.floor(coords[0])} / {Math.floor(coords[1])} / {Math.floor(coords[2])}
            </span>
          )}
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onRespawn}
            className="w-full rounded-xs border-2 border-emerald-400 bg-emerald-600 py-2.5 text-[11px] font-bold tracking-wider text-white shadow-[0_3px_0_#14532d] hover:bg-emerald-500 active:translate-y-0.5 transition-all"
          >
            RESPAWN
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full rounded-xs border border-white/20 bg-black/55 py-2 text-[10px] tracking-wider text-white/80 hover:bg-black/80 hover:text-white transition-colors"
          >
            TITLE SCREEN
          </button>
        </div>
      </div>
    </div>
  );
}

export function VictoryScreen({
  onContinue,
  onTitle,
}: {
  onContinue: () => void;
  onTitle: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 font-pixel text-white backdrop-blur-md anim-fade">
      <div className="anim-pop w-full max-w-md rounded-sm border-2 border-purple-500/80 bg-gradient-to-b from-[#18092b] to-[#0c0517] p-6 text-center shadow-[0_0_50px_rgba(168,85,247,0.4)]">
        <div className="mb-2 text-3xl anim-float">🏆</div>
        <h2 className="mb-1 text-2xl sm:text-3xl font-extrabold tracking-[0.16em] text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-300 to-purple-300 drop-shadow-[0_2px_8px_rgba(0,0,0,1)]">
          VICTORY ACHIEVED!
        </h2>
        <p className="mb-4 text-xs font-semibold text-fuchsia-200/90 tracking-wide">
          You have conquered The End and slain the Ender Dragon!
        </p>

        <div className="mb-5 rounded border border-purple-500/30 bg-black/60 p-3 text-left text-[9px] leading-relaxed text-purple-200/80 space-y-2">
          <p className="italic">
            &ldquo;And the universe said I love you because you are love. And the game was over and the player woke up from the dream. And the player began a new dream. And the player was you.&rdquo;
          </p>
          <div className="border-t border-purple-500/20 pt-2 flex flex-wrap gap-2 justify-center">
            <span className="rounded bg-purple-900/60 px-2 py-0.5 text-[8px] text-fuchsia-300 border border-purple-400/40">
              🐉 Free the End
            </span>
            <span className="rounded bg-purple-900/60 px-2 py-0.5 text-[8px] text-amber-300 border border-amber-400/40">
              🥚 The Dragon Egg
            </span>
            <span className="rounded bg-purple-900/60 px-2 py-0.5 text-[8px] text-emerald-300 border border-emerald-400/40">
              🌌 End Portal Master
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onContinue}
            className="w-full rounded-xs border-2 border-fuchsia-400 bg-gradient-to-r from-purple-600 to-fuchsia-600 py-3 text-[11px] font-bold tracking-wider text-white shadow-[0_4px_16px_rgba(192,132,252,0.5)] hover:from-purple-500 hover:to-fuchsia-500 transition-all"
          >
            RETURN TO OVERWORLD &amp; CONTINUE
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full rounded-xs border border-white/20 bg-black/60 py-2.5 text-[10px] tracking-wider text-white/80 hover:bg-black/80 hover:text-white transition-colors"
          >
            SAVE &amp; TITLE SCREEN
          </button>
        </div>
      </div>
    </div>
  );
}
