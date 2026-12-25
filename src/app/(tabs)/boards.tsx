import React from 'react';
import PinsScreen from '../pins/index';

/** My Pins as a tab (the same screen as /pins, which deep links and older buttons still open). */
export default function BoardsTab() {
  return <PinsScreen asTab />;
}
