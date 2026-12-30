import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, View } from 'react-native';
import { Media } from '../core/tripStory';
import { clipClock, clipWatch } from '../core/tripVideo';
import { VideoLib, videoLib } from '../services/videoPlayer';
import { useTheme } from '../theme';
import { IconButton, Row, T } from './ui';

/** What carries from one video to the next while a story plays: silent until the person turns sound on, and where each was left. */
export interface ClipSession { sound: boolean; at: Record<string, number>; /** the video that should be running now */ going: string | null }
export const newClips = (): ClipSession => ({ sound: false, at: {}, going: null });

/** Is a screen reader on? "Yes" until the phone has answered, so nothing starts over its voice. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((v) => { if (live) setOn(v); }, () => { if (live) setOn(false); });
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => { live = false; sub.remove(); };
  }, []);
  return on;
}

const pic = (x: string | number) => (typeof x === 'number' ? x : { uri: x });
/** A small square for a photo or video: its picture, or a plain sign for what it is. */
export function MediaThumb({ media, size }: { media: Media; size: number }) {
  const t = useTheme(), video = media.kind === 'video', src = video ? media.poster : media.uri;
  return (
    <View style={{ width: size, height: size, borderRadius: size > 60 ? 12 : 10, overflow: 'hidden', backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
      {media.missing || !src ? <Ionicons name={video ? 'videocam-outline' : 'image-outline'} size={24} color={t.muted} />
        : <Image source={pic(src)} style={{ width: size, height: size }} contentFit="cover" />}
      {media.missing && size > 60 ? <T variant="small" center cap={1.2}>Not on this phone</T> : null}
      {video && !media.missing ? (
        <View style={{ position: 'absolute', right: 4, bottom: 4, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#000000B3', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2 }}>
          <Ionicons name="play" size={10} color="#fff" />
          {media.durationMs && size > 60 ? <T cap={1.1} color="#fff" style={{ fontSize: 11, lineHeight: 14, fontWeight: '700' }}>{clipClock(media.durationMs)}</T> : null}
        </View>
      ) : null}
    </View>
  );
}

interface ClipProps { media: Media; n: string; width: number; height: number; black?: boolean; active: boolean; clips: ClipSession; /** where its few buttons go: along the top, clear of the arrows and of any notch */ edge: { top: number; left: number }; onExpand?: () => void }
/** A video at a stop. Only the one being looked at has a player; the rest are stills. */
export function Clip(p: ClipProps) {
  const t = useTheme(), lib = videoLib(), [bad, setBad] = useState(false), { media: m, width, height, black } = p;
  const sorry = m.missing || m.uri == null ? 'This video isn’t on this phone any more. The one in your photo library may still be.' : !lib ? 'This version of the app can’t play videos. It is still kept with this stop.' : bad ? 'This phone can’t play this video. The one in your photo library is unchanged.' : null;
  if (sorry) return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      {m.poster && !m.missing ? <Image source={pic(m.poster)} style={{ position: 'absolute', width, height, opacity: 0.35 }} contentFit={black ? 'contain' : 'cover'} /> : null}
      <View style={{ padding: 24, gap: 8, alignItems: 'center' }}>
        <Ionicons name="videocam-off-outline" size={40} color={black ? '#fff' : t.muted} />
        <T variant="small" center color={black ? '#fff' : t.text}>{sorry}</T>
      </View>
    </View>
  );
  return p.active ? <Running key={m.id} {...p} lib={lib!} onBad={() => setBad(true)} /> : <Still {...p} />;
}

function Still({ media, width, height, black }: Pick<ClipProps, 'media' | 'width' | 'height' | 'black'>) {
  return media.poster ? <Image source={pic(media.poster)} style={{ width, height }} contentFit={black ? 'contain' : 'cover'} /> : <View style={{ width, height, backgroundColor: '#000' }} />;
}

function Running({ media, n, width, height, black, clips, edge, onExpand, lib, onBad }: ClipProps & { lib: VideoLib; onBad: () => void }) {
  const t = useTheme(), id = media.id;
  const player = lib.useVideoPlayer(media.uri as string | number, (p) => {
    p.loop = false; p.muted = !clips.sound; p.timeUpdateEventInterval = 0.5;
    p.staysActiveInBackground = false; p.showNowPlayingNotification = false;
    p.allowsExternalPlayback = false; // with a mirrored iPhone the video stays in the picture, instead of jumping to the TV by itself
    if (clips.going === id) p.play();
  });
  const [playing, setPlaying] = useState(clips.going === id), [over, setOver] = useState(false), [sound, setSound] = useState(clips.sound), [seen, setSeen] = useState(false), [stuck, setStuck] = useState(false);
  const [at, setAt] = useState(clips.at[id] ?? 0), [len, setLen] = useState((media.durationMs ?? 0) / 1000);
  const back = useRef(clips.at[id] ?? 0), done = useRef(false);
  useEffect(() => {
    const ready = (s: string) => {
      if (s === 'error') return onBad();
      if (s !== 'readyToPlay') return;
      if (player.duration > 0) setLen(player.duration);
      if (back.current) { player.currentTime = back.current; back.current = 0; } // full screen and back: from the same moment
    };
    const subs = [
      player.addListener('playingChange', (e) => { setPlaying(!!e.isPlaying); if (e.isPlaying) { done.current = false; setSeen(true); setOver(false); setStuck(false); } }),
      player.addListener('statusChange', (e) => ready(e.status)),
      player.addListener('timeUpdate', (e) => { if (!back.current && !done.current) { clips.at[id] = e.currentTime; setAt(e.currentTime); } }),
      player.addListener('playToEnd', () => { done.current = true; delete clips.at[id]; clips.going = null; setPlaying(false); setOver(true); }),
    ];
    ready(player.status);
    if (clips.going === id && !player.playing) player.play(); // asked for before there was a picture to show it in
    const app = AppState.addEventListener('change', (x) => { if (x !== 'active') { clips.going = null; player.pause(); } });
    // a phone that can't keep up, or never starts, reports no error: rather than sit there, say so
    const isStuck = clipWatch(), look = setInterval(() => {
      if (isStuck(clips.going === id && !done.current && AppState.currentState === 'active', player.currentTime, Date.now())) { clips.going = null; player.pause(); setPlaying(false); setStuck(true); }
    }, 1000);
    return () => { clearInterval(look); subs.forEach((x) => x.remove()); app.remove(); };
  }, [player]);
  const toggle = () => {
    if (playing) { clips.going = null; player.pause(); return; }
    clips.going = id; setStuck(false);
    if (over) player.replay();
    player.play();
  };
  const hear = () => { clips.sound = !sound; player.muted = sound; setSound(!sound); };
  const V = lib.VideoView;
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      <View pointerEvents="none" style={{ width, height }}>
        <V player={player} nativeControls={false} contentFit={black ? 'contain' : 'cover'} surfaceType="textureView" allowsPictureInPicture={false} allowsVideoFrameAnalysis={false} playsInline style={{ width, height }} />
        {!seen && !at && media.poster ? <View style={{ position: 'absolute' }}><Still media={media} width={width} height={height} black={black} /></View> : null}
      </View>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={`${playing ? 'Pause the video' : over ? 'Play the video again' : 'Play the video'}, ${n}${media.caption ? `: ${media.caption}` : ''}`}
        style={{ position: 'absolute', width, height, alignItems: 'center', justifyContent: 'center' }}>
        {playing ? null : <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#000000A6', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={over ? 'refresh' : 'play'} size={42} color="#fff" style={over ? undefined : { marginLeft: 5 }} /></View>}
      </Pressable>
      {stuck ? <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 12, right: 12, bottom: 16, backgroundColor: '#000000CC', borderRadius: 14, padding: 12 }}><T variant="small" center color="#fff">This video isn’t playing on this phone just now. Tap to try again. The one in your photo library is unchanged.</T></View> : null}
      <Row gap={8} style={{ position: 'absolute', left: edge.left, right: 8, top: edge.top }}>
        <IconButton icon={sound ? 'volume-high' : 'volume-mute'} label={sound ? 'Turn the sound off' : 'Turn the sound on'} size={52} onPress={hear} />
        <View style={{ backgroundColor: '#000000B3', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5 }}><T cap={1.4} color="#fff" style={{ fontWeight: '700', fontSize: 14 }}>{`${clipClock(at * 1000)}${len ? ` / ${clipClock(len * 1000)}` : ''}`}</T></View>
        {black && len > 30 ? <><IconButton icon="play-back" label="Back ten seconds" size={52} onPress={() => player.seekBy(-10)} /><IconButton icon="play-forward" label="On ten seconds" size={52} onPress={() => player.seekBy(10)} /></> : null}
        {onExpand ? <View style={{ flex: 1 }} /> : null}
        {onExpand ? <IconButton icon="expand" label="Open the video full screen" size={52} onPress={onExpand} /> : null}
      </Row>
      {len ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: 0, width, height: 4, backgroundColor: '#FFFFFF44' }}><View style={{ width: Math.min(width, (at / len) * width), height: 4, backgroundColor: t.cta }} /></View> : null}
    </View>
  );
}
