// Android draws the map with Leaflet in a WebView (StationMap.android.tsx), so react-native-maps
// (and the Google Maps SDK it pulls in, which needs a billing-enabled API key) is left out of
// the Android build. iOS still uses it with Apple Maps, which needs no key.
module.exports = {
  dependencies: {
    'react-native-maps': {
      platforms: { android: null },
    },
  },
};
