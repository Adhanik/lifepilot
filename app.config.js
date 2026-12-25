// Development remains the installed bundle; production identity is an explicit release input.
module.exports = ({ config }) => {
  const variant = process.env.APP_VARIANT;
  if (!variant || variant === 'development') return config;
  if (!['staging','production'].includes(variant)) throw new Error('Unknown app release variant');
  const staging = variant === 'staging';
  if(staging && process.env.EXPO_PUBLIC_CLOUD_REGISTRATION==='public') throw new Error('Staging must remain invitation-only.');
  if(process.env.EXPO_PUBLIC_CLOUD_REGISTRATION && !['public','invite'].includes(process.env.EXPO_PUBLIC_CLOUD_REGISTRATION))throw new Error('Unknown cloud registration mode');
  const id = staging ? process.env.LIFEPILOT_STAGING_BUNDLE_ID : process.env.LIFEPILOT_PRODUCTION_BUNDLE_ID;
  const otherId = staging ? process.env.LIFEPILOT_PRODUCTION_BUNDLE_ID : process.env.LIFEPILOT_STAGING_BUNDLE_ID;
  if (!id || id === config.ios.bundleIdentifier || id === otherId || !/^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/.test(id)) {
    throw new Error('Set an approved distinct bundle ID for this release environment.');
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
  return { ...config, ...(staging ? {name: `${config.name} Staging`, scheme: `${config.scheme}-staging`} : {}), ios: { ...config.ios, bundleIdentifier: id, buildNumber: process.env.LIFEPILOT_BUILD_NUMBER || '1' } };
};
