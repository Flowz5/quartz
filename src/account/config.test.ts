import { expect, test } from "vitest";
import { firebaseConfigFromEnv } from "./config";

const ENV = {
  VITE_FIREBASE_API_KEY: "key",
  VITE_FIREBASE_AUTH_DOMAIN: "quartz.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "quartz",
  VITE_FIREBASE_APP_ID: "1:2:web:3",
};

test("config complète", () => {
  expect(firebaseConfigFromEnv(ENV)).toEqual({
    apiKey: "key",
    authDomain: "quartz.firebaseapp.com",
    projectId: "quartz",
    appId: "1:2:web:3",
  });
});

test("clé manquante ou vide → null", () => {
  expect(firebaseConfigFromEnv({ ...ENV, VITE_FIREBASE_APP_ID: undefined })).toBeNull();
  expect(firebaseConfigFromEnv({ ...ENV, VITE_FIREBASE_API_KEY: "" })).toBeNull();
  expect(firebaseConfigFromEnv({})).toBeNull();
});
