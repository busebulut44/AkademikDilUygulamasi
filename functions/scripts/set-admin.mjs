
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { readFileSync } from "node:fs";

const serviceAccount = JSON.parse(
  readFileSync(
    new URL("../private/serviceAccountKey.json", import.meta.url),
    "utf8"
  )
);

const app = initializeApp({
  credential: cert(serviceAccount),
});

const auth = getAuth(app);

const ADMIN_EMAIL = "buseeeebulutttt@gmail.com";

async function setAdmin() {
  try {
    const user = await auth.getUserByEmail(ADMIN_EMAIL);

    const existingClaims = user.customClaims || {};

    await auth.setCustomUserClaims(user.uid, {
      ...existingClaims,
      admin: true,
    });

    const updatedUser = await auth.getUser(user.uid);

    if (updatedUser.customClaims?.admin !== true) {
      throw new Error("Yönetici yetkisi doğrulanamadı.");
    }

    console.log("Yönetici yetkisi başarıyla verildi.");
    console.log("E-posta:", updatedUser.email);
    console.log("UID:", updatedUser.uid);
    console.log("admin:", updatedUser.customClaims.admin);
  } catch (error) {
    console.error("Yetkilendirme hatası:", error);
    process.exitCode = 1;
  }
}

setAdmin();
