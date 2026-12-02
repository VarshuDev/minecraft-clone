import { useState, useEffect } from "react";
import { ITEMS, type ItemId } from "@/game/blocks";
import type { BrewingStandData } from "@/game/storage";
import { ItemIcon } from "./ItemIcon";

interface BrewingModalProps {
  isOpen: boolean;
  brewingPosKey: string;
  brewingData: BrewingStandData;
  inventory: Record<string, number>;
  hotbar: Array<{ item: ItemId; count: number } | null>;
  onClose: () => void;
  onUpdateBrewing: (posKey: string, data: BrewingStandData) => void;
  onUpdatePlayerInventory: (
    inventory: Record<string, number>,
    hotbar: Array<{ item: ItemId; count: number } | null>,
  ) => void;
}

const VALID_INGREDIENTS = [
  "nether_wart",
  "sugar",
  "blaze_powder",
  "spider_eye",
  "apple",
  "redstone_dust",
  "feather",
];

export function BrewingModal({
  isOpen,
  brewingPosKey,
  brewingData,
  inventory,
  hotbar,
  onClose,
  onUpdateBrewing,
  onUpdatePlayerInventory,
}: BrewingModalProps) {
  const [data, setData] = useState<BrewingStandData>(brewingData);

  useEffect(() => {
    setData(brewingData);
  }, [brewingData, brewingPosKey]);

  // Live polling for brewing animation
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => {
      if (typeof window !== "undefined" && (window as any).__game) {
        const live = (window as any).__game.getBrewingData(brewingPosKey);
        if (live) setData({ ...live });
      }
    }, 150);
    return () => clearInterval(timer);
  }, [isOpen, brewingPosKey]);

  // Keydown close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "KeyE" || e.code === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const consumeFromPlayer = (item: ItemId, amount: number): { nextInv: Record<string, number>; nextHb: Array<{ item: ItemId; count: number } | null> } => {
    const nextInv = { ...inventory };
    const nextHb = hotbar.map((s) => (s ? { ...s } : null));
    let rem = amount;

    if (nextInv[item]) {
      const take = Math.min(nextInv[item], rem);
      nextInv[item] -= take;
      rem -= take;
      if (nextInv[item] <= 0) delete nextInv[item];
    }
    if (rem > 0) {
      for (let i = 0; i < nextHb.length; i++) {
        const s = nextHb[i];
        if (s && s.item === item) {
          const take = Math.min(s.count, rem);
          s.count -= take;
          rem -= take;
          if (s.count <= 0) nextHb[i] = null;
          if (rem <= 0) break;
        }
      }
    }
    return { nextInv, nextHb };
  };

  // Total available counts combining inventory and hotbar
  const totalCounts: Record<string, number> = { ...inventory };
  hotbar.forEach((s) => {
    if (s) totalCounts[s.item] = (totalCounts[s.item] || 0) + s.count;
  });

  const handleBottleClick = (index: number) => {
    const bottle = data.bottles[index];
    if (!bottle) return;

    const newInv = { ...inventory };
    newInv[bottle.item] = (newInv[bottle.item] || 0) + bottle.count;
    const newBottles = [...data.bottles];
    newBottles[index] = null;
    const nextData = { ...data, bottles: newBottles };

    setData(nextData);
    onUpdateBrewing(brewingPosKey, nextData);
    onUpdatePlayerInventory(newInv, hotbar);
  };

  const handleIngredientClick = () => {
    if (!data.ingredient) return;

    const newInv = { ...inventory };
    newInv[data.ingredient.item] = (newInv[data.ingredient.item] || 0) + data.ingredient.count;
    const nextData = { ...data, ingredient: null, brewProgress: 0 };

    setData(nextData);
    onUpdateBrewing(brewingPosKey, nextData);
    onUpdatePlayerInventory(newInv, hotbar);
  };

  const handleLoadFuel = () => {
    const blazeCount = totalCounts["blaze_powder"] || 0;
    if (blazeCount <= 0 || data.fuel >= 20) return;
    const { nextInv, nextHb } = consumeFromPlayer("blaze_powder", 1);
    const nextData = { ...data, fuel: 20 };
    setData(nextData);
    onUpdateBrewing(brewingPosKey, nextData);
    onUpdatePlayerInventory(nextInv, nextHb);
  };

  const handleInvItemClick = (item: ItemId) => {
    const count = totalCounts[item] || 0;
    if (count <= 0) return;

    // 1) Auto-fuel if fuel is 0 and item is blaze_powder
    if (item === "blaze_powder" && data.fuel <= 0) {
      handleLoadFuel();
      return;
    }

    // 2) Bottles / Potions
    if (item === "glass_bottle" || item.startsWith("potion_")) {
      const emptyIdx = data.bottles.findIndex((b) => b === null);
      if (emptyIdx !== -1) {
        const { nextInv, nextHb } = consumeFromPlayer(item, 1);
        const newBottles = [...data.bottles];
        newBottles[emptyIdx] = { item, count: 1 };
        const nextData = { ...data, bottles: newBottles };
        setData(nextData);
        onUpdateBrewing(brewingPosKey, nextData);
        onUpdatePlayerInventory(nextInv, nextHb);
        return;
      }
    }

    // 3) Ingredient
    if (VALID_INGREDIENTS.includes(item)) {
      if (!data.ingredient) {
        const take = Math.min(count, 64);
        const { nextInv, nextHb } = consumeFromPlayer(item, take);
        const nextData = { ...data, ingredient: { item, count: take }, brewProgress: 0 };
        setData(nextData);
        onUpdateBrewing(brewingPosKey, nextData);
        onUpdatePlayerInventory(nextInv, nextHb);
      } else if (data.ingredient.item === item && data.ingredient.count < 64) {
        const { nextInv, nextHb } = consumeFromPlayer(item, 1);
        const nextData = { ...data, ingredient: { item, count: data.ingredient.count + 1 } };
        setData(nextData);
        onUpdateBrewing(brewingPosKey, nextData);
        onUpdatePlayerInventory(nextInv, nextHb);
      }
    }
  };

  const brewPct = Math.round((data.brewProgress || 0) * 100);
  const relevantItems = (Object.entries(totalCounts) as Array<[ItemId, number]>).filter(
    ([item, count]) =>
      count > 0 &&
      (item.startsWith("potion_") || item === "glass_bottle" || VALID_INGREDIENTS.includes(item)),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 font-pixel backdrop-blur-xs select-none">
      <div className="relative flex flex-col rounded-sm border-2 border-[#1c1c1c] bg-[#c6c6c6] p-4 text-[#373737] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_12px_32px_rgba(0,0,0,0.85)] max-w-md w-full">
        {/* Title Header */}
        <div className="flex items-center justify-between border-b border-[#9e9e9e] pb-2 mb-3">
          <span className="font-bold text-xs tracking-wide text-[#2b2b2b]">BREWING STAND</span>
          <button
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center rounded border border-[#555] bg-[#999] hover:bg-red-600 text-xs font-bold text-white shadow"
          >
            ✕
          </button>
        </div>

        {/* Brewing Stand Workspace Graphic */}
        <div className="relative mb-3 flex flex-col items-center justify-center rounded border border-[#8e8e8e] bg-[#8b8b8b] p-4 shadow-inner">
          {/* Top: Fuel on left + Ingredient in Center */}
          <div className="flex items-center justify-between w-full px-2 mb-2">
            {/* Fuel Gauge */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[8px] font-bold text-amber-950">FUEL ({data.fuel}/20)</span>
              <button
                type="button"
                onClick={handleLoadFuel}
                disabled={(totalCounts["blaze_powder"] || 0) <= 0 || data.fuel >= 20}
                className={`h-8 px-2 rounded border-2 flex items-center justify-center gap-1 text-[8px] font-bold shadow-inner ${
                  data.fuel > 0
                    ? "border-amber-600 bg-amber-900/60 text-amber-200"
                    : (totalCounts["blaze_powder"] || 0) > 0
                      ? "border-amber-400 bg-amber-600 text-white hover:bg-amber-500 cursor-pointer animate-pulse"
                      : "border-[#373737] bg-[#555] text-gray-300"
                }`}
                title="Click to load 1x Blaze Powder (+20 fuel)"
              >
                🔥 {data.fuel > 0 ? "LIT" : "+FUEL"}
              </button>
            </div>

            {/* Top Ingredient Slot */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[8px] font-bold text-[#373737]">INGREDIENT</span>
              <button
                type="button"
                onClick={handleIngredientClick}
                className="relative flex h-11 w-11 items-center justify-center rounded border-2 border-[#373737] bg-[#757575] hover:bg-[#a0a0a0] shadow-inner"
                title={data.ingredient ? `${ITEMS[data.ingredient.item]?.name} (Click to remove)` : "Insert Ingredient"}
              >
                {data.ingredient && (
                  <>
                    <ItemIcon item={data.ingredient.item} size={26} />
                    {data.ingredient.count > 1 && (
                      <span className="absolute bottom-0 right-1 text-[8px] font-bold text-white drop-shadow">
                        {data.ingredient.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            </div>

            <div className="w-14 text-right text-[7px] text-white/80">
              {data.fuel <= 0 ? "Need Fuel" : "Ready"}
            </div>
          </div>

          {/* Bubbling Alembic Progress Arrow */}
          <div className="relative h-5 w-32 bg-[#373737] rounded overflow-hidden mb-3 border border-black/40">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-rose-500 to-purple-500 transition-all duration-150"
              style={{ width: `${brewPct}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold text-white tracking-widest drop-shadow">
              {brewPct > 0 ? `BREWING ${brewPct}%` : "ALEMBIC IDLE"}
            </span>
          </div>

          {/* Bottom 3 Potion Slots (Tripod layout) */}
          <div className="flex items-center justify-center gap-4">
            {data.bottles.map((b, idx) => {
              const def = b ? ITEMS[b.item] : null;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleBottleClick(idx)}
                  className="relative flex h-11 w-11 items-center justify-center rounded border-2 border-[#373737] bg-[#757575] hover:bg-[#a0a0a0] shadow-inner"
                  title={def ? `${def.name} (Click to collect)` : `Potion Slot ${idx + 1}`}
                >
                  {b && def ? (
                    <ItemIcon item={b.item} size={28} />
                  ) : (
                    <span className="text-gray-300 text-xs opacity-40">🧪</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Brewing Recipes Quick Guide */}
        <div className="mb-2.5 rounded border border-[#999] bg-[#b5b5b5] px-2.5 py-1.5 text-[7px] leading-relaxed text-[#2b2b2b]">
          <span className="font-bold block">ALCHEMY GUIDE (Water Bottle ➜ Nether Wart ➜ Awkward ➜ Effect):</span>
          <span>Sugar: Speed · Blaze Powder: Strength · Apple: Healing · Spider Eye: Poison · Redstone: Night Vision · Feather: Slow Falling</span>
        </div>

        {/* Player Inventory + Hotbar Alchemy Tray */}
        <div className="border-t border-[#9e9e9e] pt-2">
          <span className="text-[9px] font-bold text-[#373737] block mb-1">
            POTIONS & INGREDIENTS IN BAG/HOTBAR (CLICK TO INSERT):
          </span>
          <div className="grid grid-cols-6 gap-1.5 max-h-32 overflow-y-auto p-1.5 bg-[#8b8b8b] rounded border border-[#555] shadow-inner">
            {relevantItems.length === 0 ? (
              <div className="col-span-6 text-[8px] text-white/75 p-1">
                No bottles or brewing ingredients carried.
              </div>
            ) : (
              relevantItems.map(([item, count]) => {
                const def = ITEMS[item];
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleInvItemClick(item)}
                    className="relative flex h-10 w-full items-center justify-center rounded border border-[#373737] bg-[#a0a0a0] hover:bg-[#c0c0c0] shadow"
                    title={`${def?.name || item} (${count})`}
                  >
                    <ItemIcon item={item} size={24} />
                    <span className="absolute bottom-0 right-1 text-[8px] font-bold text-white drop-shadow">
                      {count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
