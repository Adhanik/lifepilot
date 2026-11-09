# LifePilot

A calm, cross-platform personal life manager built with Expo, React Native, TypeScript, and Expo Router.

## Milestone 1

This release contains the five-screen application shell and shared visual design system. Task data is sample presentation content only; persistence, AI, accounts, synchronization, and notifications are intentionally not implemented yet.

## Run locally

```bash
npm install
npm start
```

Open the project in Expo Go on an iPhone connected to the same network as your Mac. If local discovery is blocked, run `npx expo start --tunnel`.

## Validate

```bash
npx tsc --noEmit
npx expo-doctor
```

See `LIFEPILOT_PLAN.md` for the approved architecture and development roadmap.
