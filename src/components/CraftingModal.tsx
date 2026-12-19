import { useState, useEffect } from "react";
import {
  CREATIVE_CATALOG,
  ITEMS,
  RECIPES,
  type GameModeId,
  type ItemId,
  type Recipe,
} from "@/game/blocks";
import { ItemIcon } from "./ItemIcon";

interface CraftingModalProps {
  isOpen: boolean;
  isWorkstation: boolean;
  gameMode: GameModeId;
  inventory: Record<string, number>;
  hotbar: Array<{ item: ItemId; count: number; enchantments?: Record<string, number> } | null>;
  armor?: {
    head: ItemId | null;
    chest: ItemId | null;
    legs: ItemId | null;
    feet: ItemId | null;
  };
  onClose: () => void;
  onCraft: (recipeId: string) => void;
  onAddCreativeItem: (item: ItemId) => void;
  onEquipArmor?: (item: ItemId) => void;
  onUnequipArmor?: (slot: "head" | "chest" | "legs" | "feet") => void;
  onMoveToHotbar?: (item: ItemId, targetSlot?: number) => void;
  onMoveToInventory?: (slotIndex: number) => void;
  onSwapHotbar?: (a: number, b: number) => void;
}

export function CraftingModal({
  isOpen,
  isWorkstation,
  gameMode,
  inventory,
  hotbar,
  armor,
  onClose,
  onCraft,
  onAddCreativeItem,
  onEquipArmor,
  onUnequipArmor,
  onMoveToHotbar,
  onMoveToInventory,
  onSwapHotbar,
}: CraftingModalProps) {
  const [filter, setFilter] = useState<"all" | "tools" | "armor" | "blocks" | "food" | "alchemy" | "end">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [craftableOnly, setCraftableOnly] = useState(false);
  const [selectedSwapSlot, setSelectedSwapSlot] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSelectedSwapSlot(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
      if (e.code === "Escape" || (e.code === "KeyE" && !typing)) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Aggregate current inventory items (both from storage and hotbar)
  const currentCounts: Record<string, number> = { ...inventory };
  hotbar.forEach((slot) => {
    if (slot) {
      currentCounts[slot.item] = (currentCounts[slot.item] || 0) + slot.count;
    }
  });

  // Filter recipes
  const displayRecipes = RECIPES.filter((r) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const outName = ITEMS[r.out]?.name.toLowerCase() ?? "";
      const inMatch = r.inputs.some((inp) => (ITEMS[inp.item]?.name.toLowerCase() ?? "").includes(q));
      if (!outName.includes(q) && !inMatch) return false;
    }
    if (craftableOnly && gameMode === "survival") {
      const ready = r.inputs.every((input) => (currentCounts[input.item] || 0) >= input.count);
      if (!ready) return false;
    }
    if (filter === "tools") return ITEMS[r.out]?.category === "tool" || ITEMS[r.out]?.category === "weapon";
    if (filter === "armor") return ITEMS[r.out]?.category === "armor";
    if (filter === "blocks") return ITEMS[r.out]?.category === "block";
    if (filter === "food") return ITEMS[r.out]?.category === "food";
    if (filter === "alchemy") return r.out.includes("brewing") || r.out.includes("bottle") || r.out === "sugar" || r.out === "blaze_powder" || r.out === "eye_of_ender";
    if (filter === "end") return r.out.includes("end") || r.out.includes("purpur") || r.out === "firework_rocket";
    return true;
  });

  // Filter creative catalog
  const filteredCreative = CREATIVE_CATALOG.filter((id) => {
    const def = ITEMS[id];
    if (!def) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (!def.name.toLowerCase().includes(q) && !def.short.toLowerCase().includes(q)) {
        return false;
      }
    }
    if (filter === "tools") return def.category === "tool" || def.category === "weapon";
    if (filter === "armor") return def.category === "armor";
    if (filter === "blocks") return def.category === "block";
    if (filter === "food") return def.category === "food";
    if (filter === "alchemy") return id.startsWith("potion_") || id === "glass_bottle" || id === "block_brewing_stand" || id === "nether_wart" || id === "blaze_powder" || id === "spider_eye" || id === "sugar";
    if (filter === "end") return id.includes("end") || id.includes("purpur") || id === "dragon_egg" || id === "elytra" || id === "firework_rocket" || id === "eye_of_ender";
    return true;
  });

  const canCraft = (recipe: Recipe) => {
    if (gameMode === "creative") return true;
    return recipe.inputs.every((input) => (currentCounts[input.item] || 0) >= input.count);
  };

  const handleHotbarSlotClick = (idx: number) => {
    if (selectedSwapSlot === null) {
      if (hotbar[idx]) setSelectedSwapSlot(idx);
    } else if (selectedSwapSlot === idx) {
      // Double-clicking a selected slot moves it to storage inventory
      onMoveToInventory?.(idx);
      setSelectedSwapSlot(null);
    } else {
      onSwapHotbar?.(selectedSwapSlot, idx);
      setSelectedSwapSlot(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 font-pixel backdrop-blur-xs">
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-sm border-2 border-[#1f1f1f] bg-[#c6c6c6] shadow-[0_12px_36px_rgba(0,0,0,0.8)]">
        {/* Title Bar */}
        <div className="flex items-center justify-between border-b-2 border-[#3a3a3a] bg-[#8b8b8b] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[12px] tracking-wider text-white">
              {gameMode === "creative"
                ? "CREATIVE ITEM CATALOG"
                : isWorkstation
                  ? "CRAFTING TABLE (3×3 WORKBENCH)"
                  : "INVENTORY & CRAFTING (2×2)"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center rounded-xs bg-[#555555] text-white hover:bg-red-600"
            title="Close (E / Esc)"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className="scroll-thin flex-1 overflow-y-auto p-4 text-[#2a2a2a]">
          {gameMode === "creative" ? (
            /* Creative Infinite Catalog */
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[10px] text-[#444444]">
                  Click any block, weapon, potion, or item to add it:
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search items..."
                  className="rounded-xs border border-[#555555] bg-[#e6e6e6] px-2.5 py-1 text-[10px] text-black focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "blocks", "tools", "armor", "alchemy", "end"] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilter(cat)}
                    className={`rounded-xs px-2 py-1 text-[8px] uppercase ${
                      filter === cat ? "bg-[#373737] text-white" : "bg-[#a5a5a5] text-[#222222]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                {filteredCreative.map((id) => {
                  const def = ITEMS[id];
                  if (!def) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onAddCreativeItem(id)}
                      className="group flex flex-col items-center justify-center rounded-xs border-2 border-[#373737] bg-[#8b8b8b] p-2 hover:border-white hover:bg-[#a0a0a0] transition-colors"
                    >
                      <div className="mb-1.5 flex h-8 w-8 items-center justify-center">
                        <ItemIcon item={id} size={32} />
                      </div>
                      <span className="text-center text-[8px] leading-tight text-white group-hover:text-black line-clamp-1">
                        {def.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Survival Recipes & Crafting */
            <div className="space-y-4">
              {/* Category Filter, Search & Craftable Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["all", "ALL"],
                      ["tools", "TOOLS & COMBAT"],
                      ["armor", "ARMOR"],
                      ["blocks", "BLOCKS"],
                      ["alchemy", "ALCHEMY"],
                      ["end", "THE END"],
                      ["food", "FOOD"],
                    ] as const
                  ).map(([cat, label]) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFilter(cat)}
                      className={`rounded-xs px-2.5 py-1 text-[9px] ${
                        filter === cat ? "bg-[#373737] text-white" : "bg-[#a5a5a5] text-[#222222]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCraftableOnly((v) => !v)}
                    className={`rounded-xs border px-2 py-1 text-[8px] font-bold ${
                      craftableOnly
                        ? "border-emerald-700 bg-emerald-600 text-white"
                        : "border-[#777777] bg-[#a5a5a5] text-[#222222]"
                    }`}
                    title="Show only recipes you can craft right now"
                  >
                    {craftableOnly ? "✓ CRAFTABLE" : "CRAFTABLE"}
                  </button>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search..."
                    className="w-32 rounded-xs border border-[#555555] bg-[#e6e6e6] px-2 py-1 text-[9px] text-black focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              {/* Recipe List */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {displayRecipes.map((r) => {
                  const outDef = ITEMS[r.out];
                  const ready = canCraft(r);

                  return (
                    <div
                      key={r.id}
                      className={`flex items-center justify-between rounded-xs border-2 p-2.5 transition-colors ${
                        ready
                          ? "border-emerald-600 bg-[#dfdfdf] shadow-xs"
                          : "border-[#8a8a8a] bg-[#b5b5b5] opacity-75"
                      }`}
                    >
                      {/* Output details */}
                      <div className="flex items-center gap-2.5">
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xs border border-black/40 bg-[#7a7a7a] shadow-sm">
                          <ItemIcon item={r.out} size={28} />
                          {r.count > 1 && (
                            <span className="absolute bottom-0 right-1 text-[9px] font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,1)]">
                              {r.count}
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-[#1a1a1a]">
                            {outDef?.name}
                          </div>
                          <div className="text-[8px] text-[#4a4a4a]">{r.note}</div>
                          {/* Required Ingredients */}
                          <div className="mt-1 flex flex-wrap gap-1 text-[7px]">
                            {r.inputs.map((inp, idx) => {
                              const have = currentCounts[inp.item] || 0;
                              const hasEnough = have >= inp.count;
                              const inpDef = ITEMS[inp.item];
                              return (
                                <span
                                  key={idx}
                                  className={`rounded-xs px-1 py-0.5 ${
                                    hasEnough ? "bg-emerald-700/20 text-emerald-900" : "bg-red-700/20 text-red-900"
                                  }`}
                                >
                                  {inpDef?.short ?? inp.item}: {have}/{inp.count}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Craft Action Button */}
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => onCraft(r.id)}
                        className={`ml-2 shrink-0 rounded-xs border px-3 py-1.5 text-[9px] font-bold transition-all ${
                          ready
                            ? "border-emerald-800 bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm"
                            : "border-gray-500 bg-gray-400 text-gray-700 cursor-not-allowed"
                        }`}
                      >
                        CRAFT
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Equipped Armor Display */}
              {armor && (
                <div className="mt-4 rounded-xs border border-[#888888] bg-[#ababab] p-2.5">
                  <div className="mb-1 text-[9px] font-bold text-[#222222]">
                    EQUIPPED ARMOR & ELYTRA (CLICK TO UNEQUIP):
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {(["head", "chest", "legs", "feet"] as const).map((slotKey) => {
                      const equippedItem = armor[slotKey];
                      const def = equippedItem ? ITEMS[equippedItem] : null;
                      return (
                        <div key={slotKey} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => equippedItem && onUnequipArmor?.(slotKey)}
                            className="relative flex h-9 w-9 items-center justify-center border-2 border-t-[#373737] border-l-[#373737] border-b-white border-r-white bg-[#8b8b8b] hover:bg-[#a0a0a0] transition-colors"
                            title={def ? `${def.name} (Click to remove)` : `${slotKey.toUpperCase()} (Empty)`}
                          >
                            {equippedItem ? (
                              <ItemIcon item={equippedItem} size={24} />
                            ) : (
                              <span className="text-[7px] text-black/40 uppercase">{slotKey.slice(0, 4)}</span>
                            )}
                          </button>
                          <span className="text-[8px] text-[#222222] capitalize">{slotKey}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Interactive Hotbar Strip (Swap slots or move to bag) */}
              <div className="mt-3 rounded-xs border border-[#888888] bg-[#ababab] p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold text-[#222222]">
                  <span>HOTBAR SLOTS (CLICK 2 TO SWAP · CLICK SAME SLOT TO STORE):</span>
                  {selectedSwapSlot !== null && (
                    <span className="text-emerald-900">Swapping Slot {selectedSwapSlot + 1}...</span>
                  )}
                </div>
                <div className="grid grid-cols-9 gap-1.5">
                  {hotbar.map((slot, idx) => {
                    const def = slot ? ITEMS[slot.item] : null;
                    const isPicked = selectedSwapSlot === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleHotbarSlotClick(idx)}
                        className={`relative flex h-10 w-full items-center justify-center border-2 transition-colors ${
                          isPicked
                            ? "border-yellow-400 bg-amber-600/40"
                            : "border-t-[#373737] border-l-[#373737] border-b-white border-r-white bg-[#8b8b8b] hover:bg-[#a0a0a0]"
                        }`}
                        title={def ? `${def.name} (Click to select/swap, click twice to store in bag)` : `Hotbar Slot ${idx + 1}`}
                      >
                        <span className="absolute left-0.5 top-0 text-[7px] text-white/50">{idx + 1}</span>
                        {slot && (
                          <>
                            <ItemIcon
                              item={slot.item}
                              size={24}
                              enchanted={!!(slot.enchantments && Object.keys(slot.enchantments).length > 0)}
                            />
                            {slot.count > 1 && (
                              <span className="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow">
                                {slot.count}
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Storage Bag Summary */}
              <div className="mt-3 rounded-xs border border-[#888888] bg-[#ababab] p-2.5">
                <div className="mb-1.5 text-[9px] font-bold text-[#222222]">
                  STORAGE BAG (CLICK TO MOVE TO HOTBAR OR EQUIP ARMOR):
                </div>
                {Object.entries(inventory).filter(([, c]) => c > 0).length === 0 ? (
                  <div className="text-[8px] text-[#555555]">Bag is empty — extra mined & crafted items appear here.</div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(inventory).map(([item, count]) => {
                      if (count <= 0) return null;
                      const def = ITEMS[item as ItemId];
                      if (!def) return null;
                      const isArmor = !!def.armor;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => {
                            if (isArmor) {
                              onEquipArmor?.(item as ItemId);
                            } else {
                              onMoveToHotbar?.(item as ItemId, selectedSwapSlot ?? undefined);
                              setSelectedSwapSlot(null);
                            }
                          }}
                          className={`flex items-center gap-1.5 rounded-xs border px-2 py-1 text-[8px] shadow-xs transition-colors ${
                            isArmor
                              ? "border-amber-700 bg-amber-500/30 text-amber-950 font-bold hover:bg-amber-500/50 cursor-pointer"
                              : "border-black/40 bg-[#8b8b8b] text-white hover:bg-[#9e9e9e] cursor-pointer"
                          }`}
                          title={isArmor ? `Click to equip ${def.name}` : `Click to move ${def.name} into hotbar`}
                        >
                          <ItemIcon item={item as ItemId} size={18} />
                          <span>
                            {def.short ?? def.name}: {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t-2 border-[#3a3a3a] bg-[#8b8b8b] px-4 py-2 text-[9px] text-white">
          <span>Press [E] or [Esc] to return to the game</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs border border-black/40 bg-[#555555] px-3 py-1 hover:bg-[#666666]"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}
