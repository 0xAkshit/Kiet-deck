import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const buildGradlePath = path.join(__dirname, '..', 'android', 'app', 'build.gradle');

if (!fs.existsSync(buildGradlePath)) {
  console.error('Missing android/app/build.gradle — run expo prebuild first.');
  process.exit(1);
}

let content = fs.readFileSync(buildGradlePath, 'utf8');

const releaseSigningBlock = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            def ksPath = System.getenv("KEYSTORE_FILE") ?: "release.keystore"
            def ksFile = file(ksPath)
            if (ksFile.exists()) {
                storeFile ksFile
                storePassword System.getenv("KEYSTORE_PASSWORD") ?: "kietdeck123"
                keyAlias System.getenv("KEY_ALIAS") ?: "kietdeck"
                keyPassword System.getenv("KEY_PASSWORD") ?: "kietdeck123"
            }
        }
    }`;

content = content.replace(
  /    signingConfigs \{\s*debug \{\s*storeFile file\('debug\.keystore'\)\s*storePassword 'android'\s*keyAlias 'androiddebugkey'\s*keyPassword 'android'\s*\}\s*\}/m,
  releaseSigningBlock
);

content = content.replace(
  /(buildTypes\s*\{[\s\S]*?\n\s*release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
  '$1signingConfig (signingConfigs.release.storeFile != null ? signingConfigs.release : signingConfigs.debug)'
);

fs.writeFileSync(buildGradlePath, content, 'utf8');
console.log('Configured release signing in android/app/build.gradle');
