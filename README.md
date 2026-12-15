# Nous

Nous is the Android client (Expo / React Native) of [SpaceApp](https://github.com/oll4com/spaceapp)'s Nous: the operator's inbox of decisions, needs-you cards, plans, appointments, quotas and live voice for a self-hosted SpaceApp server. It pairs with a SpaceApp instance and talks only to that server.

## Build

1. Build SpaceApp's contracts and copy them in:

   ```bash
   git clone https://github.com/oll4com/spaceapp && (cd spaceapp && npm ci && npm run build -w @space/contracts)
   node scripts/sync-contracts.mjs ../spaceapp/packages/contracts
   ```

2. Run the self-checks and the app:

   ```bash
   npm run check
   npx expo start
   ```

## License

MIT, see [LICENSE](LICENSE).
