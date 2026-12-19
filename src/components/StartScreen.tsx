import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { type GameModeId } from "@/game/blocks";
import {
  DEFAULT_SETTINGS,
  deleteWorldSave,
  listWorldSaves,
  type GameSettings,
  type WorldSummary,
} from "@/game/storage";

interface StartScreenProps {
  onPlay: (options: { name: string; mode: GameModeId; seed: number; loadSaveId?: string }) => void;
  settings: GameSettings;
  onUpdateSettings: (settings: Partial<GameSettings>) => void;
}

const SPLASH_TEXTS = [
  "Now with Over-the-Shoulder Camera!",
  "Tame Wolves with Bones!",
  "Spyglass Zoom with Z!",
  "100% WebGL & WebAudio!",
  "Also try The Nether!",
  "Now with The Ender Dragon!",
  "Zero external assets!",
  "Press F6 for Cinematic Mode!",
];

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function StartScreen({ onPlay, settings, onUpdateSettings }: StartScreenProps) {
  const [mode, setMode] = useState<GameModeId>("survival");
  const [worldName, setWorldName] = useState("New World");
  const [seedInput, setSeedInput] = useState<string>(() => String(Math.floor(Math.random() * 900000) + 100000));
  const [savedWorlds, setSavedWorlds] = useState<WorldSummary[]>(() => listWorldSaves());
  const [activeTab, setActiveTab] = useState<"new" | "load" | "settings">("new");
  const [splash] = useState<string>(
    () => SPLASH_TEXTS[Math.floor(Math.random() * SPLASH_TEXTS.length)],
  );
  const panoramaRef = useRef<HTMLDivElement>(null);

  // Live 3D Voxel Panorama Diorama behind Title Screen
  useEffect(() => {
    const host = panoramaRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x4679d6);
    scene.fog = new THREE.FogExp2(0x5c90eb, 0.028);

    const camera = new THREE.PerspectiveCamera(
      52,
      host.clientWidth / Math.max(1, host.clientHeight),
      0.1,
      120,
    );
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    host.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0xddeeff, 0.68);
    scene.add(amb);
    const sun = new THREE.DirectionalLight(0xfff4db, 1.3);
    sun.position.set(18, 28, 12);
    scene.add(sun);

    const diorama = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    const matGrass = new THREE.MeshLambertMaterial({ color: 0x6bbd45 });
    const matDirt = new THREE.MeshLambertMaterial({ color: 0x8a5a3a });
    const matStone = new THREE.MeshLambertMaterial({ color: 0x868c96 });
    const matDiamond = new THREE.MeshLambertMaterial({ color: 0x3bc9db, emissive: 0x0b7285 });
    const matLog = new THREE.MeshLambertMaterial({ color: 0x704721 });
    const matLeaf = new THREE.MeshLambertMaterial({ color: 0x3b8c32 });
    const matWater = new THREE.MeshLambertMaterial({ color: 0x228be6, transparent: true, opacity: 0.78 });
    const matTorch = new THREE.MeshBasicMaterial({ color: 0xffc83b });
    const matPoppy = new THREE.MeshLambertMaterial({ color: 0xe03131 });
    const matCloud = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      emissive: 0x445566,
      fog: false,
    });

    const addVoxel = (x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(boxGeo, mat);
      m.position.set(x, y, z);
      diorama.add(m);
      return m;
    };

    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const dist = Math.hypot(x, z);
        if (dist > 5.4) continue;
        const hill = Math.round(Math.sin(x * 0.45) * Math.cos(z * 0.45) * 1.6);
        const isPond = x >= 1 && x <= 3 && z >= 1 && z <= 3;

        addVoxel(x, -2, z, Math.abs(x + z) % 7 === 0 ? matDiamond : matStone);
        addVoxel(x, -1, z, matDirt);
        if (isPond) {
          addVoxel(x, 0, z, matWater);
        } else {
          for (let h = 0; h <= Math.max(0, hill); h++) {
            addVoxel(x, h, z, h === Math.max(0, hill) ? matGrass : matDirt);
          }
          if ((x === -1 && z === 2) || (x === 2 && z === -3)) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.45, 0.28), matPoppy);
            p.position.set(x, Math.max(0, hill) + 0.7, z);
            diorama.add(p);
          }
        }
      }
    }

    // Oak Tree
    for (let y = 1; y <= 4; y++) addVoxel(-2, y, -2, matLog);
    for (let lx = -4; lx <= 0; lx++) {
      for (let lz = -4; lz <= 0; lz++) {
        for (let ly = 4; ly <= 5; ly++) {
          if (Math.abs(lx + 2) + Math.abs(lz + 2) <= 3) {
            addVoxel(lx, ly, lz, matLeaf);
          }
        }
      }
    }
    addVoxel(-2, 6, -2, matLeaf);

    // Torch glow atop stone pedestal
    addVoxel(3, 1, -2, matStone);
    const torchTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), matTorch);
    torchTop.position.set(3, 1.85, -2);
    diorama.add(torchTop);
    const pointLight = new THREE.PointLight(0xffb84d, 2.4, 11);
    pointLight.position.set(3, 2.4, -2);
    diorama.add(pointLight);

    // Fluffy clouds overhead
    const clouds = new THREE.Group();
    const cloudConfigs = [
      [-8, 9, -6, 4.5, 0.9, 2.5],
      [7, 10, 4, 5.2, 0.9, 3.0],
      [-2, 11, 8, 3.8, 0.8, 2.2],
      [9, 9.5, -7, 4.0, 0.8, 2.4],
    ];
    cloudConfigs.forEach(([cx, cy, cz, w, h, d]) => {
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matCloud);
      cMesh.position.set(cx, cy, cz);
      clouds.add(cMesh);
    });
    scene.add(clouds);
    scene.add(diorama);

    let rafId = 0;
    let angle = 0.4;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      angle += 0.0028;
      diorama.position.y = Math.sin(angle * 2.2) * 0.16;
      camera.position.set(Math.cos(angle) * 14.5, 6.0 + Math.sin(angle * 0.7) * 0.55, Math.sin(angle) * 14.5);
      camera.lookAt(0, 1.1, 0);
      clouds.rotation.y -= 0.0008;
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!host) return;
      camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      boxGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleRandomSeed = () => {
    setSeedInput(String(Math.floor(Math.random() * 900000) + 100000));
  };

  const handleStartNewWorld = () => {
    const parsedSeed = parseInt(seedInput, 10);
    const finalSeed = Number.isFinite(parsedSeed) ? parsedSeed : 1337;
    onPlay({
      name: worldName.trim() || "New World",
      mode,
      seed: finalSeed,
    });
  };

  const handleResumeWorld = (summary: WorldSummary) => {
    onPlay({
      name: summary.name,
      mode: summary.gameMode,
      seed: summary.seed,
      loadSaveId: summary.id,
    });
  };

  const handleDeleteWorld = (id: string) => {
    deleteWorldSave(id);
    const updated = listWorldSaves();
    setSavedWorlds(updated);
    if (updated.length === 0) setActiveTab("new");
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-[#0b1526] p-3 font-pixel text-white">
      {/* Live Rotating 3D Voxel Panorama Canvas */}
      <div ref={panoramaRef} className="pointer-events-none absolute inset-0 opacity-90" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.12)_0%,rgba(4,10,20,0.78)_100%)]" />

      <div className="relative mx-auto flex w-full max-w-lg flex-col items-center text-center anim-pop">
        {/* WolfCraft Title Logo & Splash */}
        <div className="relative mb-3 select-none">
          <div className="text-[34px] sm:text-[48px] font-bold leading-none tracking-[0.14em] text-[#f8fafc] drop-shadow-[0_5px_0_#1e293b]">
            WOLFCRAFT
          </div>
          <div className="mt-1.5 inline-block rounded-xs border border-amber-900 bg-[#b87624] px-3 py-0.5 text-[9px] sm:text-[10px] font-bold tracking-[0.22em] text-amber-100 shadow-[0_3px_0_#4a2c0a]">
            BROWSER 3D EDITION
          </div>
          <div className="pointer-events-none absolute -right-4 sm:-right-10 bottom-0 rotate-[-11deg] text-[9px] sm:text-[10px] font-bold text-[#fef08a] drop-shadow-[0_2px_0_#3f3000]">
            {splash}
          </div>
        </div>

        {/* Clean 3-Tab Navigation */}
        <div className="mb-0 flex w-full max-w-md overflow-hidden rounded-t-sm border-2 border-b-0 border-white/15 bg-black/55 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setActiveTab("new")}
            className={`flex-1 py-2 text-[10px] font-bold tracking-wider transition-colors ${
              activeTab === "new"
                ? "border-b-2 border-emerald-400 bg-zinc-950/75 text-emerald-300"
                : "text-white/55 hover:text-white"
            }`}
          >
            NEW WORLD
          </button>
          {savedWorlds.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("load")}
              className={`flex-1 py-2 text-[10px] font-bold tracking-wider transition-colors ${
                activeTab === "load"
                  ? "border-b-2 border-emerald-400 bg-zinc-950/75 text-emerald-300"
                  : "text-white/55 hover:text-white"
              }`}
            >
              SAVED ({savedWorlds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`flex-1 py-2 text-[10px] font-bold tracking-wider transition-colors ${
              activeTab === "settings"
                ? "border-b-2 border-sky-400 bg-zinc-950/75 text-sky-300"
                : "text-white/55 hover:text-white"
            }`}
          >
            SETTINGS
          </button>
        </div>

        {/* Tab Card Body */}
        <div className="w-full max-w-md rounded-b-sm border-2 border-white/15 bg-zinc-950/88 p-4 text-left shadow-[0_20px_54px_rgba(0,0,0,0.85)] backdrop-blur-md">
          {activeTab === "new" && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                handleStartNewWorld();
              }}
            >
              {/* World Name */}
              <div>
                <label htmlFor="wc-world-name" className="mb-1 block text-[8.5px] tracking-wider text-white/65">
                  WORLD NAME
                </label>
                <input
                  id="wc-world-name"
                  type="text"
                  value={worldName}
                  maxLength={24}
                  onChange={(e) => setWorldName(e.target.value)}
                  className="w-full rounded-xs border border-white/20 bg-black/65 px-3 py-1.5 text-[11px] text-white focus:border-emerald-400 focus:outline-none transition-colors"
                />
              </div>

              {/* Game Mode */}
              <div>
                <div className="mb-1 text-[8.5px] tracking-wider text-white/65">GAME MODE</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("survival")}
                    className={`flex flex-col items-start rounded-xs border p-2 text-left transition-all ${
                      mode === "survival"
                        ? "border-emerald-400 bg-emerald-950/60 text-emerald-200 shadow-sm"
                        : "border-white/10 bg-black/45 text-white/55 hover:border-white/25 hover:bg-black/65"
                    }`}
                  >
                    <span className="text-[10px] font-bold">⚔️ SURVIVAL</span>
                    <span className="mt-0.5 text-[7.5px] leading-snug text-white/60">
                      Craft, tame wolves, Nether &amp; Dragon
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode("creative")}
                    className={`flex flex-col items-start rounded-xs border p-2 text-left transition-all ${
                      mode === "creative"
                        ? "border-amber-400 bg-amber-950/60 text-amber-200 shadow-sm"
                        : "border-white/10 bg-black/45 text-white/55 hover:border-white/25 hover:bg-black/65"
                    }`}
                  >
                    <span className="text-[10px] font-bold">🪶 CREATIVE</span>
                    <span className="mt-0.5 text-[7.5px] leading-snug text-white/60">
                      Flight, instant break &amp; all items
                    </span>
                  </button>
                </div>
              </div>

              {/* World Seed */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="wc-world-seed" className="text-[8.5px] tracking-wider text-white/65">
                    WORLD SEED
                  </label>
                  <button
                    type="button"
                    onClick={handleRandomSeed}
                    className="text-[8px] text-emerald-400 hover:underline"
                  >
                    Randomize
                  </button>
                </div>
                <input
                  id="wc-world-seed"
                  type="text"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="Leave blank for random"
                  className="w-full rounded-xs border border-white/20 bg-black/65 px-3 py-1.5 text-[11px] text-white focus:border-emerald-400 focus:outline-none transition-colors"
                />
              </div>

              {/* Launch Button */}
              <button
                type="submit"
                className="w-full rounded-xs border-2 border-emerald-400 bg-emerald-600 py-2.5 text-[12px] font-bold tracking-[0.16em] text-white shadow-[0_4px_0_#14532d] hover:bg-emerald-500 active:translate-y-0.5 active:shadow-[0_2px_0_#14532d] transition-all"
              >
                PLAY NEW WORLD
              </button>
            </form>
          )}

          {activeTab === "load" && (
            <div className="scroll-thin max-h-56 space-y-2 overflow-y-auto pr-1">
              {savedWorlds.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-xs border border-white/12 bg-black/50 p-2.5 hover:border-emerald-400/55 transition-colors"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-[10.5px] font-bold text-white">{w.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[7.5px] text-white/55">
                      <span
                        className={`rounded-2xs px-1 py-0.25 ${
                          w.gameMode === "creative" ? "bg-amber-900/60 text-amber-200" : "bg-emerald-900/60 text-emerald-200"
                        }`}
                      >
                        {w.gameMode.toUpperCase()}
                      </span>
                      <span>#{w.seed}</span>
                      <span>· {formatRelativeTime(w.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleResumeWorld(w)}
                      className="rounded-xs border border-emerald-400 bg-emerald-600 px-3 py-1 text-[9px] font-bold text-white hover:bg-emerald-500 transition-colors"
                    >
                      PLAY
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteWorld(w.id)}
                      className="rounded-xs border border-red-700/70 bg-red-950/70 px-2 py-1 text-[9px] text-red-300 hover:bg-red-800 hover:text-white transition-colors"
                      title="Delete Saved World"
                      aria-label={`Delete ${w.name}`}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "settings" && (
            <div className="space-y-3 text-[9px]">
              <label className="block space-y-1">
                <div className="flex justify-between text-white/75">
                  <span>FIELD OF VIEW</span>
                  <span className="text-sky-300">{settings.fov}°</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={110}
                  value={settings.fov}
                  onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                  className="wc-slider w-full"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-white/75">
                  <span>MOUSE SENSITIVITY</span>
                  <span className="text-sky-300">{settings.mouseSensitivity.toFixed(1)}×</span>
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

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-white/75">RENDER CHUNKS</span>
                <div className="flex gap-1">
                  {[2, 3, 4, 5].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onUpdateSettings({ renderDistance: d })}
                      className={`rounded-xs border px-2 py-0.5 ${
                        settings.renderDistance === d
                          ? "border-emerald-400 bg-emerald-600 text-white"
                          : "border-white/10 bg-black/50 text-white/55 hover:text-white"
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
                    settings.shadows ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200" : "border-white/10 bg-black/50 text-white/50"
                  }`}
                >
                  <span>SHADOWS</span>
                  <span>{settings.shadows ? "ON" : "OFF"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ muted: !settings.muted })}
                  className={`flex items-center justify-between rounded-xs border px-2 py-1.5 ${
                    !settings.muted ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200" : "border-white/10 bg-black/50 text-white/50"
                  }`}
                >
                  <span>AUDIO</span>
                  <span>{!settings.muted ? "ON" : "OFF"}</span>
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
              </div>

              <button
                type="button"
                onClick={() => onUpdateSettings(DEFAULT_SETTINGS)}
                className="w-full rounded-xs border border-white/15 bg-black/45 py-1.5 text-[8px] text-white/60 hover:text-white transition-colors"
              >
                RESET TO DEFAULTS
              </button>
            </div>
          )}
        </div>

        {/* Compact Keybind Bar */}
        <div className="wc-hud-pill mt-2.5 max-w-lg rounded-sm px-3 py-1 text-center text-[7.5px] leading-relaxed text-white/70">
          <span className="font-bold text-amber-300">KEYS:</span> WASD Move · Shift Sneak · Z/C Zoom · F5 Camera · F6 Smooth · F1 HUD · E Craft · T Chat
        </div>

        {/* Domain Attribution */}
        <div className="mt-2 flex items-center justify-center">
          <a
            href="https://wolfcraft.devs.li"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center overflow-hidden rounded-xs border border-white/15 text-[8px] font-bold tracking-wider shadow transition-transform hover:scale-105"
            title="wolfcraft.devs.li — Domain by devs.li"
          >
            <span className="bg-zinc-900/90 px-2 py-0.5 text-zinc-300">DOMAIN BY</span>
            <span className="bg-emerald-600/95 px-2 py-0.5 text-white">devs.li</span>
          </a>
        </div>
      </div>
    </div>
  );
}
