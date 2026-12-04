declare const __APP_RELEASE__: string;
declare const __APP_VERSION__: string;
declare const __APP_GIT_HASH__: string;

/** Weekly ISO CalVer cycle (e.g. "v2026.49") */
export const APP_RELEASE: string =
  typeof __APP_RELEASE__ !== 'undefined' ? __APP_RELEASE__ : 'dev';

/** Full build version string matching BoostBot style (e.g. "v2026.49-3-gd300c89") */
export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

/** Short git commit hash used to build the app (e.g. "d300c89") */
export const APP_GIT_HASH: string =
  typeof __APP_GIT_HASH__ !== 'undefined' ? __APP_GIT_HASH__ : '';
