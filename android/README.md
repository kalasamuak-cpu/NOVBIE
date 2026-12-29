# NOVBIE — Android APK (TWA) Preparation Guide

Status saat ini: **Siap untuk dikemas (packaging-ready), tetapi file `.apk` BELUM dibuat.**
Lingkungan build ini tidak memiliki Java (JDK), Android SDK, Gradle, maupun Bubblewrap CLI sehingga binary APK yang ditandatangani tidak dapat dibuat di dalam container.

## Spesifikasi Paket Android
- **Application Name**: `NOVBIE`
- **Package ID**: `com.novbie.app`
- **Version Name**: `1.0.0`
- **Version Code**: `1`
- **Min SDK**: `24` (Android 7.0+)
- **Production URL**: `https://kalasamuak-cpu.github.io/NOVBIE/`
- **Web Manifest URL**: `https://kalasamuak-cpu.github.io/NOVBIE/manifest.webmanifest`
- **Theme / Background Color**: `#080D19`
- **Fallback Type**: `customtabs`

> **Catatan Keamanan:** Jangan pernah menyimpan file `.keystore`, `.jks`, `.p12`, `signing.properties`, `.apk`, atau `.aab` ke dalam repository Git. Semua ekstensi tersebut sudah ditambahkan ke `.gitignore`.

---

## Opsi A: Kemas APK Menggunakan PWABuilder (Termudah)
1. Push perubahan terbaru ke branch `main` di `kalasamuak-cpu/NOVBIE` dan tunggu workflow GitHub Pages (`Deploy NOVBIE to GitHub Pages`) selesai hijau.
2. Pastikan URL berikut bisa diakses publik:
   - `https://kalasamuak-cpu.github.io/NOVBIE/`
   - `https://kalasamuak-cpu.github.io/NOVBIE/manifest.webmanifest`
3. Buka [https://www.pwabuilder.com](https://www.pwabuilder.com) dan masukkan URL `https://kalasamuak-cpu.github.io/NOVBIE/`.
4. Pilih **Package for stores → Android → Generate Package**.
5. Isi opsi berikut:
   - Package ID: `com.novbie.app`
   - App name: `NOVBIE`
   - Launcher name: `NOVBIE`
   - App version: `1.0.0`
   - App version code: `1`
   - Host: `kalasamuak-cpu.github.io`
   - Start URL: `/NOVBIE/`
   - Theme color / Background color: `#080D19`
   - Fallback behavior: `Custom Tabs`
   - Signing key: Buat keystore baru (simpan file keystore dan password secara lokal di tempat aman, jangan di-commit).
6. Unduh ZIP hasil PWABuilder. Di dalamnya terdapat:
   - APK ter-sign untuk uji instalasi langsung
   - AAB ter-sign (jika suatu saat ingin unggah ke Google Play)
   - `assetlinks.json` berisi SHA-256 fingerprint asli dari signing key Anda.

---

## Opsi B: Kemas APK Menggunakan Bubblewrap CLI (Lokal dengan JDK 17 + Android SDK)
1. Instal Node.js LTS, JDK 17, dan Android SDK (Command Line Tools).
2. Instal Bubblewrap:
   ```bash
   npm install -g @bubblewrap/cli
   ```
3. Buat signing keystore di folder **luar repository** (mis. `~/novbie-keys/`):
   ```bash
   keytool -genkeypair -v \
     -keystore ~/novbie-keys/novbie-release-key.keystore \
     -alias novbie \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
4. Salin template `android/twa-manifest.template.json` menjadi `twa-manifest.json` di folder build lokal, sesuaikan `signingKey.path`, lalu jalankan:
   ```bash
   bubblewrap update
   bubblewrap build
   ```
5. Ambil SHA-256 fingerprint dari keystore:
   ```bash
   keytool -list -v \
     -keystore ~/novbie-keys/novbie-release-key.keystore \
     -alias novbie | grep SHA256
   ```

---

## Mengaktifkan Digital Asset Links (`assetlinks.json`)
Agar TWA tampil layar penuh tanpa address bar browser:
1. Ganti `REPLACE_WITH_RELEASE_CERT_SHA256_FINGERPRINT` pada `public/.well-known/assetlinks.json.template` dengan SHA-256 fingerprint asli Anda (format `AA:BB:CC:...`).
2. **Penting untuk GitHub Pages:** GitHub Pages melayani situs dari root domain `https://kalasamuak-cpu.github.io/`. Android memeriksa Digital Asset Links di:
   `https://kalasamuak-cpu.github.io/.well-known/assetlinks.json`
   *(Bukan di `/NOVBIE/.well-known/assetlinks.json`).*
   Oleh karena itu, buat/gunakan repository GitHub Pages root **`kalasamuak-cpu/kalasamuak-cpu.github.io`**, lalu tempatkan file `.well-known/assetlinks.json` (dan file kosong `.nojekyll` agar folder diawali titik tidak diabaikan Jekyll) di sana.
3. Simpan juga salinan di `public/.well-known/assetlinks.json` jika Anda nanti berpindah ke custom domain.

---

## Distribusi APK ke GitHub Releases
1. Hitung checksum file APK asli:
   ```bash
   sha256sum app-release-signed.apk
   ```
2. Buat Release baru di `https://github.com/kalasamuak-cpu/NOVBIE/releases` dengan tag `v1.0.0`.
3. Lampirkan `novbie-1.0.0.apk` (berikan nama yang jelas) dan cantumkan SHA-256 checksum pada catatan rilis agar pengguna dapat memverifikasi integritas unduhan.

---

## Batasan Web Push / Notifikasi di Paket Spark (Free)
- Tanpa Blaze/Cloud Functions, notifikasi **FCM push saat aplikasi benar-benar tertutup** tidak dapat dikirim dari server.
- Notifikasi real-time **di dalam aplikasi (toast + unread badge + tab Alerts)** dan **Browser Notification saat tab berjalan di latar belakang** tetap berfungsi normal selama sesi web/TWA terbuka.
