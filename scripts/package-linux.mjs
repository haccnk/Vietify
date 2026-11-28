import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const rootDir = process.cwd();
const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const electronPkg = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'node_modules', 'electron', 'package.json'), 'utf8')
);

const appVersion = rootPkg.version || '1.0.0';
const electronVersion = electronPkg.version;
const folderPrefix = 'Vietify-linux-x64/';
const outDir = path.join(rootDir, 'release');
const outTarGz = path.join(outDir, `Vietify-v${appVersion}-linux-x64.tar.gz`);
const ytDlpCachePath = path.join(rootDir, 'resources', 'bin', 'yt-dlp_linux');

function parseZipCentralDirectory(zipBuffer) {
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid zip archive: EOCD signature not found');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entries = [];
  let cursor = centralDirOffset;

  for (let idx = 0; idx < totalEntries; idx++) {
    const sig = zipBuffer.readUInt32LE(cursor);
    if (sig !== 0x02014b50) {
      throw new Error(`Invalid central directory header at offset ${cursor}`);
    }
    const method = zipBuffer.readUInt16LE(cursor + 10);
    const modTime = zipBuffer.readUInt16LE(cursor + 12);
    const modDate = zipBuffer.readUInt16LE(cursor + 14);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const extAttrs = zipBuffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
    const name = zipBuffer.toString('utf8', cursor + 46, cursor + 46 + fileNameLen);

    const localSig = zipBuffer.readUInt32LE(localHeaderOffset);
    if (localSig !== 0x04034b50) {
      throw new Error(`Invalid local file header for ${name}`);
    }
    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    let data = Buffer.alloc(0);
    if (!name.endsWith('/')) {
      if (method === 0) {
        data = Buffer.from(compressedSlice);
      } else if (method === 8) {
        data = zlib.inflateRawSync(compressedSlice);
      } else {
        throw new Error(`Unsupported zip compression method ${method} for ${name}`);
      }
    }

    const unixMode = (extAttrs >>> 16) & 0xffff;
    const year = ((modDate >> 9) & 0x7f) + 1980;
    const month = ((modDate >> 5) & 0x0f) - 1;
    const day = modDate & 0x1f;
    const hour = (modTime >> 11) & 0x1f;
    const minute = (modTime >> 5) & 0x3f;
    const second = (modTime & 0x1f) * 2;
    const mtimeSec = Math.floor(Date.UTC(year, month, day, hour, minute, second) / 1000);

    entries.push({
      name,
      data,
      unixMode,
      mtimeSec: Number.isFinite(mtimeSec) && mtimeSec > 0 ? mtimeSec : Math.floor(Date.now() / 1000),
    });

    cursor += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

function writeOctalField(buf, offset, length, value) {
  const oct = Math.max(0, Math.floor(value)).toString(8);
  const padded = oct.padStart(length - 1, '0').slice(-(length - 1)) + '\0';
  buf.write(padded, offset, length, 'ascii');
}

function splitUstarPath(fullPath) {
  const clean = fullPath.replace(/^\/+/, '');
  if (Buffer.byteLength(clean, 'utf8') <= 100) {
    return { name: clean, prefix: '' };
  }
  const slashIdx = clean.lastIndexOf('/');
  if (slashIdx > 0) {
    const prefix = clean.slice(0, slashIdx);
    const name = clean.slice(slashIdx + 1);
    if (
      Buffer.byteLength(name, 'utf8') <= 100 &&
      Buffer.byteLength(prefix, 'utf8') <= 155
    ) {
      return { name, prefix };
    }
  }
  throw new Error(`Path too long for USTAR tar header: ${clean}`);
}

function createTarHeader({ name, mode, size, mtimeSec, typeflag, linkname = '' }) {
  const header = Buffer.alloc(512, 0);
  const split = splitUstarPath(name);

  header.write(split.name, 0, 100, 'utf8');
  writeOctalField(header, 100, 8, mode & 0o7777);
  writeOctalField(header, 108, 8, 0); // uid
  writeOctalField(header, 116, 8, 0); // gid
  writeOctalField(header, 124, 12, typeflag === '5' || typeflag === '2' ? 0 : size);
  writeOctalField(header, 136, 12, mtimeSec);
  header.fill(0x20, 148, 156); // chksum placeholder spaces
  header.write(typeflag, 156, 1, 'ascii');
  if (linkname) {
    header.write(linkname, 157, 100, 'utf8');
  }
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  if (split.prefix) {
    header.write(split.prefix, 345, 155, 'utf8');
  }

  let checksum = 0;
  for (let i = 0; i < 512; i++) {
    checksum += header[i];
  }
  const chkStr = checksum.toString(8).padStart(6, '0') + '\0 ';
  header.write(chkStr, 148, 8, 'ascii');
  return header;
}

async function ensureYtDlpLinux() {
  if (fs.existsSync(ytDlpCachePath) && fs.statSync(ytDlpCachePath).size > 1_000_000) {
    return fs.readFileSync(ytDlpCachePath);
  }
  console.log('[2/5] Downloading yt-dlp_linux binary...');
  const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux');
  if (!res.ok) {
    throw new Error(`Failed to download yt-dlp_linux: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(ytDlpCachePath), { recursive: true });
  fs.writeFileSync(ytDlpCachePath, buf);
  return buf;
}

function collectFilesRecursive(dirPath, relBase = '') {
  const out = [];
  for (const item of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, item.name);
    const rel = relBase ? `${relBase}/${item.name}` : item.name;
    if (item.isDirectory()) {
      out.push({ rel: `${rel}/`, isDir: true, mtimeSec: Math.floor(fs.statSync(full).mtimeMs / 1000) });
      out.push(...collectFilesRecursive(full, rel));
    } else {
      const stat = fs.statSync(full);
      out.push({
        rel,
        isDir: false,
        data: fs.readFileSync(full),
        mtimeSec: Math.floor(stat.mtimeMs / 1000),
      });
    }
  }
  return out;
}

async function main() {
  const distDir = path.join(rootDir, 'dist');
  const distElectronDir = path.join(rootDir, 'dist-electron');
  if (!fs.existsSync(distDir) || !fs.existsSync(distElectronDir)) {
    throw new Error('Missing dist/ or dist-electron/. Run npm run build first.');
  }

  console.log(`[1/5] Fetching Electron v${electronVersion} (linux-x64)...`);
  const { downloadArtifact } = require('@electron/get');
  const electronZipPath = await downloadArtifact({
    version: electronVersion,
    artifactName: 'electron',
    platform: 'linux',
    arch: 'x64',
  });

  const ytDlpLinuxBuf = await ensureYtDlpLinux();

  console.log('[3/5] Parsing Electron Linux runtime archive...');
  const zipBuffer = fs.readFileSync(electronZipPath);
  const zipEntries = parseZipCentralDirectory(zipBuffer);

  console.log(`[4/5] Building POSIX tar.gz archive -> ${outTarGz}`);
  fs.mkdirSync(outDir, { recursive: true });
  const gzip = zlib.createGzip({ level: 6 });
  const outStream = fs.createWriteStream(outTarGz, { flags: 'w' });
  const finishPromise = new Promise((resolve, reject) => {
    outStream.on('finish', resolve);
    outStream.on('error', reject);
    gzip.on('error', reject);
  });
  gzip.pipe(outStream);

  const writtenDirs = new Set();
  const writeChunk = async (buf) => {
    if (!gzip.write(buf)) {
      await new Promise((r) => gzip.once('drain', r));
    }
  };

  const nowSec = Math.floor(Date.now() / 1000);

  const ensureDir = async (relDir, mtimeSec = nowSec) => {
    const normalized = relDir.replace(/^\/+|\/+$/g, '');
    if (!normalized) return;
    const parts = normalized.split('/');
    let cur = '';
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      if (!writtenDirs.has(cur)) {
        writtenDirs.add(cur);
        await writeChunk(
          createTarHeader({
            name: `${folderPrefix}${cur}/`,
            mode: 0o755,
            size: 0,
            mtimeSec,
            typeflag: '5',
          })
        );
      }
    }
  };

  const writeTarFile = async (relPath, data, mode = 0o644, mtimeSec = nowSec) => {
    const clean = relPath.replace(/^\/+/, '');
    const slash = clean.lastIndexOf('/');
    if (slash > 0) {
      await ensureDir(clean.slice(0, slash), mtimeSec);
    }
    await writeChunk(
      createTarHeader({
        name: `${folderPrefix}${clean}`,
        mode,
        size: data.length,
        mtimeSec,
        typeflag: '0',
      })
    );
    if (data.length > 0) {
      await writeChunk(data);
      const rem = data.length % 512;
      if (rem !== 0) {
        await writeChunk(Buffer.alloc(512 - rem, 0));
      }
    }
  };

  const writeTarSymlink = async (relPath, linkTarget, mtimeSec = nowSec) => {
    const clean = relPath.replace(/^\/+/, '');
    const slash = clean.lastIndexOf('/');
    if (slash > 0) {
      await ensureDir(clean.slice(0, slash), mtimeSec);
    }
    await writeChunk(
      createTarHeader({
        name: `${folderPrefix}${clean}`,
        mode: 0o777,
        size: 0,
        mtimeSec,
        typeflag: '2',
        linkname: linkTarget,
      })
    );
  };

  // Root folder entry
  await writeChunk(
    createTarHeader({
      name: folderPrefix,
      mode: 0o755,
      size: 0,
      mtimeSec: nowSec,
      typeflag: '5',
    })
  );

  // Electron runtime files
  const execNames = new Set([
    'electron',
    'vietify-bin',
    'chrome-sandbox',
    'chrome_crashpad_handler',
  ]);
  for (const entry of zipEntries) {
    if (entry.name === 'resources/default_app.asar') continue;
    if (entry.name.endsWith('/')) {
      await ensureDir(entry.name.slice(0, -1), entry.mtimeSec);
      continue;
    }

    const isSymlink = (entry.unixMode & 0o170000) === 0o120000;
    const relName = entry.name === 'electron' ? 'vietify-bin' : entry.name;
    if (isSymlink) {
      await writeTarSymlink(relName, entry.data.toString('utf8'), entry.mtimeSec);
      continue;
    }

    let mode = entry.unixMode & 0o777;
    if (!mode) {
      mode = execNames.has(entry.name) || entry.name.endsWith('.so') ? 0o755 : 0o644;
    }
    if (execNames.has(entry.name)) {
      mode = 0o755;
    }
    await writeTarFile(relName, entry.data, mode, entry.mtimeSec);
  }

  // Launcher script, .desktop entry & helper installer (LF line endings only)
  const launcherSh = [
    '#!/usr/bin/env bash',
    'set -e',
    'HERE="$(dirname "$(readlink -f "$0")")"',
    'export CHROME_DESKTOP="vietify.desktop"',
    'exec "$HERE/vietify-bin" --no-sandbox "$@"',
    '',
  ].join('\n');
  await writeTarFile('Vietify', Buffer.from(launcherSh, 'utf8'), 0o755);

  const desktopTemplate = [
    '[Desktop Entry]',
    'Name=Vietify',
    'Comment=Apple Liquid Glass Music Player & Karaoke Studio',
    'Type=Application',
    'Categories=AudioVideo;Audio;Music;Player;',
    'StartupWMClass=vietify',
    'Terminal=false',
    '',
  ].join('\n');
  await writeTarFile('vietify.desktop', Buffer.from(desktopTemplate, 'utf8'), 0o644);

  const installDesktopSh = [
    '#!/usr/bin/env bash',
    'set -e',
    'HERE="$(dirname "$(readlink -f "$0")")"',
    'chmod +x "$HERE/Vietify" "$HERE/vietify-bin" "$HERE/resources/bin/yt-dlp"',
    'mkdir -p "$HOME/.local/share/applications"',
    'cat > "$HOME/.local/share/applications/vietify.desktop" <<EOF',
    '[Desktop Entry]',
    'Name=Vietify',
    'Comment=Apple Liquid Glass Music Player & Karaoke Studio',
    'Exec="$HERE/Vietify" %U',
    'Icon=$HERE/resources/icon.png',
    'Type=Application',
    'Categories=AudioVideo;Audio;Music;Player;',
    'StartupWMClass=vietify',
    'Terminal=false',
    'EOF',
    'echo "Installed Vietify desktop entry at $HOME/.local/share/applications/vietify.desktop"',
    '',
  ].join('\n');
  await writeTarFile('install-desktop.sh', Buffer.from(installDesktopSh, 'utf8'), 0o755);

  // App icon PNG & yt-dlp Linux binary
  const iconPngPath = path.join(rootDir, 'resources', 'vietify-logo-1024.png');
  if (fs.existsSync(iconPngPath)) {
    await writeTarFile('resources/icon.png', fs.readFileSync(iconPngPath), 0o644);
  }
  await writeTarFile('resources/bin/yt-dlp', ytDlpLinuxBuf, 0o755);

  // Packaged app manifest + dist/ + dist-electron/
  const packagedManifest = {
    name: rootPkg.name || 'vietify',
    productName: 'Vietify',
    version: appVersion,
    description: rootPkg.description || 'Vietify',
    main: 'dist-electron/main.cjs',
    author: rootPkg.author || 'Vietify Studio',
    license: rootPkg.license || 'MIT',
  };
  await writeTarFile(
    'resources/app/package.json',
    Buffer.from(JSON.stringify(packagedManifest, null, 2), 'utf8'),
    0o644
  );

  for (const dirEntry of [
    { base: 'resources/app/dist', src: distDir },
    { base: 'resources/app/dist-electron', src: distElectronDir },
  ]) {
    for (const f of collectFilesRecursive(dirEntry.src)) {
      if (f.isDir) {
        await ensureDir(`${dirEntry.base}/${f.rel.slice(0, -1)}`, f.mtimeSec);
      } else {
        await writeTarFile(`${dirEntry.base}/${f.rel}`, f.data, 0o644, f.mtimeSec);
      }
    }
  }

  // End-of-archive 2 x 512 zero blocks
  await writeChunk(Buffer.alloc(1024, 0));
  gzip.end();
  await finishPromise;

  const finalSizeMb = (fs.statSync(outTarGz).size / (1024 * 1024)).toFixed(1);
  console.log(`[5/5] Linux package ready: ${outTarGz} (${finalSizeMb} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
