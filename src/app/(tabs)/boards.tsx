import React from 'react';
import { perAccount } from '../../components/perAccount';
import PinsScreen from '../pins/index';

/** My Pins as a tab (the same screen as /pins, which deep links and older buttons still open). */
export default perAccount(BoardsTab);
function BoardsTab() {
  return <PinsScreen asTab />;
}
