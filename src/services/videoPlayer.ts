import type { ComponentType } from 'react';

/**
 * Playing videos needs expo-video's native half, which only a newly made build has. Everything else in
 * Trip Story works without it: this answers null, and no video can be chosen or is offered.
 * (Only what is used is described here, so the rest of the app also type-checks without the package.)
 */
export interface Subscription { remove(): void }
export interface ClipPlayer {
  playing: boolean; muted: boolean; loop: boolean; currentTime: number; duration: number; status: string;
  staysActiveInBackground: boolean; showNowPlayingNotification: boolean; keepScreenOnWhilePlaying: boolean; allowsExternalPlayback: boolean; timeUpdateEventInterval: number;
  play(): void; pause(): void; replay(): void; seekBy(seconds: number): void; release(): void;
  generateThumbnailsAsync(times: number | number[], o?: { maxWidth?: number; maxHeight?: number }): Promise<unknown[]>;
  addListener(event: 'playingChange' | 'statusChange' | 'timeUpdate' | 'playToEnd', f: (e: any) => void): Subscription;
}
export interface VideoLib {
  createVideoPlayer(source: string | number): ClipPlayer;
  useVideoPlayer(source: string | number, setup?: (p: ClipPlayer) => void): ClipPlayer;
  VideoView: ComponentType<{ player: ClipPlayer; style?: unknown; nativeControls?: boolean; contentFit?: 'contain' | 'cover'; surfaceType?: 'textureView' | 'surfaceView'; allowsPictureInPicture?: boolean; allowsVideoFrameAnalysis?: boolean; playsInline?: boolean }>;
}

let lib: VideoLib | null | undefined;
export function videoLib(): VideoLib | null {
  if (lib === undefined) {
    try { const m = require('expo-video'); lib = m?.VideoView && m.useVideoPlayer ? m : null; } catch { lib = null; }
  }
  return lib ?? null;
}
export const canPlayVideos = () => videoLib() != null;

/** One still from near a video's start, saved small beside the photos. Null when it can't be made: the video is kept all the same. */
export async function clipStill(uri: string, durationMs: number | null): Promise<string | null> {
  const v = videoLib();
  if (!v) return null;
  let p: ClipPlayer | null = null, late: ReturnType<typeof setTimeout> | undefined;
  try {
    p = v.createVideoPlayer(uri);
    const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const made = (async () => {
      const [shot] = await p!.generateThumbnailsAsync([Math.min(1, (durationMs ?? 0) / 2000)], { maxWidth: 1280, maxHeight: 1280 });
      if (!shot) return null;
      const img = await ImageManipulator.manipulate(shot as any).renderAsync();
      return (await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri;
    })();
    return await Promise.race([made, new Promise<null>((ok) => { late = setTimeout(() => ok(null), 10_000); })]);
  } catch { return null; } finally { clearTimeout(late); try { p?.release(); } catch {} }
}
