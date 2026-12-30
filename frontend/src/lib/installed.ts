"use client";

import { useSyncExternalStore } from "react";
import { isInstalled, isIos } from "./push";

const noSubscribe = () => () => {};

/** Opened from the Home Screen (not a browser tab). False while rendering on the server. */
export const useInstalledApp = () => useSyncExternalStore(noSubscribe, isInstalled, () => false);

/**
 * The installed app on an iPhone or iPad. It keeps its own storage, apart from Safari, so a link
 * from an email (which opens in Safari) can't finish a sign-in that started here.
 */
export const useInstalledOnIos = () => useSyncExternalStore(noSubscribe, () => isInstalled() && isIos(), () => false);
