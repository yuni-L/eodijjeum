export type LatLng = object;
type Bounds = { extend(point: LatLng): void };
type MapView = {
  setBounds(bounds: Bounds, top?: number, right?: number, bottom?: number, left?: number): void;
  setDraggable(enabled: boolean): void;
  setZoomable(enabled: boolean): void;
  relayout(): void;
};
export type MapOverlay = { setMap(map: MapView | null): void };
type Maps = {
  load(ready: () => void): void;
  LatLng: new (lat: number, lng: number) => LatLng;
  LatLngBounds: new () => Bounds;
  Map: new (element: HTMLElement, options: { center: LatLng; level: number }) => MapView;
  Polyline: new (options: {
    map: MapView;
    path: LatLng[];
    strokeWeight: number;
    strokeColor: string;
    strokeOpacity: number;
    strokeStyle: string;
  }) => MapOverlay;
  CustomOverlay: new (options: {
    map: MapView;
    position: LatLng;
    content: HTMLElement;
    yAnchor?: number;
  }) => MapOverlay & { setZIndex(index: number): void };
  Marker: new (options: { map: MapView; position: LatLng }) => MapOverlay;
};

let sdk: Promise<Maps> | undefined;

export function loadMaps(key: string) {
  sdk ??= new Promise<Maps>((resolve, reject) => {
    const script = document.createElement("script");
    const src = new URL("https://dapi.kakao.com/v2/maps/sdk.js");
    src.searchParams.set("appkey", key);
    src.searchParams.set("autoload", "false");
    script.src = src.href;
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      sdk = undefined;
      reject(new Error("지도 SDK를 불러오지 못했어요."));
    };
    const timer = window.setTimeout(fail, 8000);
    script.onerror = fail;
    script.onload = () => {
      const maps = (window as Window & { kakao?: { maps?: Maps } }).kakao?.maps;
      if (typeof maps?.load !== "function") return fail();
      try {
        maps.load(() => { clearTimeout(timer); resolve(maps); });
      } catch {
        fail();
      }
    };
    document.head.append(script);
  });
  return sdk;
}
