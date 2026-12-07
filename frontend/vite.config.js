import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const certPath = path.resolve(__dirname, '../backend/certs/192.168.137.1.pem');
const keyPath = path.resolve(__dirname, '../backend/certs/192.168.137.1-key.pem');
const hasCert = fs.existsSync(certPath) && fs.existsSync(keyPath);

const backendProtocol = hasCert ? 'https' : 'http';
const defaultTarget = `${backendProtocol}://127.0.0.1:5000`;
const target = process.env.VITE_BACKEND_URL || defaultTarget;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
    https: hasCert
      ? {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath)
        }
      : false,
    proxy: {
      '/api': {
        target,
        changeOrigin: true,
        secure: false
      },
      '/socket.io': {
        target,
        ws: true,
        secure: false
      }
    }
  }
});
