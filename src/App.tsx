import { useCallback, useEffect, useRef, useState } from "react";
import {
  GameEngine,
  type MinecraftHudState,
} from "@/game/engine";
import {
  createDefaultWorldSave,
  loadSettings,
  loadWorldSave,
  saveSettings,
  saveWorldSave,
  type GameSettings,
  type WorldSave,
} from "@/game/storage";
import { type GameModeId, type ItemId, type EnchantmentId } from "@/game/blocks";
import { StartScreen } from "@/components/StartScreen";
import { Hud } from "@/components/Hud";
import { CraftingModal } from "@/components/CraftingModal";
import { ChestModal } from "@/components/ChestModal";
import { FurnaceModal } from "@/components/FurnaceModal";
import { EnchantingModal } from "@/components/EnchantingModal";
import { BrewingModal } from "@/components/BrewingModal";
import { TradingModal } from "@/components/TradingModal";
import { type MobEntity } from "@/game/mobs";
import { DeathScreen, PauseScreen, VictoryScreen } from "@/components/Overlays";
import { TouchControls } from "@/components/TouchControls";
import { ChatOverlay, type ChatMessage } from "@/components/ChatOverlay";

type Screen = "menu" | "playing" | "paused" | "dead" | "victory";

const INITIAL_HUD: MinecraftHudState = {
  health: 20,
  maxHealth: 20,
  hunger: 20,
  maxHunger: 20,
  oxygen: 20,
  maxOxygen: 20,
  inWater: false,
  gameMode: "survival",
  hotbar: Array(9).fill(null),
  selectedSlot: 0,
  heldItem: null,
  heldDef: null,
  heldName: "",
  inventory: {},
  armorPoints: 0,
  armor: { head: null, chest: null, legs: null, feet: null },
  xp: 0,
  level: 0,
  weather: "clear",
  underwater: false,
  debug: {
    fps: 60,
    x: 0,
    y: 34,
    z: 0,
    chunkX: 0,
    chunkZ: 0,
    biome: "Plains",
    facing: "South (+Z)",
    loadedChunks: 0,
    dayTimeTicks: 6000,
    lightLevel: 15,
    seed: 1337,
  },
  isF3Open: false,
  targetBlock: null,
  targetMob: null,
  crosshairActive: false,
  hurtFlash: false,
  dimension: "overworld",
  cameraMode: "first_person",
  cinematicMode: false,
  hudHidden: false,
  pointerLocked: false,
  isZooming: false,
  zoomFov: 22,
  mineProgress: 0,
  targetBlockTool: null,
  sprinting: false,
  sneaking: false,
  flying: false,
  yawDeg: 0,
  entityCount: 0,
};

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<GameEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [screen, setScreen] = useState<Screen>("menu");
  const [hud, setHud] = useState<MinecraftHudState>(INITIAL_HUD);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  // Crafting, Chest, Furnace, Enchanting Modal states
  const [isCraftingOpen, setIsCraftingOpen] = useState(false);
  const [isWorkstation, setIsWorkstation] = useState(false);
  const [chestPosKey, setChestPosKey] = useState<string | null>(null);
  const [furnacePosKey, setFurnacePosKey] = useState<string | null>(null);
  const [isEnchantingOpen, setIsEnchantingOpen] = useState(false);
  const [enchantingBookshelfCount, setEnchantingBookshelfCount] = useState(0);
  const [brewingPosKey, setBrewingPosKey] = useState<string | null>(null);
  const [tradingVillager, setTradingVillager] = useState<MobEntity | null>(null);

  // Chat & Command Console state
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInitialText, setChatInitialText] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const [isTouch] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches,
  );

  const updateSettings = useCallback((partial: Partial<GameSettings>) => {
    const next = saveSettings(partial);
    setSettings(next);

    if (gameRef.current) {
      if (typeof partial.muted === "boolean") gameRef.current.setMuted(partial.muted);
      if (typeof partial.shadows === "boolean") gameRef.current.setShadows(partial.shadows);
      if (typeof partial.renderDistance === "number") gameRef.current.setRenderDistance(partial.renderDistance);
      if (typeof partial.fov === "number") gameRef.current.setFov(partial.fov);
      if (typeof partial.mouseSensitivity === "number") gameRef.current.setMouseSensitivity(partial.mouseSensitivity);
      if (typeof partial.invertY === "boolean") gameRef.current.setInvertY(partial.invertY);
      if (typeof partial.viewBobbing === "boolean") gameRef.current.setViewBobbing(partial.viewBobbing);
      if (typeof partial.dynamicFov === "boolean") gameRef.current.setDynamicFov(partial.dynamicFov);
      if (typeof partial.thirdPersonDistance === "number")
        gameRef.current.setThirdPersonDistance(partial.thirdPersonDistance);
    }
  }, []);

  // Launch or resume world
  const startGame = useCallback(
    (options: { name: string; mode: GameModeId; seed: number; loadSaveId?: string }) => {
      let save: WorldSave;
      if (options.loadSaveId) {
        save = loadWorldSave(options.loadSaveId) || createDefaultWorldSave(options.name, options.mode, options.seed);
      } else {
        save = createDefaultWorldSave(options.name, options.mode, options.seed);
        saveWorldSave(save);
      }

      setScreen("playing");
      setIsCraftingOpen(false);
      setChestPosKey(null);
      setFurnacePosKey(null);
      setIsEnchantingOpen(false);
      setBrewingPosKey(null);
      setTradingVillager(null);

      // Clean up previous engine
      if (gameRef.current) {
        gameRef.current.dispose();
        gameRef.current = null;
      }

      // Initialize GameEngine in DOM container
      setTimeout(() => {
        if (!hostRef.current) return;
        const engine = new GameEngine(hostRef.current, save, {
          onHud: (nextHud) => setHud(nextHud),
          onOpenCrafting: (workstation) => {
            setIsWorkstation(workstation);
            setIsCraftingOpen(true);
          },
          onOpenChest: (posKey) => {
            setChestPosKey(posKey);
          },
          onOpenFurnace: (posKey) => {
            setFurnacePosKey(posKey);
          },
          onOpenEnchanting: (bookshelfCount) => {
            setEnchantingBookshelfCount(bookshelfCount);
            setIsEnchantingOpen(true);
          },
          onOpenBrewing: (posKey) => {
            setBrewingPosKey(posKey);
          },
          onOpenTrading: (villager) => {
            setTradingVillager(villager);
          },
          onOpenChat: (initialText) => {
            setIsChatOpen(true);
            setChatInitialText(initialText ?? "");
          },
          onChatMessage: (msg) => {
            setChatMessages((prev) => [...prev.slice(-60), { ...msg, timestamp: Date.now() }]);
          },
          onNotification: (msg) => {
            if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
            setToast({ id: Date.now() + Math.random(), text: msg });
            toastTimerRef.current = window.setTimeout(() => {
              setToast(null);
              toastTimerRef.current = null;
            }, 2600);
          },
          onDeath: () => {
            setScreen("dead");
          },
          onVictory: () => {
            setScreen("victory");
          },
          onPauseRequest: () => {
            setScreen((prev) => (prev === "playing" ? "paused" : prev));
          },
        });
        gameRef.current = engine;
        (window as any).__game = engine;
      }, 50);
    },
    [],
  );

  // Handle Pause
  const handlePause = useCallback(() => {
    if (screen === "playing") {
      gameRef.current?.setPaused(true);
      setScreen("paused");
    }
  }, [screen]);

  // Handle Resume
  const handleResume = useCallback(() => {
    if (screen === "paused") {
      gameRef.current?.setPaused(false);
      setScreen("playing");
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  // Save and Quit to Title
  const handleSaveAndQuit = useCallback(() => {
    if (gameRef.current) {
      gameRef.current.saveCurrentWorld();
      gameRef.current.dispose();
      gameRef.current = null;
    }
    setIsCraftingOpen(false);
    setScreen("menu");
  }, []);

  // Respawn after death
  const handleRespawn = useCallback(() => {
    if (gameRef.current) {
      gameRef.current.respawn();
      setScreen("playing");
    }
  }, []);

  // Crafting handlers
  const handleCraft = useCallback((recipeId: string) => {
    gameRef.current?.craftRecipe(recipeId);
  }, []);

  const handleAddCreativeItem = useCallback((itemId: ItemId) => {
    gameRef.current?.addItem(itemId, 64);
  }, []);

  const handleCloseCrafting = useCallback(() => {
    setIsCraftingOpen(false);
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const handleCloseChest = useCallback(() => {
    setChestPosKey(null);
    if (gameRef.current) {
      gameRef.current.audio.chestToggle(false);
    }
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const handleCloseFurnace = useCallback(() => {
    setFurnacePosKey(null);
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const handleCloseEnchanting = useCallback(() => {
    setIsEnchantingOpen(false);
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const handleEnchant = useCallback(
    (
      slotIndex: number,
      enchantmentId: EnchantmentId,
      level: number,
      xpLevelCost: number,
      lapisCost: number,
    ) => {
      if (!gameRef.current) return false;
      return gameRef.current.enchantItem(
        slotIndex,
        enchantmentId,
        level,
        xpLevelCost,
        lapisCost,
      );
    },
    [],
  );

  const handleCloseTrading = useCallback(() => {
    setTradingVillager(null);
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const handleTrade = useCallback((villagerId: string, tradeIndex: number) => {
    if (!gameRef.current) return false;
    return gameRef.current.executeTrade(villagerId, tradeIndex);
  }, []);

  const handleSaveChest = useCallback((posKey: string, slots: any) => {
    gameRef.current?.setChestSlots(posKey, slots);
  }, []);

  const handleUpdateFurnace = useCallback((posKey: string, data: any) => {
    gameRef.current?.setFurnaceData(posKey, data);
  }, []);

  const handleCloseBrewing = useCallback(() => {
    setBrewingPosKey(null);
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const handleUpdateBrewing = useCallback((posKey: string, data: any) => {
    gameRef.current?.setBrewingData(posKey, data);
  }, []);

  const handleUpdatePlayerInventory = useCallback(
    (newInv: Record<string, number>, newHb: Array<{ item: ItemId; count: number } | null>) => {
      if (gameRef.current) {
        gameRef.current.player.inventory = newInv;
        gameRef.current.player.hotbar = newHb;
        gameRef.current.rebuildViewmodel();
      }
    },
    [],
  );

  const handleSendMessage = useCallback((text: string) => {
    gameRef.current?.executeCommand(text);
  }, []);

  const handleCloseChat = useCallback(() => {
    setIsChatOpen(false);
    if (screen === "playing") {
      try {
        const p = hostRef.current?.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }, [screen]);

  const anyModalOpen =
    isCraftingOpen ||
    !!chestPosKey ||
    !!furnacePosKey ||
    isEnchantingOpen ||
    !!brewingPosKey ||
    !!tradingVillager ||
    isChatOpen;

  // Block game hotkeys & movement while any modal or chat console is open
  useEffect(() => {
    gameRef.current?.setInputBlocked(anyModalOpen || screen !== "playing");
  }, [anyModalOpen, screen]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (gameRef.current) {
        gameRef.current.dispose();
        gameRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black select-none">
      {/* Sleek Slide-In Toast Notification Banner */}
      {toast && (
        <div
          key={toast.id}
          className="anim-toast-in pointer-events-none fixed left-1/2 top-12 z-50"
        >
          <div className="wc-hud-pill rounded-full border-amber-400/40 px-4 py-1.5 font-pixel text-[10px] tracking-wider text-amber-200">
            {toast.text}
          </div>
        </div>
      )}

      {/* 3D WebGL Canvas Host Container */}
      <div
        ref={hostRef}
        className="absolute inset-0 z-0 cursor-crosshair focus:outline-none"
        tabIndex={0}
      />

      {/* Title / Start Screen */}
      {screen === "menu" && (
        <StartScreen
          onPlay={startGame}
          settings={settings}
          onUpdateSettings={updateSettings}
        />
      )}

      {/* In-Game HUD */}
      {screen === "playing" && (
        <>
          <Hud
            hud={hud}
            muted={settings.muted}
            isTouch={isTouch}
            isModalOpen={anyModalOpen}
            onPause={handlePause}
            onToggleMute={() => updateSettings({ muted: !settings.muted })}
            onSelectSlot={(slot) => gameRef.current?.selectSlot(slot)}
            onOpenCrafting={() => {
              if (gameRef.current?.isPointerLocked) document.exitPointerLock();
              setIsWorkstation(false);
              setIsCraftingOpen(true);
            }}
            onToggleHud={() => gameRef.current?.toggleHudHidden()}
            onToggleF3={() => {
              if (gameRef.current) {
                gameRef.current.isF3Open = !gameRef.current.isF3Open;
              }
            }}
            onToggleCamera={() => {
              gameRef.current?.toggleCameraMode();
            }}
            onToggleCinematic={() => {
              gameRef.current?.toggleCinematicMode();
            }}
            onOpenChat={() => {
              if (gameRef.current?.isPointerLocked) document.exitPointerLock();
              setIsChatOpen(true);
              setChatInitialText("");
            }}
            onRequestLock={() => gameRef.current?.requestPointerLock()}
          />

          {/* Touch Controls (Mobile / Tablet) */}
          {isTouch && !hud.hudHidden && (
            <TouchControls
              onMove={(x, forward) => {
                if (!gameRef.current) return;
                gameRef.current.keys["KeyA"] = x < -0.3;
                gameRef.current.keys["KeyD"] = x > 0.3;
                gameRef.current.keys["KeyW"] = forward > 0.3;
                gameRef.current.keys["KeyS"] = forward < -0.3;
              }}
              onMine={(active) => {
                if (gameRef.current) gameRef.current.isMining = active;
              }}
              onPlace={() => {
                if (gameRef.current) (gameRef.current as any).handleRightClick();
              }}
              onJump={() => {
                if (gameRef.current) {
                  gameRef.current.keys["Space"] = true;
                  setTimeout(() => {
                    if (gameRef.current) gameRef.current.keys["Space"] = false;
                  }, 200);
                }
              }}
              onToggleCamera={() => gameRef.current?.toggleCameraMode()}
              onToggleSneak={(active) => {
                if (gameRef.current) gameRef.current.keys["ShiftLeft"] = active;
              }}
              onToggleZoom={(active) => gameRef.current?.setZooming(active)}
              sneaking={hud.sneaking}
              zooming={hud.isZooming}
              cameraLabel={
                hud.cameraMode === "first_person"
                  ? "1P"
                  : hud.cameraMode === "third_person_back"
                    ? "3B"
                    : hud.cameraMode === "third_person_shoulder"
                      ? "3S"
                      : "3F"
              }
              minePulse={0}
            />
          )}

          {/* In-Game Chat Overlay & Console */}
          <ChatOverlay
            isOpen={isChatOpen}
            initialText={chatInitialText}
            messages={chatMessages}
            onClose={handleCloseChat}
            onSendMessage={handleSendMessage}
          />
        </>
      )}

      {/* Crafting & Inventory Modal */}
      <CraftingModal
        isOpen={isCraftingOpen}
        isWorkstation={isWorkstation}
        gameMode={hud.gameMode}
        inventory={hud.inventory}
        hotbar={hud.hotbar}
        armor={hud.armor}
        onClose={handleCloseCrafting}
        onCraft={handleCraft}
        onAddCreativeItem={handleAddCreativeItem}
        onEquipArmor={(item) => gameRef.current?.equipArmor(item)}
        onUnequipArmor={(slot) => gameRef.current?.unequipArmor(slot)}
        onMoveToHotbar={(item, slot) => gameRef.current?.moveInventoryToHotbar(item, slot)}
        onMoveToInventory={(slot) => gameRef.current?.moveHotbarToInventory(slot)}
        onSwapHotbar={(a, b) => gameRef.current?.swapHotbarSlots(a, b)}
      />

      {/* Chest Storage Modal */}
      {chestPosKey && (
        <ChestModal
          isOpen={true}
          chestPosKey={chestPosKey}
          initialChestSlots={gameRef.current?.getChestSlots(chestPosKey) || []}
          inventory={hud.inventory}
          hotbar={hud.hotbar}
          onClose={handleCloseChest}
          onSaveChest={handleSaveChest}
          onUpdatePlayerInventory={handleUpdatePlayerInventory}
        />
      )}

      {/* Furnace Smelting Modal */}
      {furnacePosKey && (
        <FurnaceModal
          isOpen={true}
          furnacePosKey={furnacePosKey}
          furnaceData={
            gameRef.current?.getFurnaceData(furnacePosKey) || {
              input: null,
              fuel: null,
              output: null,
              burnTime: 0,
              maxBurnTime: 0,
              cookProgress: 0,
            }
          }
          inventory={hud.inventory}
          hotbar={hud.hotbar}
          onClose={handleCloseFurnace}
          onUpdateFurnace={handleUpdateFurnace}
          onUpdatePlayerInventory={handleUpdatePlayerInventory}
        />
      )}

      {/* Enchanting Table Modal */}
      {isEnchantingOpen && (
        <EnchantingModal
          isOpen={true}
          bookshelfCount={enchantingBookshelfCount}
          playerLevel={hud.level}
          hotbar={hud.hotbar}
          inventory={hud.inventory}
          onClose={handleCloseEnchanting}
          onEnchant={handleEnchant}
        />
      )}

      {/* Villager Trading Modal */}
      {tradingVillager && (
        <TradingModal
          isOpen={true}
          villager={tradingVillager}
          hotbar={hud.hotbar}
          inventory={hud.inventory}
          onClose={handleCloseTrading}
          onTrade={handleTrade}
        />
      )}

      {/* Brewing Stand Modal */}
      {brewingPosKey && (
        <BrewingModal
          isOpen={true}
          brewingPosKey={brewingPosKey}
          brewingData={
            gameRef.current?.getBrewingData(brewingPosKey) || {
              bottles: [null, null, null],
              ingredient: null,
              fuel: 0,
              brewProgress: 0,
            }
          }
          inventory={hud.inventory}
          hotbar={hud.hotbar}
          onClose={handleCloseBrewing}
          onUpdateBrewing={handleUpdateBrewing}
          onUpdatePlayerInventory={handleUpdatePlayerInventory}
        />
      )}

      {/* Pause Screen */}
      {screen === "paused" && (
        <PauseScreen
          settings={settings}
          cameraMode={hud.cameraMode}
          cinematicMode={hud.cinematicMode}
          onUpdateSettings={updateSettings}
          onSetCameraMode={(mode) => gameRef.current?.setCameraMode(mode, false)}
          onToggleCinematic={() => gameRef.current?.toggleCinematicMode()}
          onResume={handleResume}
          onSaveAndQuit={handleSaveAndQuit}
        />
      )}

      {/* Death Screen */}
      {screen === "dead" && (
        <DeathScreen
          level={hud.level}
          biome={hud.debug.biome}
          coords={[hud.debug.x, hud.debug.y, hud.debug.z]}
          onRespawn={handleRespawn}
          onTitle={handleSaveAndQuit}
        />
      )}

      {/* Victory Screen */}
      {screen === "victory" && (
        <VictoryScreen
          onContinue={() => {
            if (gameRef.current?.currentDimension === "the_end") {
              gameRef.current?.teleportDimension("overworld");
            }
            setScreen("playing");
          }}
          onTitle={handleSaveAndQuit}
        />
      )}
    </div>
  );
}
