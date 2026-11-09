# LifePilot

A calm, cross-platform personal life manager built with Expo, React Native, TypeScript, and Expo Router.

## Milestone 1

This release contains the five-screen application shell and shared visual design system. Task data is sample presentation content only; persistence, AI, accounts, synchronization, and notifications are intentionally not implemented yet.

## Run locally

```bash
npm install
npm start
```

Open the project in Expo Go on an iPhone connected to the same network as your Mac. If local discovery is blocked, run `npm start -- --tunnel`.

### Node certificate trust on this Mac

The local npm/Expo network requests need the macOS public root-certificate bundle. `npm start` supplies this bundle to Expo's Node process with `NODE_EXTRA_CA_CERTS`; it does not disable TLS verification or alter system trust settings. The bundle is stored in the ignored `.local/` directory.

To regenerate the public bundle without accessing private keys:

```bash
npm run certificates:setup
```

Use `npm run start:standard` instead if you do not need this local certificate workaround.

## Validate

```bash
npx tsc --noEmit
npx expo-doctor
```

See `LIFEPILOT_PLAN.md` for the approved architecture and development roadmap.
