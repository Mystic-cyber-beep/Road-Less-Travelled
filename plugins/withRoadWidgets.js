// Android widget extras on top of expo-widgets:
// - copies the widget artwork (assets/widget/*.png: road badge, control glyphs, picker previews)
//   into res/drawable-nodpi, so widgets can show them even before the app has run;
// - lets widgets be resized below their default size (1×1 for the small one) and gives the
//   widget picker a real preview image instead of a blank box.
// Listed before expo-widgets in app.json so it runs after expo-widgets has written its files.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const EXTRAS = {
  road_tracker_info: { minResizeWidth: 40, minResizeHeight: 40, previewImage: 'widget_preview_tracker' },
  road_explorer_info: { minResizeWidth: 180, minResizeHeight: 100, previewImage: 'widget_preview_explorer' },
};

module.exports = function withRoadWidgets(config) {
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const root = c.modRequest.projectRoot;
      const res = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res');
      const art = path.join(root, 'assets/widget');
      const drawables = path.join(res, 'drawable-nodpi');
      fs.mkdirSync(drawables, { recursive: true });
      const names = new Set();
      for (const f of fs.readdirSync(art)) {
        if (!/^widget_[a-z0-9_]+\.png$/.test(f)) continue;
        fs.copyFileSync(path.join(art, f), path.join(drawables, f));
        names.add(f.replace(/\.png$/, ''));
      }
      for (const [file, extra] of Object.entries(EXTRAS)) {
        const xml = path.join(res, 'xml', `${file}.xml`);
        if (!fs.existsSync(xml)) throw new Error(`withRoadWidgets: ${xml} not found (is expo-widgets listed after this plugin?)`);
        let s = fs.readFileSync(xml, 'utf8');
        const attrs = [
          `android:minResizeWidth="${extra.minResizeWidth}dp"`,
          `android:minResizeHeight="${extra.minResizeHeight}dp"`,
          names.has(extra.previewImage) ? `android:previewImage="@drawable/${extra.previewImage}"` : '',
        ].filter(Boolean);
        s = s.replace(/\s*android:(minResizeWidth|minResizeHeight|previewImage)="[^"]*"/g, '');
        s = s.replace('<appwidget-provider ', `<appwidget-provider ${attrs.join(' ')} `);
        s = s.replace(/<appwidget-provider([^>]*)xmlns:android="[^"]*"/, '<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"$1');
        fs.writeFileSync(xml, s);
      }
      return c;
    },
  ]);
};
