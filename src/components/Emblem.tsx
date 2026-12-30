import React from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { EmblemId } from '../core/profilePicture';

/** Small outdoor scenes drawn for this app. Each fills its square; the avatar around it makes it round. */
const ART: Record<EmblemId, React.ReactElement> = {
  peaks: (
    <>
      <Defs><LinearGradient id="e-peaks" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#F58F6C" /><Stop offset="0.62" stopColor="#FBD48F" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-peaks)" />
      <Circle cx={42} cy={27} r={8.5} fill="#FFF3CF" />
      <Path d="M-2 50 L13 30 L22 40 L36 20 L52 42 L58 36 L70 50 V66 H-2 Z" fill="#6D7FA6" />
      <Path d="M36 20 L29.5 29.3 L33 32 L36 28.6 L39.6 32.4 L43.2 30 Z" fill="#FDF8EC" />
      <Path d="M13 30 L8.6 35.8 L12 38 L14.6 35 L17.4 36.6 L18.4 36 Z" fill="#FDF8EC" />
      <Path d="M-2 50 Q14 41 30 48 T66 45 V66 H-2 Z" fill="#33566A" />
      <Path d="M-2 57 Q18 49 36 55 T66 53 V66 H-2 Z" fill="#1F3D45" />
    </>
  ),
  road: (
    <>
      <Defs><LinearGradient id="e-road" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#8CCBE4" /><Stop offset="0.5" stopColor="#E2F2EC" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-road)" />
      <Path d="M-2 31 Q10 19 24 27 T48 22 T66 28 V66 H-2 Z" fill="#8FB573" />
      <Path d="M-2 38 Q18 28 36 34 T66 34 V66 H-2 Z" fill="#6A9A57" />
      <Path d="M18 66 C24 54 52 53 47 45 C43 39 25 42 27 36.5 C28 33.5 33 33 35.5 32.6 L37 33 C34 34.6 32 35.6 33.5 37.4 C37 41 57 40 57 48 C57 56 46 58 44 66 Z" fill="#4B4F55" />
      <Path d="M31.5 63 C35 56.5 50.5 54 52 47.5 C52.6 43 41 41.8 34.5 39.4" stroke="#FFE08A" strokeWidth={1.7} strokeDasharray="4 3.2" fill="none" strokeLinecap="round" />
      <G fill="#2F5D43"><Path d="M12 32 L17.5 45 H6.5 Z" /><Path d="M12 38 L19 51 H5 Z" /><Path d="M20 34 L23.6 43 H16.4 Z" /></G>
    </>
  ),
  wave: (
    <>
      <Defs><LinearGradient id="e-wave" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFD9A8" /><Stop offset="0.7" stopColor="#FFF1DA" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-wave)" />
      <Circle cx={47} cy={18} r={6.5} fill="#F4845F" />
      <Path d="M-2 47 C6 45 8 20 29 18 C42 17 49 26 47 35 C45.5 29 38 26.5 34 31 C29 37 34 47 48 47 C56 47 60 44 66 42 V66 H-2 Z" fill="#17809B" />
      <Path d="M4 45 C11 38 13 24 29 22.4 C35 21.8 40.5 24.4 43 28 C37.5 25.6 32 26.4 29.4 31 C27 36 28.6 42 32 45 C22 40 23 30 28 26.5 C18 28.5 15 40 4 45 Z" fill="#63C3CE" />
      <Path d="M29 18 C42 17 49 26 47 35 C45.5 29 38 26.5 34 31" stroke="#FFFFFF" strokeWidth={3} fill="none" strokeLinecap="round" />
      <G fill="#FFFFFF"><Circle cx={51} cy={33} r={1.7} /><Circle cx={53} cy={28} r={1.2} /><Circle cx={42} cy={38} r={1.4} /></G>
      <Path d="M-2 55 Q7 50 16 54.5 T34 54.5 T52 54.5 T70 54.5 V66 H-2 Z" fill="#0E5F78" />
    </>
  ),
  gum: (
    <>
      <Defs><LinearGradient id="e-gum" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#F9C87C" /><Stop offset="1" stopColor="#F7E3B4" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-gum)" />
      <Circle cx={16} cy={35} r={7.5} fill="#E8674A" />
      <Path d="M-2 47 Q20 40 40 45 T66 43 V66 H-2 Z" fill="#C96F42" />
      <Path d="M-2 54 Q22 48 66 52 V66 H-2 Z" fill="#9C4A33" />
      <Path d="M33 54 C34.6 45 34 40 31.5 34 C29 29.5 24.6 28.6 21 27 L22 25.4 C27 26.4 31 28 33.4 31 C34 27 33.2 23 31.6 19 L34 18.6 C36 22.6 36.8 26.4 36.6 30.4 C39 27 42.6 25.4 47 24.6 L47.6 26.4 C42.4 28 38.6 31.6 38 36 C37.4 42 38.4 48 40.4 54 Z" fill="#FFF7E6" />
      <G fill="#4F7F5A"><Path d="M12 26 C10 20 17 16 22 19 C27 17 30 23 27 27 C22 31 14 31 12 26 Z" /><Path d="M39 25 C37 19 44 15 48 18 C54 17 57 24 53 27.6 C48 31 41 30 39 25 Z" /></G>
      <Path d="M22 16 C20 9 29 5 34 8.6 C41 6 46 12 43 17 C38 22 26 22 22 16 Z" fill="#6B9B66" />
    </>
  ),
  camp: (
    <>
      <Defs><LinearGradient id="e-camp" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#1C2350" /><Stop offset="1" stopColor="#54558F" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-camp)" />
      <Path d="M47 9 A8 8 0 1 0 55 20 A6.6 6.6 0 0 1 47 9 Z" fill="#FFE9B0" />
      <G fill="#FFFFFF"><Circle cx={14} cy={17} r={1.3} /><Circle cx={24} cy={10} r={1} /><Circle cx={32} cy={19} r={1.2} /><Circle cx={9} cy={29} r={0.9} /><Circle cx={55} cy={31} r={1.1} /></G>
      <G fill="#262C56"><Path d="M10 27 L18 46 H2 Z" /><Path d="M55 29 L64 47 H46 Z" /><Path d="M19 33 L25 46 H13 Z" /></G>
      <Path d="M-2 47 Q30 41 66 46 V66 H-2 Z" fill="#20304A" />
      <Path d="M32 26 L50 51 H14 Z" fill="#F08A4B" />
      <Path d="M32 26 L50 51 H40 Z" fill="#CF6536" />
      <Path d="M32 33 L38 51 H26 Z" fill="#FFE4A3" />
      <Path d="M32 26 L30.6 22.4 M32 26 L33.6 22.6" stroke="#F8D9B4" strokeWidth={1.5} strokeLinecap="round" />
    </>
  ),
  lighthouse: (
    <>
      <Defs><LinearGradient id="e-light" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#3E7CB1" /><Stop offset="0.7" stopColor="#BFE0E8" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-light)" />
      <Path d="M33 18 L-4 8 V25 Z" fill="#FFF1B8" opacity={0.65} />
      <Path d="M33 18 L68 11 V24 Z" fill="#FFF1B8" opacity={0.5} />
      <Rect x={-2} y={45} width={68} height={22} fill="#1D6684" />
      <Path d="M29 23 H38 L41 48 H26 Z" fill="#FFFFFF" />
      <Path d="M28.3 29 H38.7 L39.4 35 H27.6 Z M26.9 41 H40.1 L40.9 47 H26.1 Z" fill="#D9493F" />
      <Rect x={27.4} y={21.4} width={12.2} height={2.4} rx={1} fill="#22333D" />
      <Rect x={29.8} y={14.6} width={7.4} height={7} fill="#FFD75E" />
      <Path d="M28.6 15 L33.5 9.6 L38.4 15 Z" fill="#D9493F" />
      <Path d="M16 52 C20 45 27 46.6 33 46 C41 45 50 46 54 53 L60 66 H10 Z" fill="#4D5F50" />
      <Path d="M-2 56 Q6 52.5 14 56 T30 56 T46 56 T66 56 V66 H-2 Z" fill="#2F8BA6" />
    </>
  ),
  compass: (
    <>
      <Rect width={64} height={64} fill="#1F4A45" />
      <Circle cx={32} cy={32} r={23.5} fill="#F6EBCF" />
      <Circle cx={32} cy={32} r={23.5} fill="none" stroke="#D8A24A" strokeWidth={3.2} />
      <G stroke="#8A7A55" strokeWidth={1.8} strokeLinecap="round">{Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6, s = Math.sin(a), c = Math.cos(a); return <Line key={i} x1={32 + s * 19.4} y1={32 - c * 19.4} x2={32 + s * (i % 3 ? 17.6 : 15.4)} y2={32 - c * (i % 3 ? 17.6 : 15.4)} />; })}</G>
      <G rotation={38} origin="32, 32">
        <Path d="M32 13.5 L37.4 32 H26.6 Z" fill="#D9493F" />
        <Path d="M32 13.5 L37.4 32 H32 Z" fill="#B1352E" />
        <Path d="M32 50.5 L37.4 32 H26.6 Z" fill="#33566A" />
        <Path d="M32 50.5 L37.4 32 H32 Z" fill="#23414F" />
      </G>
      <Circle cx={32} cy={32} r={3} fill="#F6EBCF" stroke="#8A7A55" strokeWidth={1.4} />
    </>
  ),
  fern: (
    <>
      <Defs><LinearGradient id="e-fern" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#D8EBC3" /><Stop offset="1" stopColor="#9CCB9A" /></LinearGradient></Defs>
      <Rect width={64} height={64} fill="url(#e-fern)" />
      <Path d="M17 60 C22 44 28 26 47 10" stroke="#1F5A3E" strokeWidth={2.6} fill="none" strokeLinecap="round" />
      <G fill="#2F7D52">{FROND(1)}</G>
      <G fill="#1F6542">{FROND(-1)}</G>
    </>
  ),
};
/** The leaflets along one side of the stem, longest near the bottom. */
function FROND(side: 1 | -1) {
  return Array.from({ length: 8 }, (_, i) => {
    const k = i / 8, u = 1 - k, x = u * u * 20 + 2 * u * k * 27.5 + k * k * 45, y = u * u * 51 + 2 * u * k * 29 + k * k * 12; // along the stem
    const len = 17.5 - i * 1.75, turn = -58 + i * 3.4 + side * 66;
    return <Path key={i} d={`M0 0 Q${len * 0.45} ${-3.1} ${len} 0 Q${len * 0.45} ${3.1} 0 0 Z`} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${turn})`} />;
  });
}

export function Emblem({ id, size }: { id: EmblemId; size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64">{ART[id]}</Svg>;
}
