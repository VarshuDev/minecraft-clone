import { useEffect, useRef, useState } from "react";

export interface ChatMessage {
  id: string;
  text: string;
  type: "chat" | "system" | "command" | "error";
  timestamp: number;
}

interface ChatOverlayProps {
  isOpen: boolean;
  initialText?: string;
  messages: ChatMessage[];
  onClose: () => void;
  onSendMessage: (text: string) => void;
}

const QUICK_COMMANDS = [
  "/help",
  "/summon wolf",
  "/time set day",
  "/time set night",
  "/weather clear",
  "/gamemode creative",
  "/heal",
  "/give diamond_sword 1",
];

export function ChatOverlay({
  isOpen,
  initialText = "",
  messages,
  onClose,
  onSendMessage,
}: ChatOverlayProps) {
  const [inputVal, setInputVal] = useState(initialText);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Sync initial text when opening
  useEffect(() => {
    if (isOpen) {
      setInputVal(initialText);
      setHistoryIndex(-1);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    }
  }, [isOpen, initialText]);

  // Periodically prune faded messages when closed
  useEffect(() => {
    if (isOpen || messages.length === 0) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isOpen, messages.length]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  const suggestions =
    isOpen && inputVal.startsWith("/")
      ? QUICK_COMMANDS.filter((c) => c.toLowerCase().startsWith(inputVal.toLowerCase()) && c !== inputVal)
      : [];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const trimmed = inputVal.trim();
      if (trimmed) {
        onSendMessage(trimmed);
        setHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
      }
      setInputVal("");
      onClose();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab" && suggestions.length > 0) {
      e.preventDefault();
      setInputVal(suggestions[0]);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (history.length > 0) {
        const nextIdx = Math.min(history.length - 1, historyIndex + 1);
        setHistoryIndex(nextIdx);
        setInputVal(history[nextIdx]);
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex > 0) {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setInputVal(history[nextIdx]);
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setInputVal("");
      }
    }
  };

  const visibleMessages = isOpen
    ? messages.slice(-35)
    : messages.filter((m) => nowTick - m.timestamp < 8500).slice(-6);

  if (!isOpen && visibleMessages.length === 0) {
    return null;
  }

  return (
    <div
      className={`fixed bottom-28 left-3 z-40 w-[460px] max-w-[92vw] transition-opacity duration-200 ${
        isOpen ? "pointer-events-auto" : "pointer-events-none opacity-95"
      }`}
    >
      {/* Messages Log Box */}
      {visibleMessages.length > 0 && (
        <div
          className={`scroll-thin flex max-h-52 flex-col space-y-1 overflow-y-auto rounded-sm p-2.5 font-pixel text-[11px] leading-relaxed select-text ${
            isOpen ? "wc-hud-pill border-white/20 bg-black/80" : "bg-black/45 backdrop-blur-[2px]"
          }`}
        >
          {visibleMessages.map((m) => {
            let colClass = "text-white";
            if (m.type === "system") colClass = "text-[#ffea60]";
            else if (m.type === "command") colClass = "text-[#6ee7b7]";
            else if (m.type === "error") colClass = "text-[#ff6b6b]";

            return (
              <div key={m.id} className={`break-words tracking-wide ${colClass} drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]`}>
                {m.text}
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      )}

      {/* Command Suggestion Pills */}
      {suggestions.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {suggestions.slice(0, 6).map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => {
                setInputVal(cmd);
                inputRef.current?.focus();
              }}
              className="rounded-xs border border-emerald-400/35 bg-black/80 px-2 py-0.5 font-pixel text-[8px] text-emerald-200 hover:bg-emerald-950/90 transition-colors"
            >
              {cmd}
            </button>
          ))}
        </div>
      )}

      {/* Input Field when Open */}
      {isOpen && (
        <div className="mt-1 flex items-center gap-2 rounded-sm border-2 border-white/35 bg-black/90 px-2.5 py-1.5 shadow-2xl">
          <input
            ref={inputRef}
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message or /command (Tab to autocomplete)..."
            className="w-full bg-transparent font-pixel text-[11px] tracking-wider text-white placeholder-white/40 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const trimmed = inputVal.trim();
              if (trimmed) {
                onSendMessage(trimmed);
                setHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
              }
              setInputVal("");
              onClose();
            }}
            className="shrink-0 rounded-xs bg-emerald-600 px-2 py-0.5 font-pixel text-[8px] text-white hover:bg-emerald-500"
          >
            SEND
          </button>
        </div>
      )}
    </div>
  );
}
