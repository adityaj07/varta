import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

type UiState = {
  sidebarOpen: boolean;
  commandOpen: boolean;
  toggleSidebar: () => void;
  setCommandOpen: (open: boolean) => void;
};

export const useUiStore = create<UiState>()(
  devtools(
    persist(
      (set) => ({
        sidebarOpen: true,
        commandOpen: false,
        toggleSidebar: () =>
          set((state) => ({ sidebarOpen: !state.sidebarOpen })),
        setCommandOpen: (commandOpen) => set({ commandOpen }),
      }),
      {
        name: "varta-ui",
        partialize: (state) => ({ sidebarOpen: state.sidebarOpen }),
      },
    ),
    { name: "ui-store" },
  ),
);
