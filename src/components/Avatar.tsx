import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { EmblemId, PictureUse, initialsOf, inkOn } from '../core/profilePicture';
import { photoUri, usePicture } from '../services/profilePicture';
import { useApp } from '../state/store';
import { Emblem } from './Emblem';

/** A person in a circle, always decoration beside their name (screen readers hear the name instead). */
interface Look { use: PictureUse; photo?: string | null; emblem?: EmblemId; emoji?: string | null; name?: string | null; color: string; size: number }

export function AvatarFace({ use, photo, emblem, emoji, name, color, size }: Look) {
  const [failed, setFailed] = useState<string | null>(null); // the file has gone: fall back rather than show a hole
  const edge = size >= 60 ? 3 : 2, inner = size - edge * 2;
  const kind = use === 'photo' && (!photo || failed === photo) ? (emblem ? 'emblem' : 'initials') : use;
  const letters = initialsOf(name);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {kind === 'photo' ? <Image source={{ uri: photo! }} style={{ width: inner, height: inner }} contentFit="cover" cachePolicy="memory" onError={() => setFailed(photo!)} />
          : kind === 'emblem' && emblem ? <Emblem id={emblem} size={inner} />
            : kind === 'emoji' && emoji ? <Text allowFontScaling={false} style={{ fontSize: size * 0.5 }}>{emoji}</Text>
              : letters ? <Text allowFontScaling={false} style={{ color: inkOn(color), fontFamily: 'Barlow_700Bold', fontSize: size * (letters.length > 1 ? 0.38 : 0.46) }}>{letters}</Text>
                : <Ionicons name="person" size={size * 0.5} color={inkOn(color)} />}
      </View>
    </View>
  );
}

/** You, as you chose. Only ever drawn on your own phone. */
function Mine({ size, color, name }: { size: number; color?: string; name?: string | null }) {
  const me = useApp((s) => s.me);
  const p = usePicture();
  return <AvatarFace use={p?.use ?? 'emoji'} photo={photoUri(p)} emblem={p?.emblem} emoji={me.emoji} name={name ?? me.name} color={color ?? me.color} size={size} />;
}

/** Anyone: `mine` for the person holding the phone; for everybody else, their emoji if they have one, or their initials. */
export function Avatar({ mine, emoji, name, color, size = 44 }: { mine?: boolean; emoji?: string | null; name?: string | null; color: string; size?: number }) {
  return mine ? <Mine size={size} color={color} name={name} /> : <AvatarFace use={emoji ? 'emoji' : 'initials'} emoji={emoji} name={name} color={color} size={size} />;
}
