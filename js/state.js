import { TARGET_AGENT_ID } from './data.js';

export const MIGRATION_STATUS = Object.freeze({
  legacy: 'legacy',
  upgraded: 'upgraded',
});

const MIGRATION_STORAGE_KEY =
  `agent-studio-variant-a:${TARGET_AGENT_ID}:migration-status`;

function isMigrationStatus(value) {
  return value === MIGRATION_STATUS.legacy || value === MIGRATION_STATUS.upgraded;
}

function getSessionStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function readMigrationStatus() {
  const storage = getSessionStorage();

  if (!storage) {
    return MIGRATION_STATUS.legacy;
  }

  try {
    const storedStatus = storage.getItem(MIGRATION_STORAGE_KEY);

    if (storedStatus === null) {
      return MIGRATION_STATUS.legacy;
    }

    if (isMigrationStatus(storedStatus)) {
      return storedStatus;
    }

    storage.setItem(MIGRATION_STORAGE_KEY, MIGRATION_STATUS.legacy);
  } catch {
    // Storage can be unavailable even when the property itself is readable.
  }

  return MIGRATION_STATUS.legacy;
}

function writeMigrationStatus(status) {
  const storage = getSessionStorage();
  try {
    storage?.setItem(MIGRATION_STORAGE_KEY, status);
  } catch {
    // The in-memory session can continue when storage is unavailable.
  }
}

export function clearMigrationStatus() {
  const storage = getSessionStorage();
  try {
    storage?.removeItem(MIGRATION_STORAGE_KEY);
  } catch {
    // The in-memory session can continue when storage is unavailable.
  }
}

export function createMigrationStore() {
  let migrationStatus = readMigrationStatus();

  return Object.freeze({
    getMigrationStatus() {
      return migrationStatus;
    },
    setMigrationStatus(status) {
      if (!isMigrationStatus(status)) {
        throw new TypeError(`Unsupported migration status: ${String(status)}`);
      }

      migrationStatus = status;
      writeMigrationStatus(status);
      return migrationStatus;
    },
  });
}
