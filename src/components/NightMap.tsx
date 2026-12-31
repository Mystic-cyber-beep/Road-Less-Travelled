import { Image } from 'expo-image';
import React from 'react';
import type { NamedMap } from '../services/placeMaps';

/** The ground under somebody's lit roads, as it was drawn: one picture, or a few strips of one. */
export const NightMap = ({ map }: { map: NamedMap | null }) => <>{map?.map((s) => <Image key={s.uri} source={{ uri: s.uri }} style={{ position: 'absolute', left: s.left, top: s.top, width: s.w, height: s.h }} contentFit="fill" transition={250} />)}</>;
