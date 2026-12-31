// Minimal interface used by LiveGP when running inside the Bilibili host.
declare namespace ToySDK {
  interface SetContainerModeReq { immersive: boolean; orientation?: "auto" | "landscape" }
  interface ToyContainerState {
    immersive: boolean;
    orientation: string;
    deviceType: string;
    safeArea?: Record<"top" | "left" | "right" | "bottom", number>;
  }
  interface Toy {
    isSupport?(name: string): Promise<boolean>;
    onPageClose(callback: () => void): () => void;
    onContainerChange(callback: (state: ToyContainerState) => void): () => void;
    getContainerState(): Promise<ToyContainerState>;
    setContainerMode(mode: SetContainerModeReq): Promise<void>;
    navigate(target: { type: "space"; id: string }): Promise<void>;
  }
}
interface Window { toy?: ToySDK.Toy }

