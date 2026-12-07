// Dostosowuje wygenerowany projekt Androida (folder android/):
//  - numer i nazwa wersji (z package.json i numeru budowania),
//  - podpis wydania kluczem z sekretów GitHuba,
//  - ikonka powiadomień na pasku stanu,
//  - ikona aplikacji rysowana wektorowo (ostra w każdym rozmiarze, właściwa wielkość, ikony motywowe),
//  - uprawnienia do zapisu kopii w Dokumentach (Android 10 i starsze).
// Można uruchamiać wiele razy – zmiany nie dublują się.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const versionName = pkg.version;
const versionCode = parseInt(process.env.VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '1', 10);

const gradlePath = 'android/app/build.gradle';
if (!existsSync(gradlePath)) throw new Error('Brak android/app/build.gradle – najpierw „npx cap add android”.');
let g = readFileSync(gradlePath, 'utf8');

// wersja
g = g.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
g = g.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

// bez zaciemniania kodu – mniejsze ryzyko, że coś z wtyczek zniknie
g = g.replace(/minifyEnabled\s+true/, 'minifyEnabled false');

// podpis wydania (dane z zmiennych środowiskowych ustawianych przez GitHub Actions)
if (!g.includes('signingConfigs {')) {
  g = g.replace(/(\n\s*buildTypes\s*\{)/, `
    signingConfigs {
        release {
            if (System.getenv("KEYSTORE_PATH")) {
                storeFile = file(System.getenv("KEYSTORE_PATH"))
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEY_PASSWORD")
            }
        }
    }$1`);
  g = g.replace(/(release\s*\{\s*\n)(\s*minifyEnabled)/, `$1            if (System.getenv("KEYSTORE_PATH")) {
                signingConfig = signingConfigs.release
            }
$2`);
}
if (!g.includes('signingConfig = signingConfigs.release')) throw new Error('Nie udało się dodać podpisu do build.gradle.');
writeFileSync(gradlePath, g);

// ikonka powiadomień (biała, rysowana wektorowo – samochód pod dachem, jak ikona aplikacji)
const drawable = 'android/app/src/main/res/drawable';
mkdirSync(drawable, { recursive: true });
writeFileSync(`${drawable}/ic_stat_garaz.xml`, `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp"
    android:viewportWidth="24" android:viewportHeight="24">
    <path android:strokeColor="#FFFFFF" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round"
        android:fillColor="#00000000" android:pathData="M3,8.5L12,2.5L21,8.5"/>
    <group android:translateY="3">
        <path android:strokeColor="#FFFFFF" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round"
            android:fillColor="#00000000"
            android:pathData="M19,17h2c0.6,0 1,-0.4 1,-1v-3c0,-0.9 -0.7,-1.7 -1.5,-1.9C18.7,10.6 16,10 16,10s-1.3,-1.4 -2.2,-2.3c-0.5,-0.4 -1.1,-0.7 -1.8,-0.7H5c-0.6,0 -1.1,0.4 -1.4,0.9l-1.4,2.9A3.7,3.7 0,0 0,2 12v4c0,0.6 0.4,1 1,1h2M9,17h6M5,17a2,2 0,1 0,4 0a2,2 0,1 0,-4 0M15,17a2,2 0,1 0,4 0a2,2 0,1 0,-4 0"/>
    </group>
</vector>
`);

// Ikona aplikacji. Narzędzie @capacitor/assets robi warstwy ikony w rozmiarze 48 dp zamiast 108 dp
// i dokłada margines 16,7% – na telefonie ikona wychodzi mała i rozciągnięta (rozmyta).
// Tu rysujemy ją wektorowo: dach + samochód jak w favicon.svg (512 px) przeskalowane do płótna 108 dp,
// rysunek ok. 51 dp szerokości, mieści się w bezpiecznym kole 66 dp (żadna maska go nie przytnie).
const ICON_ART = (roof, car) => `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <group android:translateX="15.6" android:translateY="15.975" android:scaleX="0.15" android:scaleY="0.15">
        <path android:strokeColor="${roof}" android:strokeWidth="30" android:strokeLineCap="round" android:strokeLineJoin="round"
            android:fillColor="#00000000" android:pathData="M100,248L256,140L412,248"/>
        <group android:translateX="136" android:translateY="182" android:scaleX="10" android:scaleY="10">
            <path android:strokeColor="${car}" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round"
                android:fillColor="#00000000"
                android:pathData="M19,17h2c0.6,0 1,-0.4 1,-1v-3c0,-0.9 -0.7,-1.7 -1.5,-1.9C18.7,10.6 16,10 16,10s-1.3,-1.4 -2.2,-2.3c-0.5,-0.4 -1.1,-0.7 -1.8,-0.7H5c-0.6,0 -1.1,0.4 -1.4,0.9l-1.4,2.9A3.7,3.7 0,0 0,2 12v4c0,0.6 0.4,1 1,1h2M9,17h6M5,17a2,2 0,1 0,4 0a2,2 0,1 0,-4 0M15,17a2,2 0,1 0,4 0a2,2 0,1 0,-4 0"/>
        </group>
    </group>
</vector>
`;
const res = 'android/app/src/main/res';
writeFileSync(`${drawable}/ic_garaz_foreground.xml`, `<?xml version="1.0" encoding="utf-8"?>\n${ICON_ART('#E07A2E', '#F2F2F0')}`);
writeFileSync(`${drawable}/ic_garaz_monochrome.xml`, `<?xml version="1.0" encoding="utf-8"?>\n${ICON_ART('#FFFFFF', '#FFFFFF')}`);
mkdirSync(`${res}/values`, { recursive: true });
writeFileSync(`${res}/values/garaz_icon.xml`, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="garaz_icon_background">#2A2E33</color>
</resources>
`);
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/garaz_icon_background"/>
    <foreground android:drawable="@drawable/ic_garaz_foreground"/>
    <monochrome android:drawable="@drawable/ic_garaz_monochrome"/>
</adaptive-icon>
`;
mkdirSync(`${res}/mipmap-anydpi-v26`, { recursive: true });
writeFileSync(`${res}/mipmap-anydpi-v26/ic_launcher.xml`, adaptive);
writeFileSync(`${res}/mipmap-anydpi-v26/ic_launcher_round.xml`, adaptive);

// Kopia do Dokumentów: na Androidzie 10 i starszych potrzebne uprawnienie do pamięci
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let m = readFileSync(manifestPath, 'utf8');
if (!m.includes('WRITE_EXTERNAL_STORAGE')) {
  m = m.replace('<uses-permission android:name="android.permission.INTERNET" />', `<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />`);
}
if (!m.includes('requestLegacyExternalStorage')) {
  m = m.replace('<application', '<application\n        android:requestLegacyExternalStorage="true"');
}
if (!m.includes('WRITE_EXTERNAL_STORAGE') || !m.includes('requestLegacyExternalStorage')) throw new Error('Nie udało się dopisać uprawnień do AndroidManifest.xml.');
writeFileSync(manifestPath, m);

console.log(`Android: wersja ${versionName} (${versionCode}), podpis i ikonka powiadomień gotowe.`);
