import React from "react";
import { BLOCK, BLOCK_DEFS, ITEMS, type ItemId } from "@/game/blocks";

interface ItemIconProps {
  item: ItemId;
  size?: number;
  enchanted?: boolean;
  className?: string;
}

export const ItemIcon: React.FC<ItemIconProps> = React.memo(
  ({ item, size = 24, enchanted = false, className = "" }) => {
    const def = ITEMS[item];
    if (!def) return null;

    const style: React.CSSProperties = {
      width: size,
      height: size,
      filter: enchanted ? "drop-shadow(0 0 3px rgba(192, 132, 252, 0.9))" : undefined,
    };

    // 1. Potions & Glass Bottle
    if (item === "glass_bottle" || item.startsWith("potion_")) {
      const liquid =
        item === "glass_bottle"
          ? "transparent"
          : def.color || "#38bdf8";
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="6" y="1" width="4" height="2" fill="#854d0e" />
          <rect x="5" y="3" width="6" height="1" fill="#e2e8f0" />
          <rect x="6" y="4" width="4" height="2" fill="#cbd5e1" opacity="0.8" />
          <rect x="4" y="6" width="8" height="2" fill="#e2e8f0" opacity="0.7" />
          <rect x="3" y="8" width="10" height="6" fill="#cbd5e1" opacity="0.5" />
          <rect x="4" y="14" width="8" height="1" fill="#94a3b8" />
          {item !== "glass_bottle" && (
            <>
              <rect x="4" y="8" width="8" height="5" fill={liquid} />
              <rect x="5" y="13" width="6" height="1" fill={liquid} />
              <rect x="5" y="9" width="2" height="2" fill="#ffffff" opacity="0.55" />
            </>
          )}
          <rect x="4" y="6" width="1" height="8" fill="#ffffff" opacity="0.35" />
        </svg>
      );
    }

    // 2. Shield
    if (item === "shield") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="3" y="1" width="10" height="13" fill="#9ca3af" />
          <rect x="4" y="2" width="8" height="11" fill="#8a5a3a" />
          <rect x="6" y="4" width="4" height="7" fill="#704427" />
          <rect x="7" y="6" width="2" height="3" fill="#e5e7eb" />
          <rect x="4" y="14" width="8" height="1" fill="#6b7280" />
        </svg>
      );
    }

    // 3. Elytra
    if (item === "elytra") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="6" y="2" width="4" height="3" fill="#475569" />
          <rect x="2" y="4" width="5" height="9" fill="#64748b" />
          <rect x="9" y="4" width="5" height="9" fill="#64748b" />
          <rect x="1" y="7" width="3" height="7" fill="#334155" />
          <rect x="12" y="7" width="3" height="7" fill="#334155" />
          <rect x="3" y="5" width="2" height="5" fill="#94a3b8" />
          <rect x="11" y="5" width="2" height="5" fill="#94a3b8" />
        </svg>
      );
    }

    // 4. Armor
    if (def.armor) {
      const main = def.color;
      const hi = def.armor.material === "diamond" ? "#a5f3fc" : def.armor.material === "iron" ? "#ffffff" : "#b87444";
      if (def.armor.slot === "head") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="3" y="3" width="10" height="8" fill={main} />
            <rect x="4" y="2" width="8" height="2" fill={hi} />
            <rect x="5" y="7" width="6" height="4" fill="#1e293b" opacity="0.45" />
            <rect x="3" y="11" width="3" height="2" fill={main} />
            <rect x="10" y="11" width="3" height="2" fill={main} />
          </svg>
        );
      }
      if (def.armor.slot === "chest") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="3" width="12" height="5" fill={main} />
            <rect x="4" y="4" width="8" height="10" fill={main} />
            <rect x="6" y="3" width="4" height="2" fill="#1e293b" opacity="0.4" />
            <rect x="5" y="6" width="2" height="4" fill={hi} opacity="0.6" />
          </svg>
        );
      }
      if (def.armor.slot === "legs") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="3" y="2" width="10" height="4" fill={main} />
            <rect x="3" y="6" width="4" height="8" fill={main} />
            <rect x="9" y="6" width="4" height="8" fill={main} />
            <rect x="4" y="3" width="8" height="1" fill={hi} opacity="0.6" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="2" y="6" width="5" height="7" fill={main} />
          <rect x="9" y="6" width="5" height="7" fill={main} />
          <rect x="1" y="11" width="6" height="3" fill={hi} opacity="0.7" />
          <rect x="9" y="11" width="6" height="3" fill={hi} opacity="0.7" />
        </svg>
      );
    }

    // 5. Tools & Weapons
    if (def.tool) {
      const headHex = `#${def.tool.headColor.toString(16).padStart(6, "0")}`;
      const tipHex = `#${def.tool.tipColor.toString(16).padStart(6, "0")}`;

      if (def.tool.kind === "sword") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="12" width="2" height="2" fill="#5c3818" />
            <rect x="3" y="11" width="2" height="2" fill="#825329" />
            <rect x="3" y="8" width="2" height="2" fill="#5c3818" />
            <rect x="5" y="10" width="2" height="2" fill="#5c3818" />
            <rect x="4" y="9" width="3" height="3" fill="#704422" />
            <rect x="6" y="8" width="2" height="2" fill={headHex} />
            <rect x="8" y="6" width="2" height="2" fill={headHex} />
            <rect x="10" y="4" width="2" height="2" fill={headHex} />
            <rect x="11" y="3" width="2" height="2" fill={tipHex} />
            <rect x="12" y="2" width="2" height="2" fill={tipHex} />
          </svg>
        );
      }
      if (def.tool.kind === "pickaxe") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="12" width="2" height="2" fill="#825329" />
            <rect x="4" y="10" width="2" height="2" fill="#825329" />
            <rect x="6" y="8" width="2" height="2" fill="#825329" />
            <rect x="8" y="6" width="2" height="2" fill="#825329" />
            <rect x="10" y="4" width="2" height="2" fill={headHex} />
            <rect x="5" y="2" width="6" height="2" fill={headHex} />
            <rect x="12" y="5" width="2" height="6" fill={tipHex} />
            <rect x="3" y="3" width="3" height="2" fill={tipHex} />
            <rect x="11" y="10" width="2" height="3" fill={tipHex} />
          </svg>
        );
      }
      if (def.tool.kind === "axe") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="12" width="2" height="2" fill="#825329" />
            <rect x="4" y="10" width="2" height="2" fill="#825329" />
            <rect x="6" y="8" width="2" height="2" fill="#825329" />
            <rect x="8" y="6" width="2" height="2" fill="#825329" />
            <rect x="9" y="2" width="4" height="5" fill={headHex} />
            <rect x="12" y="3" width="2" height="5" fill={tipHex} />
          </svg>
        );
      }
      if (def.tool.kind === "shovel") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="12" width="2" height="2" fill="#825329" />
            <rect x="4" y="10" width="2" height="2" fill="#825329" />
            <rect x="6" y="8" width="2" height="2" fill="#825329" />
            <rect x="8" y="6" width="2" height="2" fill="#825329" />
            <rect x="10" y="2" width="4" height="4" fill={headHex} />
            <rect x="12" y="2" width="2" height="2" fill={tipHex} />
          </svg>
        );
      }
      if (def.tool.kind === "hoe") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="12" width="2" height="2" fill="#825329" />
            <rect x="4" y="10" width="2" height="2" fill="#825329" />
            <rect x="6" y="8" width="2" height="2" fill="#825329" />
            <rect x="8" y="6" width="2" height="2" fill="#825329" />
            <rect x="7" y="2" width="5" height="2" fill={headHex} />
            <rect x="10" y="4" width="2" height="2" fill={tipHex} />
          </svg>
        );
      }
      if (def.tool.kind === "bow") {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="3" y="2" width="1" height="12" fill="#e2e8f0" />
            <rect x="4" y="2" width="4" height="2" fill="#825329" />
            <rect x="8" y="4" width="3" height="2" fill="#6e451f" />
            <rect x="10" y="6" width="2" height="4" fill="#6e451f" />
            <rect x="8" y="10" width="3" height="2" fill="#6e451f" />
            <rect x="4" y="12" width="4" height="2" fill="#825329" />
          </svg>
        );
      }
    }

    // 6. Special Non-Block Items
    if (item === "eye_of_ender" || item === "ender_pearl") {
      const isEye = item === "eye_of_ender";
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="4" y="2" width="8" height="12" fill={isEye ? "#10b981" : "#0f766e"} />
          <rect x="2" y="4" width="12" height="8" fill={isEye ? "#059669" : "#115e59"} />
          <rect x="5" y="4" width="6" height="8" fill={isEye ? "#34d399" : "#14b8a6"} />
          {isEye ? (
            <>
              <rect x="7" y="5" width="2" height="6" fill="#022c22" />
              <rect x="6" y="6" width="4" height="4" fill="#fef08a" opacity="0.55" />
            </>
          ) : (
            <rect x="5" y="5" width="2" height="2" fill="#99f6e4" />
          )}
        </svg>
      );
    }

    if (item === "firework_rocket") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="6" y="2" width="4" height="3" fill="#dc2626" />
          <rect x="5" y="5" width="6" height="6" fill="#f8fafc" />
          <rect x="5" y="7" width="6" height="2" fill="#dc2626" />
          <rect x="7" y="11" width="2" height="4" fill="#92400e" />
        </svg>
      );
    }

    if (item === "apple") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="7" y="2" width="2" height="2" fill="#78350f" />
          <rect x="9" y="2" width="2" height="1" fill="#4ade80" />
          <rect x="4" y="4" width="8" height="9" fill="#dc2626" />
          <rect x="3" y="5" width="10" height="6" fill="#ef4444" />
          <rect x="5" y="13" width="6" height="1" fill="#b91c1c" />
          <rect x="5" y="6" width="2" height="2" fill="#fca5a5" />
        </svg>
      );
    }

    if (item === "bread") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="2" y="6" width="12" height="5" fill="#92400e" />
          <rect x="3" y="5" width="10" height="4" fill="#d97706" />
          <rect x="5" y="6" width="2" height="1" fill="#fde68a" />
          <rect x="9" y="6" width="2" height="1" fill="#fde68a" />
        </svg>
      );
    }

    if (item === "arrow") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="3" y="11" width="2" height="2" fill="#f8fafc" />
          <rect x="5" y="9" width="2" height="2" fill="#92400e" />
          <rect x="7" y="7" width="2" height="2" fill="#92400e" />
          <rect x="9" y="5" width="2" height="2" fill="#92400e" />
          <rect x="11" y="2" width="3" height="3" fill="#94a3b8" />
        </svg>
      );
    }

    if (item === "diamond" || item === "item_emerald" || item === "item_lapis" || item === "quartz") {
      const col = def.color;
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="5" y="2" width="6" height="2" fill={col} />
          <rect x="3" y="4" width="10" height="6" fill={col} />
          <rect x="5" y="10" width="6" height="3" fill={col} />
          <rect x="6" y="4" width="2" height="3" fill="#ffffff" opacity="0.65" />
        </svg>
      );
    }

    if (item === "iron_ingot" || item === "gold_ingot" || item === "block_bricks") {
      const col = def.color;
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="3" y="5" width="10" height="6" fill={col} />
          <rect x="4" y="4" width="8" height="2" fill="#ffffff" opacity="0.35" />
          <rect x="2" y="9" width="12" height="3" fill="#000000" opacity="0.25" />
        </svg>
      );
    }

    if (item === "blaze_rod" || item === "stick" || item === "bone") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="3" y="11" width="2" height="2" fill={def.color} />
          <rect x="5" y="9" width="2" height="2" fill={def.color} />
          <rect x="7" y="7" width="2" height="2" fill={def.color} />
          <rect x="9" y="5" width="2" height="2" fill={def.color} />
          <rect x="11" y="3" width="2" height="2" fill={item === "blaze_rod" ? "#fef08a" : def.color} />
        </svg>
      );
    }

    if (item === "flint_and_steel") {
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
          <rect x="3" y="5" width="5" height="6" fill="#9ca3af" />
          <rect x="5" y="7" width="2" height="2" fill="#1e293b" />
          <rect x="9" y="6" width="4" height="5" fill="#374151" />
          <rect x="11" y="4" width="2" height="2" fill="#f97316" />
        </svg>
      );
    }

    // 7. Blocks (Isometric 3D Voxel Cube + custom overlays!)
    if (def.blockId !== undefined) {
      const bdef = BLOCK_DEFS[def.blockId];
      if (def.blockId === BLOCK.TORCH || def.blockId === BLOCK.REDSTONE_TORCH) {
        const isRs = def.blockId === BLOCK.REDSTONE_TORCH;
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="7" y="6" width="2" height="9" fill="#825329" />
            <rect x="6" y="3" width="4" height="3" fill={isRs ? "#ef4444" : "#f59e0b"} />
            <rect x="7" y="2" width="2" height="2" fill={isRs ? "#fca5a5" : "#fef08a"} />
          </svg>
        );
      }

      if (def.blockId === BLOCK.BREWING_STAND) {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="2" y="13" width="12" height="2" fill="#57534e" />
            <rect x="7" y="2" width="2" height="11" fill="#f59e0b" />
            <rect x="3" y="6" width="10" height="1" fill="#44403c" />
            <rect x="3" y="8" width="2" height="3" fill="#38bdf8" />
            <rect x="11" y="8" width="2" height="3" fill="#fb7185" />
          </svg>
        );
      }

      if (def.blockId === BLOCK.END_ROD) {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="5" y="13" width="6" height="2" fill="#581c87" />
            <rect x="6" y="2" width="4" height="11" fill="#ffffff" />
            <rect x="7" y="2" width="2" height="10" fill="#fef08a" />
          </svg>
        );
      }

      if (def.blockId === BLOCK.DRAGON_EGG) {
        return (
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
            <rect x="6" y="2" width="4" height="2" fill="#18181b" />
            <rect x="4" y="4" width="8" height="4" fill="#09090b" />
            <rect x="3" y="8" width="10" height="5" fill="#18181b" />
            <rect x="5" y="13" width="6" height="2" fill="#09090b" />
            <rect x="5" y="6" width="2" height="2" fill="#9333ea" />
            <rect x="9" y="9" width="2" height="2" fill="#c084fc" />
          </svg>
        );
      }

      const topC = bdef?.colors.top || def.color;
      const leftC = bdef?.colors.left || def.color;
      const rightC = bdef?.colors.right || def.color;
      const isOre =
        def.blockId === BLOCK.COAL_ORE ||
        def.blockId === BLOCK.IRON_ORE ||
        def.blockId === BLOCK.GOLD_ORE ||
        def.blockId === BLOCK.DIAMOND_ORE ||
        def.blockId === BLOCK.REDSTONE_ORE ||
        def.blockId === BLOCK.LAPIS_ORE ||
        def.blockId === BLOCK.EMERALD_ORE ||
        def.blockId === BLOCK.NETHER_QUARTZ_ORE;

      return (
        <svg viewBox="0 0 16 16" style={style} className={className}>
          <polygon points="8,1 15,4.5 8,8 1,4.5" fill={topC} />
          <polygon points="1,4.5 8,8 8,15 1,11.5" fill={leftC} />
          <polygon points="8,8 15,4.5 15,11.5 8,15" fill={rightC} />
          {def.blockId === BLOCK.GRASS && (
            <>
              <polygon points="1,4.5 8,8 8,9.8 1,6.3" fill="#5da636" />
              <polygon points="8,8 15,4.5 15,6.3 8,9.8" fill="#4f912d" />
            </>
          )}
          {def.blockId === BLOCK.TNT && (
            <>
              <polygon points="1,7 8,10.5 8,12.5 1,9" fill="#f8fafc" />
              <polygon points="8,10.5 15,7 15,9 8,12.5" fill="#e2e8f0" />
            </>
          )}
          {isOre && (
            <>
              <rect x="3" y="7" width="2" height="2" fill={topC} />
              <rect x="5" y="10" width="2" height="2" fill={topC} />
              <rect x="10" y="9" width="2" height="2" fill={topC} />
            </>
          )}
          {def.blockId === BLOCK.END_PORTAL_FRAME && (
            <polygon points="8,3 11,4.5 8,6 5,4.5" fill="#1e293b" />
          )}
          <polygon points="8,1 15,4.5 15,11.5 8,15 1,11.5 1,4.5" fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="0.6" />
        </svg>
      );
    }

    // 8. Generic Material / Food fallback with textured pixel badge
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" style={style} className={className}>
        <rect x="3" y="3" width="10" height="10" rx="2" fill={def.color} />
        <rect x="4" y="4" width="4" height="3" fill="#ffffff" opacity="0.35" />
        <rect x="3" y="11" width="10" height="2" fill="#000000" opacity="0.25" />
      </svg>
    );
  },
);
