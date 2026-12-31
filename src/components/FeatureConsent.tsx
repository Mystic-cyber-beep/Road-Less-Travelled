import React from 'react';
import { ToggleRow } from './ui';

export interface FeatureChoice { feature: boolean; rights: boolean }

/**
 * One choice, off until the person turns it on. Being happy for a photo to be featured and it being their own go
 * together, so both are kept from the one switch. Turning it off, or taking the post down, removes it from Home at once.
 */
export function FeatureConsent({ value, onChange, short }: { /** the rules have just been agreed to, right above */ short?: boolean; value: FeatureChoice; onChange: (v: FeatureChoice) => void }) {
  return (
    <ToggleRow title="Happy for this to be Photo of the week" value={value.feature && value.rights} onChange={(on) => onChange({ feature: on, rights: on })}
      subtitle={short ? 'Everyone using the app would see it, with your name and the place. We look at it first, and you can change your mind any time.' : "Everyone using the app would see your photo, your name and the place. It must be your own photo, anyone you can recognise in it must be an adult who has said yes, and it can’t show children or a home. We look at it first, and you can change your mind any time."} />
  );
}
