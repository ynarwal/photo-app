const WIDE_ASPECT = 2.4;

export type BeforeLoad = "stop" | "put-back" | "load";
export type AfterLoad = "put-back" | "keep" | "keep-and-stop";

type Candidate = {
  isFirst: boolean;
  isFailed: boolean;
  isUsed: boolean;
  isKnownLandscape: boolean;
  isClip?: boolean;
};

export function isPortrait(width: number, height: number): boolean {
  return height > width;
}

export function maxAcrossScreen(width: number, height: number): number {
  const isLandscapeScreen = width > height;
  if (!isLandscapeScreen) return 1;
  const isVeryWide = width / height >= WIDE_ASPECT;
  return isVeryWide ? 3 : 2;
}

export function beforeLoad({ isFirst, isFailed, isUsed, isKnownLandscape, isClip = false }: Candidate): BeforeLoad {
  if (isFailed) return "stop";
  if (isUsed) return "put-back";
  const needsOwnSlide = isKnownLandscape || isClip;
  if (!isFirst && needsOwnSlide) return "put-back";
  return "load";
}

export function afterLoad(isFirst: boolean, loadedIsPortrait: boolean): AfterLoad {
  if (!isFirst && !loadedIsPortrait) return "put-back";
  return loadedIsPortrait ? "keep" : "keep-and-stop";
}
