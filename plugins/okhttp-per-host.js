// Teleport fps on a direct connection (live box 4/12, nous_msg:26ca27e6: "full fps"): Android's HTTP client sends at most 5 requests to one
// host, which held Captcha mode to 4 frame lanes (2-4 fps measured on the lab box). One shared dispatcher with 16 per host gives it 12 lanes.
// Set as the client factory: expo/fetch (the global fetch) and React Native's networking both take their client from OkHttpClientProvider.
const { withMainApplication } = require('expo/config-plugins');

const LINE = 'okhttp3.Dispatcher().apply { maxRequestsPerHost = 16 }.let { shared -> com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory { com.facebook.react.modules.network.OkHttpClientProvider.createClientBuilder(this).dispatcher(shared).build() } }';

module.exports = (config) => withMainApplication(config, (mod) => {
  const src = mod.modResults.contents;
  if (!src.includes(LINE)) {
    if (!src.includes('super.onCreate()')) throw new Error('okhttp-per-host: MainApplication has no super.onCreate()');
    mod.modResults.contents = src.replace('super.onCreate()', `super.onCreate()\n    ${LINE}`);
  }
  return mod;
});
