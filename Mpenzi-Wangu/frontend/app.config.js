// Extends app.json.
// On EAS builds, google-services.json comes from the EAS secret file (GOOGLE_SERVICES_JSON),
// so the file does not need to be committed to git.
const appJson = require('./app.json');

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON || config.android.googleServicesFile,
  },
});
