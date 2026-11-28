import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const rootDir = process.cwd();
const resourcesDir = path.join(rootDir, 'resources');
const iconPath = path.join(resourcesDir, 'icon.ico');
const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');
const releaseDir = path.join(rootDir, 'release', 'Vietify');
const releaseAppDir = path.join(releaseDir, 'resources', 'app');
const releaseBinDir = path.join(releaseDir, 'resources', 'bin');

function smoothstep01(x) {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function lerpRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function arcWaveSdf(up, vp, cyArc, arcR, halfAngleRad, halfWidth) {
  const du = up;
  const dv = cyArc - vp;
  const phi = Math.atan2(du, dv);
  const clamped = Math.max(-halfAngleRad, Math.min(halfAngleRad, phi));
  const cxW = arcR * Math.sin(clamped);
  const cyW = cyArc - arcR * Math.cos(clamped);
  return Math.hypot(up - cxW, vp - cyW) - halfWidth;
}

function sampleVietifyIconRgba(px, py, size) {
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const radius = size * 0.48;
  const u = (px - cx) / radius;
  const v = (py - cy) / radius;
  const r = Math.hypot(u, v);
  const aa = Math.max(1.35 / radius, 0.012);

  const discCov = smoothstep01((1.0 - r) / aa + 0.5);
  if (discCov <= 0.001) {
    return [0, 0, 0, 0];
  }

  // Subtle 145-deg Vietnam Crimson linear gradient (#E11D24 -> #B51218)
  const diag = Math.max(0, Math.min(1, ((u + 0.7) * 0.5 + (v + 0.7) * 0.5) / 1.4));
  let rgb = lerpRgb([225, 29, 36], [181, 18, 24], diag);

  // Rotate coordinates 9 deg clockwise into sonic-wave space
  const tilt = (9 * Math.PI) / 180;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const up = u * cosT + v * sinT;
  const vp = -u * sinT + v * cosT;

  const waves = [
    [1.005, 1.4167, 0.4325, 0.0917],
    [1.021, 1.125, 0.4668, 0.0781],
    [1.047, 0.8542, 0.4956, 0.0646],
  ];

  let waveCov = 0;
  for (let w = 0; w < waves.length; w++) {
    const [cyArc, arcR, halfA, halfW] = waves[w];
    const dWave = arcWaveSdf(up, vp, cyArc, arcR, halfA, halfW);
    const cov = smoothstep01(0.5 - dWave / aa);
    if (cov > waveCov) waveCov = cov;
  }

  if (waveCov > 0) {
    rgb = lerpRgb(rgb, [255, 204, 0], waveCov);
  }

  return [
    Math.round(rgb[0]),
    Math.round(rgb[1]),
    Math.round(rgb[2]),
    Math.round(discCov * 255),
  ];
}

function renderIconPixelsBgra(size) {
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    // Bottom-up row order for BMP DIB inside .ico
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const [red, green, blue, alpha] = sampleVietifyIconRgba(x, srcY, size);
      buf[idx] = blue;
      buf[idx + 1] = green;
      buf[idx + 2] = red;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

function encodeDibFrame(size) {
  const pixels = renderIconPixelsBgra(size);
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andMask = Buffer.alloc(andRowBytes * size);

  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); // biSize
  header.writeInt32LE(size, 4); // biWidth
  header.writeInt32LE(size * 2, 8); // biHeight (color + AND mask)
  header.writeUInt16LE(1, 12); // biPlanes
  header.writeUInt16LE(32, 14); // biBitCount
  header.writeUInt32LE(0, 16); // BI_RGB
  header.writeUInt32LE(pixels.length + andMask.length, 20);

  return Buffer.concat([header, pixels, andMask]);
}

function buildMultiResIco(targetPath) {
  const sizes = [16, 32, 48, 64, 128, 256];
  const frames = sizes.map((s) => ({ size: s, data: encodeDibFrame(s) }));

  const dirHeader = Buffer.alloc(6);
  dirHeader.writeUInt16LE(0, 0); // Reserved
  dirHeader.writeUInt16LE(1, 2); // Icon type
  dirHeader.writeUInt16LE(frames.length, 4);

  const entrySize = 16;
  let offset = dirHeader.length + entrySize * frames.length;
  const entries = frames.map((frame) => {
    const entry = Buffer.alloc(entrySize);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(frame.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += frame.data.length;
    return entry;
  });

  const icoBuffer = Buffer.concat([
    dirHeader,
    ...entries,
    ...frames.map((f) => f.data),
  ]);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, icoBuffer);
}

function copyFileSafe(srcPath, destPath) {
  try {
    fs.copyFileSync(srcPath, destPath);
  } catch (err) {
    const code = err && typeof err === 'object' ? err.code : '';
    const errno = err && typeof err === 'object' ? err.errno : 0;
    if (
      (code === 'EBUSY' ||
        code === 'EPERM' ||
        code === 'EACCES' ||
        code === 'UNKNOWN' ||
        errno === -4094) &&
      fs.existsSync(destPath) &&
      fs.statSync(destPath).size > 0
    ) {
      console.log(`  [skip locked] ${path.basename(destPath)} (app currently running)`);
      return;
    }
    throw err;
  }
}

function copyDirOverwrite(srcDir, destDir, skipRelPaths = new Set(), baseRel = '') {
  fs.mkdirSync(destDir, { recursive: true });
  for (const item of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const rel = baseRel ? `${baseRel}/${item.name}` : item.name;
    if (skipRelPaths.has(rel)) continue;
    const srcPath = path.join(srcDir, item.name);
    const destPath = path.join(destDir, item.name);
    if (item.isDirectory()) {
      copyDirOverwrite(srcPath, destPath, skipRelPaths, rel);
    } else {
      copyFileSafe(srcPath, destPath);
    }
  }
}

function main() {
  if (!fs.existsSync(electronDistDir)) {
    throw new Error(`Missing Electron runtime at ${electronDistDir}`);
  }

  console.log('[1/5] Generating multi-resolution Vietify icon...');
  buildMultiResIco(iconPath);

  console.log('[2/5] Copying Electron runtime to release/Vietify...');
  const skipSet = new Set(['electron.exe', 'resources/default_app.asar']);
  copyDirOverwrite(electronDistDir, releaseDir, skipSet);
  copyFileSafe(
    path.join(electronDistDir, 'electron.exe'),
    path.join(releaseDir, 'Vietify.exe')
  );

  console.log('[3/5] Bundling application code & assets into resources/app...');
  fs.mkdirSync(releaseAppDir, { recursive: true });
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const packagedManifest = {
    name: rootPkg.name || 'vietify',
    productName: 'Vietify',
    version: rootPkg.version || '1.0.0',
    description: rootPkg.description || 'Vietify',
    main: 'dist-electron/main.cjs',
    author: rootPkg.author || 'Vietify Studio',
    license: rootPkg.license || 'MIT',
  };
  fs.writeFileSync(
    path.join(releaseAppDir, 'package.json'),
    JSON.stringify(packagedManifest, null, 2),
    'utf8'
  );
  fs.cpSync(path.join(rootDir, 'dist'), path.join(releaseAppDir, 'dist'), {
    recursive: true,
    force: true,
  });
  fs.cpSync(path.join(rootDir, 'dist-electron'), path.join(releaseAppDir, 'dist-electron'), {
    recursive: true,
    force: true,
  });
  copyFileSafe(iconPath, path.join(releaseDir, 'resources', 'icon.ico'));

  console.log('[4/5] Copying bundled yt-dlp.exe & ffmpeg.exe...');
  fs.mkdirSync(releaseBinDir, { recursive: true });
  const srcYtDlp = path.join(resourcesDir, 'bin', 'yt-dlp.exe');
  if (fs.existsSync(srcYtDlp)) {
    copyFileSafe(srcYtDlp, path.join(releaseBinDir, 'yt-dlp.exe'));
  }
  const srcFfmpeg = path.join(rootDir, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe');
  if (fs.existsSync(srcFfmpeg)) {
    copyFileSafe(srcFfmpeg, path.join(releaseBinDir, 'ffmpeg.exe'));
  }

  console.log('[5/5] Compiling native Win32 Job-Object launcher Vietify.exe...');
  const cscExe = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
  if (!fs.existsSync(cscExe)) {
    throw new Error(`.NET compiler not found at ${cscExe}`);
  }
  const launcherCs = path.join(rootDir, 'scripts', 'AetherLauncher.cs');
  const rootLauncherExe = path.join(rootDir, 'Vietify.exe');
  try {
    execFileSync(
      cscExe,
      [
        '/nologo',
        '/optimize+',
        '/target:winexe',
        `/win32icon:${iconPath}`,
        `/out:${rootLauncherExe}`,
        launcherCs,
      ],
      { stdio: 'inherit' }
    );
  } catch (err) {
    if (fs.existsSync(rootLauncherExe)) {
      console.log('  [skip locked] Vietify.exe launcher already exists and is running.');
    } else {
      throw err;
    }
  }

  console.log('');
  console.log('Package ready:');
  console.log(`  Launcher EXE : ${rootLauncherExe}`);
  console.log(`  Portable App : ${path.join(releaseDir, 'Vietify.exe')}`);
}

main();
