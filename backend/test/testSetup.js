import fs from 'fs';
import os from 'os';
import path from 'path';

// Create a unique temporary directory for this test process
export const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edithhome-test-data-'));
process.env.DATA_DIR = testDataDir;
process.env.STORAGE_DATA_DIR = testDataDir;
process.env.ENERGY_DATA_DIR = testDataDir;
process.env.STORAGE_FILE = path.join(testDataDir, 'storage.json');
