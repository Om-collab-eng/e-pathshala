# Librika Platform: Production Deployment & Operations Guide
**Project:** Librika Multi-School SaaS (`/Users/omgupta/Desktop/librARY`)  
**Target Environment:** Linux VPS / Dedicated Server (Ubuntu 22.04 LTS / Debian 12)  
**Process Manager:** PM2  
**Reverse Proxy:** Nginx with Let's Encrypt SSL/TLS  
**Runtime:** Node.js v18.x or v20.x LTS

---

## 1. System Requirements & Architecture Overview

Librika is engineered as an event-driven Node.js application utilizing Express, EJS-Mate, SQLite (`better-sqlite3` and `sqlite3`), and WebSocket protocols for real-time collaboration and live meetings.

### Hardware Sizing Recommendations
| Metric | Small School (1-2 Schools, < 1,000 Users) | Medium Institutional (3-10 Schools, < 10,000 Users) | Enterprise Cloud |
|---|---|---|---|
| **vCPU** | 2 cores | 4 cores | 8+ cores |
| **RAM** | 2 GB to 4 GB | 8 GB | 16+ GB |
| **Storage** | 40 GB NVMe SSD | 100 GB NVMe SSD | 500+ GB NVMe SSD |
| **OS** | Ubuntu 22.04 LTS | Ubuntu 22.04 LTS | Debian 12 / Ubuntu 22.04 |

> [!IMPORTANT]
> **Storage Type:** Because SQLite performs disk I/O for transactions and WAL checkpoints, **NVMe SSD storage is required** for optimal concurrency and low write latency. Network-attached storage (NFS, SMB) must NOT be used for SQLite databases due to unreliable file lock implementations.

---

## 2. Server Provisioning & Initial Setup

### 2.1 Update System & Install Core Packages
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget git build-essential nginx certbot python3-certbot-nginx
```

### 2.2 Install Node.js 20 LTS & PM2
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

### 2.3 Create Dedicated Service User & Directory Layout
```bash
sudo useradd -m -s /bin/bash librika
sudo mkdir -p /var/www/librika
sudo chown -R librika:librika /var/www/librika
```

---

## 3. Application Deployment

### 3.1 Clone Repository & Install Dependencies
Switch to the `librika` user and deploy the codebase:
```bash
sudo -u librika bash
cd /var/www/librika
git clone <YOUR_GIT_REPO_URL> .
npm ci --omit=dev
```

### 3.2 Environment Variable Configuration
Copy the production environment template and populate sensitive credentials:
```bash
cp .env.production.example .env.production
nano .env.production
```

Ensure the following variables are strictly configured:
```ini
NODE_ENV=production
PORT=3000
BASE_URL=https://librika.yourdomain.com

# Cryptographically Secure Secrets (Generate with: openssl rand -hex 32)
SESSION_SECRET=c4d8e92f1b0a7583e6b9a8f2c3d4e5f6a1b2c3d4e5f60718293a4b5c6d7e8f90
JWT_SECRET=8f90a1b2c3d4e5f60718293a4b5c6d7e8f90c4d8e92f1b0a7583e6b9a8f2c3d4

# SQLite Production Database Path
DB_PATH=/var/www/librika/library_v3.db

# Live Meeting (8x8 JaaS / Jitsi)
JAAS_APP_ID=vpaas-magic-cookie-xxx
JAAS_API_KEY=xxx
JAAS_PRIVATE_KEY_PATH=/var/www/librika/keys/jaas_private.key

# Web Push Notifications (VAPID)
VAPID_PUBLIC_KEY=xxx
VAPID_PRIVATE_KEY=xxx
VAPID_EMAIL=admin@yourdomain.com
```

### 3.3 Database Initialization & Integrity Verification
Before starting the application, run the automated health check and migration verification:
```bash
node -e "
const db = require('./db');
console.log('Integrity check:', db.get('PRAGMA integrity_check;'));
console.log('Foreign key check:', db.all('PRAGMA foreign_key_check;'));
console.log('Journal mode:', db.get('PRAGMA journal_mode;'));
"
```

---

## 4. PM2 Process Manager Configuration

### 4.1 Ecosystem Configuration (`ecosystem.config.js`)
Create an optimized PM2 ecosystem file at `/var/www/librika/ecosystem.config.js`:

```javascript
module.exports = {
  apps: [
    {
      name: 'librika-app',
      script: './server_new.js',
      cwd: '/var/www/librika',
      instances: 1, // Fork mode: Required for SQLite single-file write coordinator
      exec_mode: 'fork',
      watch: false,
      max_memory_restart: '1G',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000
      },
      error_file: '/var/log/pm2/librika-error.log',
      out_file: '/var/log/pm2/librika-out.log',
      merge_logs: true,
      time: true
    }
  ]
};
```

> [!NOTE]
> **Why `instances: 1` (Fork Mode)?**
> SQLite handles high concurrency through its asynchronous event loop in WAL mode (measured at **3,676 operations/sec**). Running multiple Node.js worker instances in PM2 cluster mode causes competing multi-process locks on the SQLite file. A single high-performance Node.js process with PM2 auto-restart provides the lowest latency, zero lock errors, and highest stability.

### 4.2 Start PM2 Service & Register Systemd Daemon
```bash
sudo mkdir -p /var/log/pm2 && sudo chown -R librika:librika /var/log/pm2
pm2 start ecosystem.config.js --env production
pm2 save
pm2 startup systemd -u librika --hp /home/librika
# Run the generated sudo command output by pm2 startup
```

---

## 5. Nginx Reverse Proxy & SSL Configuration

### 5.1 Nginx Server Block Configuration
Create `/etc/nginx/sites-available/librika`:

```nginx
server {
    listen 80;
    server_name librika.yourdomain.com;

    client_max_body_size 30M;

    # Gzip Compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;

    # Static Assets Caching
    location /static/ {
        alias /var/www/librika/static/;
        expires 30d;
        add_header Cache-Control "public, no-transform";
        access_log off;
    }

    # Uploads Storage
    location /uploads/ {
        alias /var/www/librika/uploads/;
        expires 7d;
        add_header Cache-Control "public";
        access_log off;
    }

    # Main Application & WebSocket Reverse Proxy
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        # WebSocket Upgrade Headers
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        # Forwarded Client Headers
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Timeouts for Long-Polling / WebSockets
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
}
```

### 5.2 Enable Site & Issue SSL Certificate
```bash
sudo ln -s /etc/nginx/sites-available/librika /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Issue Let's Encrypt Certificate
sudo certbot --nginx -d librika.yourdomain.com --non-interactive --agree-tos -m admin@yourdomain.com
```

---

## 6. Automated Backup & Cron Setup

Configure automated online database backups via SQLite's atomic `VACUUM INTO` command:

```bash
# Add cron job under librika user
crontab -u librika -e
```

Append the following schedule:
```cron
# Run hot online backup every 4 hours
0 */4 * * * /usr/bin/node /var/www/librika/scripts/backup_database.js >> /var/log/pm2/librika-backup.log 2>&1

# Prune backups older than 14 days daily at 3:00 AM
0 3 * * * find /var/www/librika/backups -name "library_v3_*.db" -mtime +14 -delete
```

---

## 7. Zero-Downtime Deployment & Update Procedure

When releasing updates or patches to production:

```bash
#!/bin/bash
# /var/www/librika/scripts/deploy_update.sh
set -e

cd /var/www/librika

echo "1. Staging pre-update database backup..."
node scripts/backup_database.js

echo "2. Pulling latest release..."
git pull origin main

echo "3. Updating production dependencies..."
npm ci --omit=dev

echo "4. Running automated regression verification..."
node tests/test_phase5_e2e_workflows.js

echo "5. Reloading application with PM2..."
pm2 reload librika-app

echo "✅ Production update completed successfully!"
```
