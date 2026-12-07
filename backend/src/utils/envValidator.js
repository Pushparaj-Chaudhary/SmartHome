export const REQUIRED_ENV_VARS = [
  'JWT_SECRET',
  'MQTT_BACKEND_USER',
  'MQTT_BACKEND_PASS',
  'ESP32_API_KEY',
  'MQTT_DEVICES'
];

export const validateRequiredEnv = (env = process.env) => {
  const missing = REQUIRED_ENV_VARS.filter(
    (v) => !env[v] || String(env[v]).trim() === ''
  );
  if (missing.length > 0) {
    return { valid: false, missing };
  }
  return { valid: true, missing: [] };
};
