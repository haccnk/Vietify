<p align="center">
  <img src="./resources/vietify-promo-banner.png" alt="Vietify Banner" width="100%" />
</p>

<h1 align="center">Vietify</h1>

<p align="center">
  <strong>Trình nghe nhạc & Phòng thu Karaoke AI không quảng cáo cho Desktop</strong><br/>
  Thiết kế <em>Apple Liquid Glass × One UI</em> · Bản sắc Đỏ – Vàng Việt Nam tự động hòa sắc theo ảnh bìa bài hát
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v1.0.0-E11D24?style=flat-square&labelColor=0D0F14" alt="Version" />
  <img src="https://img.shields.io/badge/Platform-Windows%20x64%20%7C%20Linux%20x64-FFCC00?style=flat-square&labelColor=0D0F14" alt="Platform" />
  <img src="https://img.shields.io/badge/Electron-35%20%2B%20React%2019-38BDF8?style=flat-square&labelColor=0D0F14" alt="Stack" />
  <img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square&labelColor=0D0F14" alt="License" />
</p>

---

## Tải về & Sử dụng (Releases)

Ứng dụng được đóng gói dạng **Portable**, không cần cài đặt Node.js hay môi trường lập trình. Tải trực tiếp tại mục [**Releases**](../../releases) của repository:

### Windows (x64 Portable)
1. Tải file **`Vietify-v1.0.0-win-x64.zip`** trong mục **Releases**.
2. Giải nén toàn bộ file `.zip` ra một thư mục (ví dụ `D:\Apps\Vietify\`).
   > Giữ nguyên toàn bộ các file `.dll`, `locales/` và `resources/` nằm cùng thư mục với `Vietify.exe` — không tách lẻ mỗi file `.exe` ra ngoài.
3. Chạy **`Vietify.exe`** để sử dụng ngay.
   *(Nếu Windows SmartScreen hiện cảnh báo lần đầu do ứng dụng chưa ký chứng chỉ số, chọn **More info** → **Run anyway**).*

### Linux (x64 Portable)
1. Tải file **`Vietify-v1.0.0-linux-x64.tar.gz`** trong mục **Releases**.
2. Giải nén và khởi chạy bằng Terminal:
   ```bash
   tar -xzf Vietify-v1.0.0-linux-x64.tar.gz
   cd Vietify-linux-x64
   ./Vietify
   ```
3. *(Tùy chọn)* Thêm biểu tượng **Vietify** vào menu ứng dụng (Desktop Launcher):
   ```bash
   ./install-desktop.sh
   ```
   > **Gợi ý cho Linux:** Bản Portable đã đóng gói sẵn `yt-dlp` và runtime Electron. Để dùng tính năng chuyển đổi/tải nhạc **MP3 320kbps** và xử lý audio **Karaoke**, hãy cài thêm `ffmpeg` từ trình quản lý gói của distro:
   > - Ubuntu / Debian: `sudo apt update && sudo apt install -y ffmpeg`
   > - Arch Linux: `sudo pacman -S ffmpeg`
   > - Fedora: `sudo dnf install ffmpeg`

---

## Tính năng nổi bật

- **Khám phá & Bảng xếp hạng thời gian thực (YouTube Music & iTunes):**
  - Tự động hiển thị ca khúc thịnh hành, Top 100 Việt Nam / Quốc tế và playlist nổi bật mỗi ngày.
- **Nhập Album / Playlist từ Spotify & YouTube URL:**
  - Dán trực tiếp link **Spotify** (Album, Playlist, Track) hoặc **YouTube / YouTube Music** vào thanh tìm kiếm hoặc mục **Nhập URL** để phát ngay hoặc tải hàng loạt.
- **Phòng thu Karaoke & Tách Beat AI:**
  - Chấm điểm cao độ theo thời gian thực (`MicStudioEngine` + `pitchDetector`), hỗ trợ chỉnh tông (*Pitch Shift HD*), thu âm giọng hát và tách giọng/nhạc nền AI.
- **Dynamic Island Lời nổi Desktop:**
  - Cửa sổ nổi trong suốt dạng đảo (hỗ trợ neo **Trên Taskbar** hoặc **Đỉnh màn hình**), đĩa than xoay, thanh sóng âm mượt 60fps, kéo thả chính xác ở mọi tỷ lệ DPI và chế độ **Khóa xuyên chuột**.
- **Trình phát DSP & Equalizer 10 dải:**
  - Bộ chỉnh âm **10 dải tần** (`32Hz` – `16kHz`) thời gian thực không giật trễ khi kéo cần, kèm preset (*Flat, Bass Boost, Vocal, Acoustic, Electronic, Hi-Fi, Late Night*).
  - **Crossfade** chuyển bài mượt (`0–12` giây), **Sleep Timer** hẹn giờ tắt và hàng đợi phát kéo thả sắp xếp.
- **Tải nhạc Offline MP3 320kbps & Lời `.lrc`:**
  - Tự động nhúng ảnh bìa Album HD, thẻ ID3 đầy đủ và đồng bộ file lời `.lrc` từ LRCLIB.
- **Tối ưu bộ nhớ RAM (`<= 300 MB` khi chạy cả ngày):**
  - Giới hạn LRU/TTL chặt chẽ cho mọi bộ đệm stream, ảnh bìa và tự giải phóng worker Karaoke sau khi nhàn rỗi.
- **Song ngữ:** Chuyển đổi nhanh giữa **Tiếng Việt** và **English** trong Cài đặt.

---

## Phím tắt

| Phím tắt | Chức năng |
| --- | --- |
| `Ctrl + K` | Focus nhanh vào thanh tìm kiếm |
| `Space` | Phát / Tạm dừng (khi không nhập văn bản) |
| `K` | Mở / Đóng Phòng thu Karaoke |
| `Esc` | Đóng các hộp thoại nổi (Equalizer, Hàng chờ, Menu...) |
| Phím Media bàn phím | Phát / Tạm dừng, Bài tiếp theo, Bài trước |

---

## Lưu trữ dữ liệu & Mẹo sử dụng

- **Vị trí lưu dữ liệu cá nhân:**
  - **Windows:** `%APPDATA%\aether-music\aether-library.json`
  - **Linux:** `~/.config/aether-music/aether-library.json`
- **Nếu gặp lỗi `Sign in to confirm you're not a bot` khi tải hàng loạt:**
  - Vào **Cài đặt → Tài khoản kết nối** để nạp file `cookies.txt` (khuyên dùng thay cho cookie trình duyệt đang mở để tránh bị khóa file DB) hoặc giảm **Số luồng tải song song** xuống `1`.

---

## Cấu trúc mã nguồn

```text
Vietify/
├── electron/            # Electron Main process, Preload IPC & các service backend
│   ├── main.ts          # Cửa sổ chính, Dynamic Island, Tray, Media Keys, quản lý RAM
│   ├── preload.ts       # ContextBridge API an toàn cho Renderer
│   └── services/        # Stream resolver, Local media HTTP proxy, Karaoke AI, Lyrics, Auth
├── src/                 # Giao diện React 19 + TypeScript + Tailwind CSS
│   ├── audio/           # Web Audio DSP Engine, Equalizer 10-band, Pitch Detector, Mic Studio
│   ├── components/      # Liquid Glass UI, Dynamic Island, PlayerDock, Studio Panel, Modals
│   ├── store/           # Zustand stores (Player, Karaoke, Glass Theme)
│   └── views/           # Discover, Search, Album, Artist, Library, Downloads, Settings
├── resources/           # Vector SVG logo, ICO đa phân giải & Promo Banner 2K
└── scripts/             # Build & đóng gói Portable cho Windows (package-win.mjs) & Linux (package-linux.mjs)
```

---

## Tự Build từ mã nguồn (Developer)

### Yêu cầu môi trường
- Node.js `>= 20` và `npm`
- **Windows:** .NET Framework 4 (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`) để biên dịch launcher `Vietify.exe`
- **Linux / Cross-build:** Chạy được ngay trên cả Windows hoặc Linux thông qua `scripts/package-linux.mjs`

### Lệnh phát triển & đóng gói

```bash
# Cài đặt dependencies
npm install

# Chạy chế độ phát triển (Vite + Electron)
npm run dev

# Kiểm tra TypeScript
npm run typecheck

# Build production (dist/ và dist-electron/)
npm run build

# Đóng gói bản Portable Windows vào release/Vietify/ & Vietify.exe
npm run dist:win

# Đóng gói bản Portable Linux x64 vào release/Vietify-v1.0.0-linux-x64.tar.gz
npm run dist:linux
```

## Giấy phép

Phát hành theo giấy phép [MIT License](./package.json).
