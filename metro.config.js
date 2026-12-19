const { getDefaultConfig } = require('expo/metro-config');
const { withNativewind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Treat .cjs modules (e.g. Firebase & nanoid) as JavaScript source, never static assets
config.resolver.assetExts = config.resolver.assetExts.filter((ext) => ext !== 'cjs');
if (!config.resolver.sourceExts.includes('cjs')) {
  config.resolver.sourceExts.push('cjs');
}

module.exports = withNativewind(config);
