import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Game } from "./types";

const STORAGE_KEY = "endprotocol-cloud-active-game";

export const GAME_ORDER: Game[] = ["endfield", "arknights"];

interface GameContextValue {
  activeGame: Game;
  setActiveGame: (game: Game) => void;
  toggleGame: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

function readInitialGame(): Game {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "endfield" || stored === "arknights") return stored;
  } catch {
    // Ignore storage failures.
  }
  return "endfield";
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [activeGame, setActiveGameState] = useState<Game>(readInitialGame);

  useEffect(() => {
    document.documentElement.dataset.game = activeGame;
    try {
      localStorage.setItem(STORAGE_KEY, activeGame);
    } catch {
      // Ignore storage failures.
    }
  }, [activeGame]);

  const setActiveGame = useCallback((game: Game) => setActiveGameState(game), []);
  const toggleGame = useCallback(
    () => setActiveGameState((current) => (current === "endfield" ? "arknights" : "endfield")),
    [],
  );

  const value = useMemo<GameContextValue>(
    () => ({ activeGame, setActiveGame, toggleGame }),
    [activeGame, setActiveGame, toggleGame],
  );
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useActiveGame(): GameContextValue {
  const context = useContext(GameContext);
  if (!context) throw new Error("useActiveGame must be used inside GameProvider");
  return context;
}
