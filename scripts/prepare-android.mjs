import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const isCheckOnly = process.argv.includes('--check');

if (isCheckOnly) {
  const errors = [];
  const pkgPathCheck = path.join(root, 'package.json');
  const pluginTemplateCheck = path.join(root, 'scripts', 'android-plugin', 'MorphEnginesPlugin.java');
  if (!fs.existsSync(pkgPathCheck)) {
    errors.push('package.json missing');
  } else {
    try {
      const pkgCheck = JSON.parse(fs.readFileSync(pkgPathCheck, 'utf8'));
      if (!pkgCheck.version) errors.push('package.json version missing');
    } catch (e) {
      errors.push('package.json invalid JSON: ' + e.message);
    }
  }
  if (!fs.existsSync(pluginTemplateCheck)) {
    errors.push('scripts/android-plugin/MorphEnginesPlugin.java missing');
  } else {
    const pluginSrc = fs.readFileSync(pluginTemplateCheck, 'utf8');
    for (const reqSymbol of [
      '@CapacitorPlugin(name = "MorphEngines")',
      'downloadUrlToDisk',
      'cancelDiskDownload',
      'downloadHlsToMp4',
      'openMediaSnifferBrowser',
      'expandPlaylist',
      'handleOnDestroy',
    ]) {
      if (!pluginSrc.includes(reqSymbol)) {
        errors.push(`MorphEnginesPlugin.java missing required symbol: ${reqSymbol}`);
      }
    }
  }
  if (fs.existsSync(androidDir)) {
    const mPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
    if (fs.existsSync(mPath)) {
      const mText = fs.readFileSync(mPath, 'utf8');
      if (!mText.includes('FOREGROUND_SERVICE_DATA_SYNC')) {
        errors.push('AndroidManifest.xml missing FOREGROUND_SERVICE_DATA_SYNC');
      }
      if (!mText.includes('MorphDownloadService')) {
        errors.push('AndroidManifest.xml missing MorphDownloadService');
      }
      if (!mText.includes('android:largeHeap="true"')) {
        console.warn('prepare-android --check WARNING: AndroidManifest.xml missing android:largeHeap="true" (run prepare-android.mjs to sync).');
      }
      if (!mText.includes('android.intent.action.SEND')) {
        console.warn('prepare-android --check WARNING: AndroidManifest.xml missing ACTION_SEND share intent filter (run prepare-android.mjs to sync).');
      }
      if (!mText.includes('android.permission.CAMERA')) {
        console.warn('prepare-android --check WARNING: AndroidManifest.xml missing CAMERA permission (run prepare-android.mjs to sync).');
      }
      if (!mText.includes('android.intent.action.VIEW')) {
        console.warn('prepare-android --check WARNING: AndroidManifest.xml missing ACTION_VIEW intent filter (run prepare-android.mjs to sync).');
      }
    }
  }
  if (errors.length > 0) {
    console.error('prepare-android --check FAILED:\n - ' + errors.join('\n - '));
    process.exit(1);
  }
  console.log(
    fs.existsSync(androidDir)
      ? 'prepare-android --check OK (Android workspace + plugin template verified).'
      : 'prepare-android --check OK (android/ directory not present; plugin template & config verified).'
  );
  process.exit(0);
}

if (!fs.existsSync(androidDir)) {
  console.log('android/ directory not found; run "npx cap add android" first.');
  process.exit(0);
}

// 1. Write strict network_security_config.xml (HTTPS-only globally; cleartext permitted strictly for local dev loopback)
const resDirEarly = path.join(androidDir, 'app', 'src', 'main', 'res');
const xmlResDir = path.join(resDirEarly, 'xml');
if (fs.existsSync(resDirEarly)) {
  fs.mkdirSync(xmlResDir, {recursive: true});
  const networkSecXml = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
        <domain includeSubdomains="false">10.0.2.2</domain>
    </domain-config>
</network-security-config>
`;
  fs.writeFileSync(path.join(xmlResDir, 'network_security_config.xml'), networkSecXml, 'utf8');

  // Ensure FileProvider covers app-private external files, cache, internal files, and external storage
  // so in-app APK updates work reliably on Android 7 through Android 16 (Scoped Storage).
  const filePathsXml = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
    <external-files-path name="morph_external_files" path="." />
    <cache-path name="my_cache_images" path="." />
    <files-path name="morph_files" path="." />
</paths>
`;
  fs.writeFileSync(path.join(xmlResDir, 'file_paths.xml'), filePathsXml, 'utf8');
}

// 1b. Patch AndroidManifest.xml with hardened network/backup flags, extractNativeLibs (required for Python/yt-dlp .so), and scoped permissions
const enableSelfUpdateApk = process.env.MORPH_ENABLE_SELF_UPDATE_APK === 'true';
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  if (manifest.includes('android:usesCleartextTraffic=')) {
    manifest = manifest.replace(/android:usesCleartextTraffic="[^"]*"/g, 'android:usesCleartextTraffic="false"');
  } else {
    manifest = manifest.replace('<application', '<application android:usesCleartextTraffic="false"');
  }
  if (manifest.includes('android:networkSecurityConfig=')) {
    manifest = manifest.replace(
      /android:networkSecurityConfig="[^"]*"/g,
      'android:networkSecurityConfig="@xml/network_security_config"'
    );
  } else {
    manifest = manifest.replace(
      '<application',
      '<application android:networkSecurityConfig="@xml/network_security_config"'
    );
  }
  if (manifest.includes('android:allowBackup=')) {
    manifest = manifest.replace(/android:allowBackup="[^"]*"/g, 'android:allowBackup="false"');
  } else {
    manifest = manifest.replace('<application', '<application android:allowBackup="false"');
  }
  // Remove obsolete requestLegacyExternalStorage flag (no-op on API 30+ and red flag in Play audits)
  manifest = manifest.replace(/\s*android:requestLegacyExternalStorage="[^"]*"/g, '');

  if (manifest.includes('android:extractNativeLibs=')) {
    manifest = manifest.replace(/android:extractNativeLibs="[^"]*"/g, 'android:extractNativeLibs="true"');
  } else {
    manifest = manifest.replace('<application', '<application android:extractNativeLibs="true"');
  }
  if (manifest.includes('android:largeHeap=')) {
    manifest = manifest.replace(/android:largeHeap="[^"]*"/g, 'android:largeHeap="true"');
  } else {
    manifest = manifest.replace('<application', '<application android:largeHeap="true"');
  }
  if (manifest.includes('android:hardwareAccelerated=')) {
    manifest = manifest.replace(/android:hardwareAccelerated="[^"]*"/g, 'android:hardwareAccelerated="true"');
  } else {
    manifest = manifest.replace('<application', '<application android:hardwareAccelerated="true"');
  }

  const permissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  ];

  if (enableSelfUpdateApk) {
    permissions.push('<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />');
  } else {
    manifest = manifest.replace(
      /\s*<uses-permission\s+android:name="android\.permission\.REQUEST_INSTALL_PACKAGES"\s*\/>\s*/g,
      '\n'
    );
  }

  for (const perm of permissions) {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    if (nameMatch && !manifest.includes(nameMatch[1])) {
      manifest = manifest.replace('</manifest>', `    ${perm}\n</manifest>`);
    }
  }
  if (!manifest.includes('android.hardware.camera')) {
    manifest = manifest.replace(
      '</manifest>',
      '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>'
    );
  }

  if (!manifest.includes('.MorphDownloadService')) {
    const svcDecl =
      '        <service\n' +
      '            android:name=".MorphDownloadService"\n' +
      '            android:exported="false"\n' +
      '            android:foregroundServiceType="dataSync" />\n';
    manifest = manifest.replace('</application>', `${svcDecl}    </application>`);
  }

  if (!manifest.includes('android.intent.action.SEND')) {
    const shareFilters =
      '\n            <intent-filter>\n' +
      '                <action android:name="android.intent.action.SEND" />\n' +
      '                <category android:name="android.intent.category.DEFAULT" />\n' +
      '                <data android:mimeType="text/plain" />\n' +
      '            </intent-filter>\n' +
      '            <intent-filter>\n' +
      '                <action android:name="android.intent.action.SEND" />\n' +
      '                <category android:name="android.intent.category.DEFAULT" />\n' +
      '                <data android:mimeType="*/*" />\n' +
      '            </intent-filter>\n' +
      '            <intent-filter>\n' +
      '                <action android:name="android.intent.action.SEND_MULTIPLE" />\n' +
      '                <category android:name="android.intent.category.DEFAULT" />\n' +
      '                <data android:mimeType="*/*" />\n' +
      '            </intent-filter>';
    manifest = manifest.replace(
      /(<activity[^>]*android:name="[^"]*MainActivity"[^>]*>)/,
      `$1${shareFilters}`
    );
  }

  // [Roadmap 1.13] Add ACTION_VIEW Open-With intent filters for PDF, ZIP, .morphlock, images/media
  if (!manifest.includes('android.intent.action.VIEW')) {
    const viewFilters =
      '\n            <intent-filter>\n' +
      '                <action android:name="android.intent.action.VIEW" />\n' +
      '                <category android:name="android.intent.category.DEFAULT" />\n' +
      '                <category android:name="android.intent.category.BROWSABLE" />\n' +
      '                <data android:mimeType="application/pdf" />\n' +
      '                <data android:mimeType="application/zip" />\n' +
      '                <data android:mimeType="application/x-zip-compressed" />\n' +
      '                <data android:mimeType="application/octet-stream" />\n' +
      '                <data android:mimeType="image/*" />\n' +
      '                <data android:mimeType="video/*" />\n' +
      '                <data android:mimeType="audio/*" />\n' +
      '            </intent-filter>\n' +
      '            <intent-filter>\n' +
      '                <action android:name="android.intent.action.VIEW" />\n' +
      '                <category android:name="android.intent.category.DEFAULT" />\n' +
      '                <category android:name="android.intent.category.BROWSABLE" />\n' +
      '                <data android:scheme="content" android:host="*" android:pathPattern=".*\\\\.morphlock" />\n' +
      '                <data android:scheme="file" android:host="*" android:pathPattern=".*\\\\.morphlock" />\n' +
      '            </intent-filter>';
    manifest = manifest.replace(
      /(<activity[^>]*android:name="[^"]*MainActivity"[^>]*>)/,
      `$1${viewFilters}`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(
    `Patched hardened AndroidManifest.xml (cleartext=false, allowBackup=false, fgService=dataSync, shareTarget=enabled, selfUpdateApk=${enableSelfUpdateApk})`
  );
}

// 2. Patch root android/build.gradle to add Google Maven Central mirrors (prevents HTTP 429 rate limits) & JitPack (required for NewPipeExtractor)
const rootGradlePath = path.join(androidDir, 'build.gradle');
if (fs.existsSync(rootGradlePath)) {
  let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
  let rootGradleChanged = false;
  if (!rootGradle.includes('maven-central.storage-download.googleapis.com')) {
    rootGradle = rootGradle.replace(
      /mavenCentral\(\)/g,
      `maven { url 'https://maven-central.storage-download.googleapis.com/maven2' }\n        maven { url 'https://maven-central-eu.storage-download.googleapis.com/maven2' }\n        mavenCentral()`
    );
    rootGradleChanged = true;
  }
  if (!rootGradle.includes('jitpack.io')) {
    const repoMatch = /allprojects\s*\{\s*repositories\s*\{/.exec(rootGradle);
    if (repoMatch) {
      const openBraceIdx = repoMatch.index + repoMatch[0].length - 1;
      let depth = 0;
      let closeBraceIdx = -1;
      for (let i = openBraceIdx; i < rootGradle.length; i++) {
        if (rootGradle[i] === '{') depth++;
        else if (rootGradle[i] === '}') {
          depth--;
          if (depth === 0) {
            closeBraceIdx = i;
            break;
          }
        }
      }
      if (closeBraceIdx !== -1) {
        const before = rootGradle.slice(0, closeBraceIdx).replace(/[ \t]*$/, '');
        const trailingNewline = before.endsWith('\n') ? '' : '\n';
        rootGradle = `${before}${trailingNewline}        maven { url 'https://jitpack.io' }\n    ${rootGradle.slice(closeBraceIdx)}`;
        rootGradleChanged = true;
      }
    }
  }
  if (rootGradleChanged) {
    fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    console.log('Configured Google Maven Central mirrors and JitPack in android/build.gradle');
  }
}

// 3. Enforce app_name & title_activity_main = "Morph" (never "Morph Studio") in strings.xml
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const stringsPath = path.join(resDir, 'values', 'strings.xml');
if (fs.existsSync(stringsPath)) {
  let stringsXml = fs.readFileSync(stringsPath, 'utf8');
  stringsXml = stringsXml.replace(
    /<string name="app_name">[^<]*<\/string>/g,
    '<string name="app_name">Morph</string>'
  );
  stringsXml = stringsXml.replace(
    /<string name="title_activity_main">[^<]*<\/string>/g,
    '<string name="title_activity_main">Morph</string>'
  );
  fs.writeFileSync(stringsPath, stringsXml, 'utf8');
  console.log('Set Android app_name and title_activity_main to "Morph"');
}

// 4. Ensure adaptive icon background color (#0A1423) exists in values/colors.xml and ic_launcher_background.xml
const valuesDir = path.join(resDir, 'values');
if (fs.existsSync(valuesDir)) {
  const bgXmlPath = path.join(valuesDir, 'ic_launcher_background.xml');
  const colorsXmlPath = path.join(valuesDir, 'colors.xml');
  const bgXml = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0A1423</color>\n</resources>\n`;
  if (fs.existsSync(bgXmlPath)) {
    fs.writeFileSync(bgXmlPath, bgXml, 'utf8');
  } else if (fs.existsSync(colorsXmlPath)) {
    let colors = fs.readFileSync(colorsXmlPath, 'utf8');
    if (colors.includes('name="ic_launcher_background"')) {
      colors = colors.replace(
        /<color name="ic_launcher_background">[^<]*<\/color>/g,
        '<color name="ic_launcher_background">#0A1423</color>'
      );
    } else {
      colors = colors.replace('</resources>', '    <color name="ic_launcher_background">#0A1423</color>\n</resources>');
    }
    fs.writeFileSync(colorsXmlPath, colors, 'utf8');
  } else {
    fs.writeFileSync(bgXmlPath, bgXml, 'utf8');
  }
}

// 5. Apply official lowercase "m" Morph launcher icons (densities + adaptive foreground)
const androidIconsSrc = path.join(root, 'public', 'android-icons');
if (fs.existsSync(androidIconsSrc) && fs.existsSync(resDir)) {
  for (const dirName of [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
    'mipmap-anydpi-v26',
    'drawable-nodpi',
  ]) {
    const srcSub = path.join(androidIconsSrc, dirName);
    if (!fs.existsSync(srcSub)) continue;
    const dstSub = path.join(resDir, dirName);
    fs.mkdirSync(dstSub, {recursive: true});
    for (const file of fs.readdirSync(srcSub)) {
      fs.copyFileSync(path.join(srcSub, file), path.join(dstSub, file));
    }
    if (dirName.startsWith('mipmap-') && dirName !== 'mipmap-anydpi-v26') {
      const staleFg = path.join(dstSub, 'ic_launcher_foreground.png');
      if (fs.existsSync(staleFg)) {
        fs.rmSync(staleFg, {force: true});
      }
    }
  }
  for (const staleRel of [
    ['drawable-v24', 'ic_launcher_foreground.xml'],
    ['drawable', 'ic_launcher_foreground.xml'],
    ['drawable', 'ic_launcher_background.xml'],
  ]) {
    const staleFile = path.join(resDir, ...staleRel);
    if (fs.existsSync(staleFile)) {
      fs.rmSync(staleFile, {force: true});
    }
  }
  console.log('Applied official lowercase "m" Morph icons to Android mipmap & adaptive resources');
}

// 6. Sync Morph version + monotonic versionCode + permanent morph-release.p12 signing + native download engines
const pkgPath = path.join(root, 'package.json');
const gradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(pkgPath) && fs.existsSync(gradlePath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const ver = String(pkg.version || '1.1.25').split('-')[0];
  const [maj = 1, min = 1, pat = 25] = ver.split('.').map((n) => parseInt(n, 10) || 0);
  const runNum = parseInt(process.env.GITHUB_RUN_NUMBER || '0', 10);
  const semverCode = maj * 100000 + min * 1000 + pat * 10;
  // Strictly monotonic on every CI build so Android allows seamless in-place updates
  const versionCode = runNum > 0 ? Math.max(200000 + runNum, semverCode + runNum) : semverCode;

  // Load signing keystore ONLY from environment secret or explicit untracked local path (never committed in git)
  const keystoreDst = path.join(androidDir, 'app', 'morph-release.p12');
  const envKeystoreB64 = (process.env.MORPH_KEYSTORE_BASE64 || '').trim();
  const envKeystorePath = (process.env.MORPH_KEYSTORE_PATH || '').trim();
  if (envKeystoreB64) {
    fs.writeFileSync(keystoreDst, Buffer.from(envKeystoreB64, 'base64'));
    console.log('Wrote signing keystore from MORPH_KEYSTORE_BASE64 secret');
  } else if (envKeystorePath && fs.existsSync(envKeystorePath)) {
    fs.copyFileSync(envKeystorePath, keystoreDst);
    console.log('Copied signing keystore from MORPH_KEYSTORE_PATH');
  }

  const storePass = (process.env.MORPH_KEYSTORE_PASSWORD || '').trim();
  const keyAlias = (process.env.MORPH_KEY_ALIAS || '').trim();
  const keyPass = (process.env.MORPH_KEY_PASSWORD || storePass).trim();
  const requireSigning = process.env.MORPH_REQUIRE_SIGNING === 'true' || process.env.CI === 'true';
  const hasKeystore = fs.existsSync(keystoreDst) && Boolean(storePass) && Boolean(keyAlias) && Boolean(keyPass);

  if (requireSigning && !hasKeystore) {
    console.error(
      'ERROR: Release signing secrets are missing. Configure MORPH_KEYSTORE_BASE64, MORPH_KEYSTORE_PASSWORD, MORPH_KEY_ALIAS, and MORPH_KEY_PASSWORD in GitHub Secrets.'
    );
    process.exit(1);
  }

  let gradle = fs.readFileSync(gradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${ver}"`);

  // Filter native .so libraries to ARM 64-bit & 32-bit Android devices (excludes ~40 MB of unused desktop x86 emulator binaries)
  if (!gradle.includes('abiFilters')) {
    gradle = gradle.replace(
      /(versionName\s+"[^"]+")/,
      `$1\n        ndk {\n            abiFilters "arm64-v8a", "armeabi-v7a"\n        }`
    );
  }

  // Inject NIO coreLibraryDesugaring + legacy jniLibs packaging + META-INF conflict excludes
  if (!gradle.includes('coreLibraryDesugaringEnabled')) {
    const androidExtras = `    compileOptions {
        coreLibraryDesugaringEnabled true
    }
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
        resources {
            excludes += [
                '/META-INF/{AL2.0,LGPL2.1}',
                'META-INF/DEPENDENCIES',
                'META-INF/INDEX.LIST',
                'META-INF/LICENSE*',
                'META-INF/NOTICE*'
            ]
        }
    }
`;
    gradle = gradle.replace(/(\s*buildTypes\s*\{)/, `\n${androidExtras}$1`);
  }

  // Inject permanent signingConfigs independently so incremental runs always define morphRelease before referencing it
  const escapeGroovyString = (s) =>
    String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$');

  if (hasKeystore && !/signingConfigs\s*\{[\s\S]*?\bmorphRelease\s*\{/.test(gradle)) {
    const signingBlock = `    signingConfigs {
        morphRelease {
            storeFile file("morph-release.p12")
            storePassword "${escapeGroovyString(storePass)}"
            keyAlias "${escapeGroovyString(keyAlias)}"
            keyPassword "${escapeGroovyString(keyPass)}"
            storeType "PKCS12"
            enableV1Signing true
            enableV2Signing true
        }
    }
`;
    gradle = gradle.replace(/(\s*buildTypes\s*\{)/, `\n${signingBlock}$1`);
  }

  // Attach morphRelease permanent signature to both release and debug buildTypes so every APK shares the exact same certificate
  if (hasKeystore && !gradle.includes('signingConfigs.morphRelease')) {
    gradle = gradle.replace(
      /buildTypes\s*\{\s*release\s*\{/,
      `buildTypes {\n        debug {\n            signingConfig signingConfigs.morphRelease\n        }\n        release {\n            signingConfig signingConfigs.morphRelease`
    );
  }

  // Inject native download & FFmpeg engine dependencies inside dependencies { ... }
  if (!gradle.includes('youtubedl-android:library')) {
    const engineDeps = `    coreLibraryDesugaring "com.android.tools:desugar_jdk_libs_nio:2.1.5"
    compileOnly "com.google.code.findbugs:jsr305:3.0.2"
    implementation "io.github.junkfood02.youtubedl-android:library:0.18.1"
    implementation "io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1"
    implementation "com.github.teamnewpipe:NewPipeExtractor:v0.27.1"
`;
    gradle = gradle.replace(/dependencies\s*\{\s*\n/, `dependencies {\n${engineDeps}`);
  } else if (!gradle.includes('youtubedl-android:ffmpeg')) {
    gradle = gradle.replace(
      /implementation\s+"io\.github\.junkfood02\.youtubedl-android:library:[^"]+"/,
      (m) => `${m}\n    implementation "io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1"`
    );
  }

  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(
    `Synced Android app version: ${ver} (versionCode ${versionCode}, permanentSigned=${hasKeystore}) + native download engines`
  );
}

// 7. Install MorphEnginesPlugin.java and register it in MainActivity.java before super.onCreate(...)
function findFileRecursive(dir, targetName) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, targetName);
      if (found) return found;
    } else if (entry.name === targetName) {
      return full;
    }
  }
  return null;
}

const javaSrcRoot = path.join(androidDir, 'app', 'src', 'main', 'java');
const pluginTemplatePath = path.join(root, 'scripts', 'android-plugin', 'MorphEnginesPlugin.java');
const mainActivityPath = findFileRecursive(javaSrcRoot, 'MainActivity.java');

if (mainActivityPath && fs.existsSync(pluginTemplatePath)) {
  const mainActivityContent = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = mainActivityContent.match(/^\s*package\s+([a-zA-Z0-9_.]+)\s*;/m);
  const appPkg = pkgMatch ? pkgMatch[1] : 'com.morphstudio.app';
  const pkgDir = path.dirname(mainActivityPath);

  // Write MorphEnginesPlugin.java with matching package declaration
  let pluginSrc = fs.readFileSync(pluginTemplatePath, 'utf8');
  pluginSrc = pluginSrc.replace(/^\s*package\s+[a-zA-Z0-9_.]+\s*;/m, `package ${appPkg};`);
  fs.writeFileSync(path.join(pkgDir, 'MorphEnginesPlugin.java'), pluginSrc, 'utf8');

  // Write MorphDownloadService.java for background/screen-off foreground downloads
  // [Roadmap 1.8 & 3C] Tracks remaining active jobs, unique completion IDs, live speed/ETA, Open & Share actions
  const downloadSvcSrc = `package ${appPkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.concurrent.atomic.AtomicInteger;

public class MorphDownloadService extends Service {
    public static final String ACTION_START = "com.morphstudio.app.START_DOWNLOAD";
    public static final String ACTION_PROGRESS = "com.morphstudio.app.PROGRESS_DOWNLOAD";
    public static final String ACTION_COMPLETE = "com.morphstudio.app.COMPLETE_DOWNLOAD";
    public static final String ACTION_CANCEL = "com.morphstudio.app.CANCEL_DOWNLOAD";
    public static final String ACTION_STOP = "com.morphstudio.app.STOP_DOWNLOAD";
    private static final String CHANNEL_ID = "morph_downloads";
    private static final String COMPLETE_CHANNEL_ID = "morph_downloads_done";
    private static final int NOTIF_ID = 7401;
    private static final AtomicInteger COMPLETE_NOTIF_SEQ = new AtomicInteger(7420);
    private static final int REQ_OPEN_APP = 7410;
    private static final int REQ_CANCEL_DL = 7411;

    private boolean isForegroundRunning = false;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null && intent.getAction() != null ? intent.getAction() : ACTION_START;

        if (ACTION_CANCEL.equals(action)) {
            try {
                MorphEnginesPlugin.cancelAllActiveJobs();
            } catch (Throwable ignored) {
            }
            stopForegroundCompat();
            try {
                stopSelf();
            } catch (Throwable ignored) {
            }
            return START_NOT_STICKY;
        }

        if (ACTION_COMPLETE.equals(action)) {
            String doneName = intent != null ? intent.getStringExtra("label") : null;
            String completeTitle = intent != null ? intent.getStringExtra("completeTitle") : null;
            String filePath = intent != null ? intent.getStringExtra("filePath") : null;
            String mimeType = intent != null ? intent.getStringExtra("mimeType") : null;
            int remaining = intent != null ? intent.getIntExtra("remaining", 0) : 0;
            postCompletionNotification(doneName, filePath, mimeType, completeTitle);
            // [Roadmap 1.8] Only stop foreground service when no other parallel downloads/jobs remain active
            if (remaining <= 0) {
                stopForegroundCompat();
                try {
                    stopSelf();
                } catch (Throwable ignored) {
                }
            }
            return START_NOT_STICKY;
        }

        if (ACTION_STOP.equals(action)) {
            stopForegroundCompat();
            try {
                stopSelf();
            } catch (Throwable ignored) {
            }
            return START_NOT_STICKY;
        }

        String rawTitle = intent != null ? intent.getStringExtra("title") : null;
        String rawLabel = intent != null ? intent.getStringExtra("label") : null;
        String label = (rawLabel != null && !rawLabel.trim().isEmpty())
            ? rawLabel.trim()
            : "Medya işleniyor…";
        int progress = intent != null ? intent.getIntExtra("progress", -1) : -1;
        String speedText = intent != null ? intent.getStringExtra("speedText") : null;
        String etaText = intent != null ? intent.getStringExtra("etaText") : null;
        int activeCount = intent != null ? intent.getIntExtra("activeCount", 1) : 1;

        try {
            ensureChannels();
            Notification notif = buildOngoingNotification(rawTitle, label, progress, speedText, etaText, activeCount);
            if (!isForegroundRunning || ACTION_START.equals(action)) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                } else {
                    startForeground(NOTIF_ID, notif);
                }
                isForegroundRunning = true;
            } else {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.notify(NOTIF_ID, notif);
                }
            }
        } catch (Throwable ignored) {
            if (ACTION_START.equals(action)) {
                try {
                    stopSelf();
                } catch (Throwable ignored2) {
                }
            }
            return START_NOT_STICKY;
        }

        return START_NOT_STICKY;
    }

    private PendingIntent buildOpenAppIntent() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(this, REQ_OPEN_APP, openIntent, piFlags);
    }

    private PendingIntent buildCancelIntent() {
        Intent cancelIntent = new Intent(this, MorphDownloadService.class);
        cancelIntent.setAction(ACTION_CANCEL);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(this, REQ_CANCEL_DL, cancelIntent, piFlags);
    }

    private Uri resolveShareableUri(String filePath) {
        if (filePath == null || filePath.trim().isEmpty()) return null;
        try {
            File f = new File(filePath.trim());
            if (!f.exists() || !f.isFile()) return null;
            return FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", f);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private Notification buildOngoingNotification(String customTitle, String label, int progress, String speedText, String etaText, int activeCount) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        StringBuilder sb = new StringBuilder();
        if (progress >= 0 && progress <= 100) {
            sb.append("%").append(progress);
        }
        if (speedText != null && !speedText.trim().isEmpty()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(speedText.trim());
        }
        if (etaText != null && !etaText.trim().isEmpty()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(etaText.trim());
        }
        if (sb.length() > 0) sb.append(" · ");
        sb.append(label);
        String baseTitle = (customTitle != null && !customTitle.trim().isEmpty())
            ? customTitle.trim()
            : "Morph İndiriliyor";
        String title = activeCount > 1
            ? (baseTitle + " (" + activeCount + " görev)")
            : baseTitle;
        builder
            .setContentTitle(title)
            .setContentText(sb.toString())
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentIntent(buildOpenAppIntent())
            .setOngoing(true)
            .setOnlyAlertOnce(true);
        if (progress >= 0 && progress <= 100) {
            builder.setProgress(100, progress, false);
        } else {
            builder.setProgress(100, 0, true);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Notification.Action cancelAction = new Notification.Action.Builder(
                android.R.drawable.ic_menu_close_clear_cancel,
                "İptal",
                buildCancelIntent()
            ).build();
            builder.addAction(cancelAction);
        } else {
            builder.addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "İptal",
                buildCancelIntent()
            );
        }
        return builder.build();
    }

    private void postCompletionNotification(String fileName, String filePath, String mimeType, String customCompleteTitle) {
        try {
            ensureChannels();
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            int notifId = COMPLETE_NOTIF_SEQ.incrementAndGet();
            String text = (fileName != null && !fileName.trim().isEmpty())
                ? fileName.trim()
                : "Dosya Download/Morph klasörüne kaydedildi";
            String doneTitle = (customCompleteTitle != null && !customCompleteTitle.trim().isEmpty())
                ? customCompleteTitle.trim()
                : "İndirme tamamlandı";
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "*/*";
            Uri fileUri = resolveShareableUri(filePath);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }

            PendingIntent contentPi = buildOpenAppIntent();
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, COMPLETE_CHANNEL_ID)
                : new Notification.Builder(this);

            if (fileUri != null) {
                Intent openFileIntent = new Intent(Intent.ACTION_VIEW);
                openFileIntent.setDataAndType(fileUri, safeMime);
                openFileIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent openPi = PendingIntent.getActivity(this, notifId * 2, openFileIntent, piFlags);
                contentPi = openPi;

                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType(safeMime);
                shareIntent.putExtra(Intent.EXTRA_STREAM, fileUri);
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(shareIntent, "Paylaş");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent sharePi = PendingIntent.getActivity(this, notifId * 2 + 1, chooser, piFlags);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    builder.addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_menu_view,
                        "Aç",
                        openPi
                    ).build());
                    builder.addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_menu_share,
                        "Paylaş",
                        sharePi
                    ).build());
                } else {
                    builder.addAction(android.R.drawable.ic_menu_view, "Aç", openPi);
                    builder.addAction(android.R.drawable.ic_menu_share, "Paylaş", sharePi);
                }
            }

            builder
                .setContentTitle(doneTitle)
                .setContentText(text)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentIntent(contentPi)
                .setAutoCancel(true)
                .setOngoing(false);
            nm.notify(notifId, builder.build());
        } catch (Throwable ignored) {
        }
    }

    private void stopForegroundCompat() {
        isForegroundRunning = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Throwable ignored) {
        }
    }

    private void ensureChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                    NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "Morph İndirmeleri",
                        NotificationManager.IMPORTANCE_LOW
                    );
                    ch.setDescription("Arka plan medya ve video indirme durumu");
                    nm.createNotificationChannel(ch);
                }
                if (nm.getNotificationChannel(COMPLETE_CHANNEL_ID) == null) {
                    NotificationChannel doneCh = new NotificationChannel(
                        COMPLETE_CHANNEL_ID,
                        "Tamamlanan İndirmeler",
                        NotificationManager.IMPORTANCE_DEFAULT
                    );
                    doneCh.setDescription("Tamamlanan medya indirme bildirimleri");
                    nm.createNotificationChannel(doneCh);
                }
            }
        }
    }

    @Override
    public void onDestroy() {
        stopForegroundCompat();
        super.onDestroy();
    }
}
`;
  fs.writeFileSync(path.join(pkgDir, 'MorphDownloadService.java'), downloadSvcSrc, 'utf8');

  // Write ProGuard keep rules for release builds
  const proguardRulesPath = path.join(androidDir, 'app', 'proguard-rules.pro');
  const proguardContent = `# Morph Release Keep Rules
-keep class ${appPkg}.MorphEnginesPlugin { *; }
-keep class ${appPkg}.MorphDownloadService { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class org.schabi.newpipe.** { *; }
-dontwarn org.schabi.newpipe.**
-keep class com.yausername.youtubedl_android.** { *; }
-dontwarn com.yausername.youtubedl_android.**
-keep class com.yausername.ffmpeg.** { *; }
-dontwarn com.yausername.ffmpeg.**
`;
  fs.writeFileSync(proguardRulesPath, proguardContent, 'utf8');

  // Patch MainActivity.java to register MorphEnginesPlugin, enable COOP/COEP for @ffmpeg/core-mt, WebChromeClient camera bridge, disable native scrollbars, configure transient immersive bars, and forward hardware Back to SPA
  if (
    !mainActivityContent.includes('MorphEnginesPlugin') ||
    !mainActivityContent.includes('setVerticalScrollBarEnabled') ||
    !mainActivityContent.includes('morphNativeBack') ||
    !mainActivityContent.includes('this.bridge.setWebViewClient') ||
    !mainActivityContent.includes('setMediaPlaybackRequiresUserGesture') ||
    !mainActivityContent.includes('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE') ||
    !mainActivityContent.includes('onPermissionRequest') ||
    !mainActivityContent.includes('morphNativeResume')
  ) {
    const updatedMain = `package ${appPkg};

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends BridgeActivity {
    private static final int REQ_WEBVIEW_MEDIA_PERMS = 7421;
    private PermissionRequest pendingWebPermissionRequest = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MorphEnginesPlugin.class);
        super.onCreate(savedInstanceState);
        WindowInsetsControllerCompat insetsCtrl = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insetsCtrl != null) {
            insetsCtrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            wv.setVerticalScrollBarEnabled(false);
            wv.setHorizontalScrollBarEnabled(false);
            wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
            if (wv.getSettings() != null) {
                wv.getSettings().setMediaPlaybackRequiresUserGesture(false);
                wv.getSettings().setSupportZoom(false);
                wv.getSettings().setBuiltInZoomControls(false);
                wv.getSettings().setDisplayZoomControls(false);
                wv.getSettings().setMinimumFontSize(1);
                wv.getSettings().setMinimumLogicalFontSize(1);
                wv.getSettings().setTextZoom(100);
                wv.getSettings().setLayoutAlgorithm(android.webkit.WebSettings.LayoutAlgorithm.NORMAL);
            }
            wv.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    if (request == null) return;
                    runOnUiThread(() -> {
                        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
                            return;
                        }
                        String[] resources = request.getResources();
                        List<String> neededAndroidPerms = new ArrayList<>();
                        if (resources != null) {
                            for (String res : resources) {
                                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                                        != PackageManager.PERMISSION_GRANTED) {
                                        neededAndroidPerms.add(Manifest.permission.CAMERA);
                                    }
                                } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                                        != PackageManager.PERMISSION_GRANTED) {
                                        neededAndroidPerms.add(Manifest.permission.RECORD_AUDIO);
                                    }
                                }
                            }
                        }
                        if (neededAndroidPerms.isEmpty()) {
                            try {
                                request.grant(resources != null ? resources : new String[0]);
                            } catch (Throwable ignored) {
                            }
                            return;
                        }
                        if (pendingWebPermissionRequest != null) {
                            try {
                                pendingWebPermissionRequest.deny();
                            } catch (Throwable ignored) {
                            }
                        }
                        pendingWebPermissionRequest = request;
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            neededAndroidPerms.toArray(new String[0]),
                            REQ_WEBVIEW_MEDIA_PERMS
                        );
                    });
                }

                @Override
                public void onPermissionRequestCanceled(PermissionRequest request) {
                    if (pendingWebPermissionRequest == request) {
                        pendingWebPermissionRequest = null;
                    }
                    super.onPermissionRequestCanceled(request);
                }
            });
            BridgeWebViewClient isolatedClient = new BridgeWebViewClient(this.bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    WebResourceResponse resp = super.shouldInterceptRequest(view, request);
                    if (resp != null && request != null && request.getUrl() != null) {
                        String host = request.getUrl().getHost();
                        if ("localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host)) {
                            Map<String, String> headers = new HashMap<>();
                            if (resp.getResponseHeaders() != null) {
                                headers.putAll(resp.getResponseHeaders());
                            }
                            headers.put("Cross-Origin-Opener-Policy", "same-origin");
                            headers.put("Cross-Origin-Embedder-Policy", "credentialless");
                            headers.put("Cross-Origin-Resource-Policy", "cross-origin");
                            resp.setResponseHeaders(headers);
                        }
                    }
                    return resp;
                }
            };
            this.bridge.setWebViewClient(isolatedClient);
            String serverUrl = this.bridge.getServerUrl();
            if (serverUrl != null && !serverUrl.isEmpty()) {
                wv.stopLoading();
                wv.loadUrl(serverUrl);
            }
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge != null && bridge.getWebView() != null) {
                    bridge.getWebView().evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('morphNativeBack'))",
                        null
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    private void refreshWebViewSurfaceAndInsets() {
        try {
            View decor = getWindow() != null ? getWindow().getDecorView() : null;
            if (decor != null) {
                WindowInsetsControllerCompat insetsCtrl = WindowCompat.getInsetsController(getWindow(), decor);
                if (insetsCtrl != null) {
                    insetsCtrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                }
                decor.requestApplyInsets();
            }
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView wv = this.bridge.getWebView();
                wv.post(() -> {
                    try {
                        wv.requestLayout();
                        wv.invalidate();
                        wv.postInvalidateOnAnimation();
                        wv.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('morphNativeResume'))",
                            null
                        );
                    } catch (Throwable ignored) {
                    }
                });
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        refreshWebViewSurfaceAndInsets();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            refreshWebViewSurfaceAndInsets();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_WEBVIEW_MEDIA_PERMS && pendingWebPermissionRequest != null) {
            final PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;
            boolean allGranted = grantResults.length > 0;
            for (int r : grantResults) {
                if (r != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
            try {
                if (allGranted) {
                    req.grant(req.getResources());
                } else {
                    req.deny();
                }
            } catch (Throwable ignored) {
            }
        }
    }
}
`;
    fs.writeFileSync(mainActivityPath, updatedMain, 'utf8');
  }
  console.log(`Installed and registered MorphEnginesPlugin + MorphDownloadService + ProGuard rules in ${appPkg}`);
}

const publicDir = path.join(root, 'public');
if (fs.existsSync(publicDir) && fs.existsSync(resDir)) {
  const outerFg = path.join(publicDir, 'ic_launcher_foreground.png');
  if (fs.existsSync(outerFg)) {
    const drawableNodpi = path.join(resDir, 'drawable-nodpi');
    fs.mkdirSync(drawableNodpi, {recursive: true});
    fs.copyFileSync(outerFg, path.join(drawableNodpi, 'ic_launcher_foreground.png'));
  }
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    const mipmapDir = path.join(resDir, `mipmap-${density}`);
    fs.mkdirSync(mipmapDir, {recursive: true});
    const srcLauncher = path.join(publicDir, `ic_launcher_${density}.png`);
    const srcRound = path.join(publicDir, `ic_launcher_round_${density}.png`);
    if (fs.existsSync(srcLauncher)) {
      fs.copyFileSync(srcLauncher, path.join(mipmapDir, 'ic_launcher.png'));
    }
    if (fs.existsSync(srcRound)) {
      fs.copyFileSync(srcRound, path.join(mipmapDir, 'ic_launcher_round.png'));
    }
  }
  console.log('Applied exact Morph outer launcher icons from public/');
}
