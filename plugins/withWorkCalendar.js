// The phone's calendar, for the work report (src/services/workCalendar.ts). Test builds only: a store build asks for no
// calendar permission, and the iPhone one leaves the library out too, because Apple wants a reason for any code that could
// read a calendar. When it goes to the stores, take the STORE line out and follow docs/LAUNCH_CHECKLIST.md, section 9.
const { createRunOncePlugin, withPodfile } = require('expo/config-plugins');

const WHY = 'If you use your calendar with the work report, Road Less Travelled reads the calendars you choose so you can tick the events that were work, and adds your checked times when you ask. It all stays on your phone.';
const left = () => process.env.EXPO_PUBLIC_STORE === '1' || (process.env.EXPO_PUBLIC_LEAVE_OUT ?? '').split(/[\s,]+/).includes('workCalendar');

module.exports = (config) => {
  const own = require('expo-calendar/app.plugin');
  if (!left()) return (own.default ?? own)(config, { calendarPermission: WHY, remindersPermission: 'Road Less Travelled doesn’t use your reminders.' });
  // Expo adds a library's permissions by itself unless its plugin has already had its turn: this takes the turn and adds none
  const none = createRunOncePlugin((c) => c, 'expo-calendar', 'left-out')(config);
  return withPodfile(none, (c) => {
    if (c.modResults.contents.includes("exclude: ['expo-calendar']")) return c;
    const at = /use_expo_modules!(?=\s*\n)/;
    if (!at.test(c.modResults.contents)) throw new Error('withWorkCalendar: the Podfile has changed shape');
    c.modResults.contents = c.modResults.contents.replace(at, "use_expo_modules!(exclude: ['expo-calendar'])");
    return c;
  });
};
