// Development remains the installed bundle; production identity is an explicit release input.
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'production') return config;
  const id = process.env.LIFEPILOT_PRODUCTION_BUNDLE_ID;
  if (!id || id === config.ios.bundleIdentifier || !/^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/.test(id)) {
    throw new Error('Set an approved distinct LIFEPILOT_PRODUCTION_BUNDLE_ID before a production build.');
  }
  const endpoint = process.env.EXPO_PUBLIC_AI_GATEWAY_URL;
  if (!endpoint || new URL(endpoint).protocol !== 'https:') {
    throw new Error('Production requires the approved HTTPS AI gateway URL. Never use a LAN gateway.');
  }
  const authUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const authKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!authUrl || new URL(authUrl).protocol !== 'https:' || !authKey?.startsWith('sb_publishable_')) {
    throw new Error('Production cloud access requires an HTTPS Supabase URL and publishable key, never a service-role/secret key.');
  }
  return { ...config, ios: { ...config.ios, bundleIdentifier: id, buildNumber: process.env.LIFEPILOT_BUILD_NUMBER || '1' } };
};
