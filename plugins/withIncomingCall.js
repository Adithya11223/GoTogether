const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Lightweight, zero-dependency Expo Config Plugin that enables MainActivity
 * to display above the Android lock screen and wake the display during calls.
 */
module.exports = function withIncomingCall(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const application = manifest.manifest.application?.[0];
    const mainActivity = application?.activity?.find(
      (a) => a.$?.['android:name'] === '.MainActivity'
    );

    if (mainActivity && mainActivity.$) {
      mainActivity.$['android:showWhenLocked'] = 'true';
      mainActivity.$['android:turnScreenOn'] = 'true';
      mainActivity.$['android:alwaysRetainTaskState'] = 'true';
    }

    return cfg;
  });
};
