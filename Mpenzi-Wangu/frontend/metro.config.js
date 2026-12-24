const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Firebase 10.x resolves @firebase/app and @firebase/component differently for
// `require()` vs `import` through their "exports" maps: @firebase/auth's React
// Native build is CommonJS (dist/rn/index.js) and `require()`s them, while our
// app's ESM `import`s resolve them to their ESM browser builds. That produces
// two copies of @firebase/component with independent registries, so
// initializeAuth() throws "Component auth has not been registered yet" at
// startup.
//
// For @firebase/* only, disable package-exports resolution so Metro falls back
// to mainFields uniformly and every Firebase module shares one build and one
// component registry. Everything else (react-native, expo, …) keeps normal
// exports resolution, so react-native's own subpath exports still work.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.startsWith('@firebase/')) {
    return context.resolveRequest(
      { ...context, unstable_enablePackageExports: false },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
