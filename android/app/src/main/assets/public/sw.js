/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-fdf26176'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "87515044899b78a56d7aee92a601418c"
  }, {
    "url": "pwa-512x512.png",
    "revision": "53aa1c8b4ecc4db6ac336edae6338dc2"
  }, {
    "url": "pwa-192x192.png",
    "revision": "74f56d67e18a87b7b19d9619d43f1ade"
  }, {
    "url": "index.html",
    "revision": "af79fc4864689e4a106e41533e6ec636"
  }, {
    "url": "icon.svg",
    "revision": "4dffde3599d2a1f6938aa534b276e7ae"
  }, {
    "url": "favicon.png",
    "revision": "5a58dab23065ba608a472c1c42ae1d27"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "210c97c3b4cf05468ebb2648c4f59c88"
  }, {
    "url": "assets/wizard-chess-logo.png",
    "revision": null
  }, {
    "url": "assets/wizard-chess-emblem.png",
    "revision": null
  }, {
    "url": "assets/index-gbSP8QrH.js",
    "revision": null
  }, {
    "url": "assets/index-C_hywg36.css",
    "revision": null
  }, {
    "url": "assets/voices/rook_taunt_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/rook_fear_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/rook_beg_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/queen_taunt_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/queen_fear_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/queen_cheer_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/queen_beg_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/pawn_taunt_1.mp3",
    "revision": null
  }, {
    "url": "assets/voices/pawn_taunt_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/pawn_fear_1.mp3",
    "revision": null
  }, {
    "url": "assets/voices/pawn_fear_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/pawn_beg_1.mp3",
    "revision": null
  }, {
    "url": "assets/voices/pawn_beg_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/knight_taunt_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/knight_fear_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/knight_cheer_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/king_fear_0.mp3",
    "revision": null
  }, {
    "url": "assets/voices/king_cheer_0.mp3",
    "revision": null
  }, {
    "url": "assets/glb/rook_white.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/glb/queen_white.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/glb/pawn_white.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/glb/option8_cathedral.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/glb/knight_white.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/glb/king_white.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/glb/bishop_white.glb.gz.b64",
    "revision": null
  }, {
    "url": "assets/aistudio/image_8f0fb9d4.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_6d03b0d1.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "210c97c3b4cf05468ebb2648c4f59c88"
  }, {
    "url": "favicon.png",
    "revision": "5a58dab23065ba608a472c1c42ae1d27"
  }, {
    "url": "pwa-192x192.png",
    "revision": "74f56d67e18a87b7b19d9619d43f1ade"
  }, {
    "url": "pwa-512x512.png",
    "revision": "53aa1c8b4ecc4db6ac336edae6338dc2"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "87515044899b78a56d7aee92a601418c"
  }, {
    "url": "assets/wizard-chess-emblem.png",
    "revision": "53aa1c8b4ecc4db6ac336edae6338dc2"
  }, {
    "url": "assets/wizard-chess-logo.png",
    "revision": "2f087cf4e95e321417ad795c14067ddb"
  }, {
    "url": "manifest.webmanifest",
    "revision": "8d800b9431c96ae81e6b8e840faf8fc5"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^\/api\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "google-fonts-stylesheets",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-webfonts",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 31536000
    })]
  }), 'GET');

}));
