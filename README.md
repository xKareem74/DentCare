# DentCare - Dental Management System

A local clinic desktop application built with Electron, React, Material-UI, and SQLite.

## Features

- Patient management with full CRUD operations
- Dental charting with visual tooth selector
- Treatment planning and tracking
- Prescription management
- Appointment scheduling with conflict detection
- Billing and payment tracking
- Patient image storage
- Clinical notes
- Dashboard with analytics
- Reports and statistics
- Data backup and restore
- Dark/Light theme support
- Keyboard shortcuts for productivity

## Getting Started

### Prerequisites
- Node.js (version 18 or higher recommended)
- npm (comes with Node.js)
- Windows 10/11 (for Windows builds)

### Installation

1. Install dependencies:
```bash
npm install
```

2. Build the React application:
```bash
npm run build
```

3. Run the application:
```bash
npm start
```

### Development Mode

1. In one terminal, run the webpack watcher:
```bash
npm run dev
```

2. In another terminal, run Electron:
```bash
npm run electron
```

## Building for Distribution

### Create Windows Installer

```bash
npm run dist:win
```

This creates an installer in the `dist/` folder:
- `DentCare-Setup-1.0.0.exe` - NSIS installer for Windows

### Create Portable/Unpacked Build

```bash
npm run pack
```

Creates an unpacked app in `dist/win-unpacked/` (useful for testing).

### Build Requirements

Before building for distribution:

1. **App Icons** (optional but recommended):
   - Place `icon.ico` in the `build/` folder
   - See `build/icons.md` for detailed instructions

2. **Code Signing** (optional):
   - For production distribution, consider getting a code signing certificate
   - This removes "Unknown Publisher" warnings

## Data Storage

### Location

| Environment | Data Location |
|-------------|---------------|
| Development | `./data/database.db` |
| Production (Windows) | `%APPDATA%/DentCare/data/database.db` |
| Production (macOS) | `~/Library/Application Support/DentCare/data/database.db` |
| Production (Linux) | `~/.config/DentCare/data/database.db` |

### Backup

- Use Settings > Data Backup to export/import your data
- Backups are JSON files containing all patient data
- Set up backup reminders in Settings

### Logs

Application logs are stored at:
- Windows: `%APPDATA%/DentCare/logs/app.log`
- macOS: `~/Library/Application Support/DentCare/logs/app.log`
- Linux: `~/.config/DentCare/logs/app.log`

## Auto-Updates

When publishing releases to GitHub:

1. Update the `publish` section in `package.json` with your GitHub username/repo
2. Create a GitHub release with the installer files
3. The app will automatically check for updates on launch

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + N` | New Patient |
| `Ctrl + Shift + A` | New Appointment |
| `Ctrl + D` | Go to Dashboard |
| `Ctrl + B` | Go to Billing |
| `Ctrl + R` | Go to Reports |
| `Ctrl + ,` | Open Settings |
| `Escape` | Close Dialog |

## Tech Stack

- **Frontend**: React 18, Material-UI 5, Framer Motion
- **Backend**: Electron 27
- **Database**: better-sqlite3 (SQLite)
- **Build**: Webpack 5, electron-builder

## License

MIT
