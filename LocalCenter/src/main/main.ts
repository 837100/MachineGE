import { app, BrowserWindow, dialog, ipcMain, safeStorage } from "electron";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { validateMember, validateSettings } from "../shared/validation";
import type {
  DatabaseSettings,
  Member,
  MemberInput,
  PublicDatabaseSettings
} from "../shared/types";

interface StoredSettings {
  host: string;
  port: number;
  database: string;
  user: string;
  encryptedPassword?: string;
}

let pool: Pool | undefined;
let storedSettings: StoredSettings = {
  host: "127.0.0.1",
  port: 5432,
  database: "localcenter",
  user: "localcenter_app"
};
let savedPassword = "";

function publicSettings(): PublicDatabaseSettings {
  return {
    host: storedSettings.host,
    port: storedSettings.port,
    database: storedSettings.database,
    user: storedSettings.user,
    hasSavedPassword: Boolean(savedPassword)
  };
}

function localDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function saveSettings(settings: DatabaseSettings): Promise<void> {
  const nextSettings: StoredSettings = {
    host: settings.host,
    port: settings.port,
    database: settings.database,
    user: settings.user
  };
  const nextPassword = settings.password;

  if (settings.password && safeStorage.isEncryptionAvailable()) {
    nextSettings.encryptedPassword = safeStorage
      .encryptString(settings.password)
      .toString("base64");
  }

  const configDirectory = app.getPath("userData");
  const configPath = path.join(configDirectory, "connection.json");
  const temporaryPath = `${configPath}.tmp`;
  await mkdir(configDirectory, { recursive: true });
  await writeFile(temporaryPath, JSON.stringify(nextSettings, null, 2), {
    mode: 0o600
  });
  await rename(temporaryPath, configPath);
  storedSettings = nextSettings;
  savedPassword = nextPassword;
}

async function loadSettings(): Promise<void> {
  const configPath = path.join(app.getPath("userData"), "connection.json");
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed: StoredSettings = JSON.parse(raw);
    if (
      typeof parsed.host !== "string" ||
      !Number.isInteger(parsed.port) ||
      typeof parsed.database !== "string" ||
      typeof parsed.user !== "string"
    ) {
      throw new Error("저장된 PostgreSQL 연결 설정 형식이 올바르지 않습니다.");
    }
    storedSettings = parsed;
    if (parsed.encryptedPassword && safeStorage.isEncryptionAvailable()) {
      savedPassword = safeStorage.decryptString(
        Buffer.from(parsed.encryptedPassword, "base64")
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
}

function requirePool(): Pool {
  if (!pool) {
    throw new Error("먼저 로컬 PostgreSQL 데이터베이스에 연결해 주세요.");
  }
  return pool;
}

async function initializeSchema(connectionPool: Pool): Promise<void> {
  await connectionPool.query(`
    CREATE TABLE IF NOT EXISTS members (
      id BIGSERIAL PRIMARY KEY,
      member_number CHAR(4) NOT NULL UNIQUE
        CHECK (member_number ~ '^[0-9]{4}$'),
      name VARCHAR(100) NOT NULL,
      phone VARCHAR(30) NOT NULL DEFAULT '',
      starts_on DATE NOT NULL,
      expires_on DATE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK (starts_on <= expires_on)
    );
    CREATE INDEX IF NOT EXISTS members_name_idx ON members (name);
    CREATE TABLE IF NOT EXISTS check_ins (
      id BIGSERIAL PRIMARY KEY,
      member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      checked_in_date DATE NOT NULL,
      checked_in_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (member_id, checked_in_date)
    );
  `);
}

function mapMember(row: Record<string, unknown>): Member {
  return {
    id: Number(row.id),
    memberNumber: String(row.member_number).trim(),
    name: String(row.name),
    phone: String(row.phone ?? ""),
    startsOn: String(row.starts_on).slice(0, 10),
    expiresOn: String(row.expires_on).slice(0, 10),
    remainingDays: Number(row.remaining_days),
    active: Boolean(row.active),
    scheduled: Boolean(row.scheduled)
  };
}

function registerHandlers(): void {
  ipcMain.handle("settings:get", () => publicSettings());

  ipcMain.handle("database:connect", async (_event, input: DatabaseSettings) => {
    validateSettings(input);
    const password = input.password || savedPassword;
    const nextPool = new Pool({
      host: input.host,
      port: input.port,
      database: input.database,
      user: input.user,
      password,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      ssl: false
    });

    try {
      await nextPool.query("SELECT 1");
      await initializeSchema(nextPool);
      await saveSettings({ ...input, password });
      const previousPool = pool;
      if (previousPool) await previousPool.end();
      pool = nextPool;
      return;
    } catch (error) {
      await nextPool.end();
      throw new Error(
        `PostgreSQL 연결에 실패했습니다: ${
          error instanceof Error ? error.message : "알 수 없는 오류"
        }`
      );
    }
  });

  ipcMain.handle("members:list", async (_event, search: string) => {
    const result = await requirePool().query(
      `SELECT id, member_number, name, phone, starts_on, expires_on,
              GREATEST(expires_on - GREATEST($2::date, starts_on), 0)::int AS remaining_days,
              starts_on <= $2::date AND expires_on >= $2::date AS active,
              starts_on > $2::date AS scheduled
       FROM members
       WHERE $1 = '' OR name ILIKE '%' || $1 || '%'
          OR member_number::text ILIKE '%' || $1 || '%'
          OR phone ILIKE '%' || $1 || '%'
       ORDER BY name, member_number`,
      [search.trim(), localDate()]
    );
    return result.rows.map(mapMember);
  });

  ipcMain.handle("members:save", async (_event, input: MemberInput) => {
    validateMember(input);
    const db = requirePool();
    const values = [
      input.memberNumber,
      input.name.trim(),
      input.phone.trim(),
      input.startsOn,
      input.expiresOn
    ];
    const query = input.id
      ? `UPDATE members
         SET member_number = $1, name = $2, phone = $3, starts_on = $4,
             expires_on = $5, updated_at = CURRENT_TIMESTAMP
         WHERE id = $6
         RETURNING id, member_number, name, phone, starts_on, expires_on,
                   GREATEST(expires_on - GREATEST($7::date, starts_on), 0)::int AS remaining_days,
                   starts_on <= $7::date AND expires_on >= $7::date AS active,
                   starts_on > $7::date AS scheduled`
      : `INSERT INTO members (member_number, name, phone, starts_on, expires_on)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, member_number, name, phone, starts_on, expires_on,
                   GREATEST(expires_on - GREATEST($6::date, starts_on), 0)::int AS remaining_days,
                   starts_on <= $6::date AND expires_on >= $6::date AS active,
                   starts_on > $6::date AS scheduled`;
    const params = input.id
      ? [...values, input.id, localDate()]
      : [...values, localDate()];
    try {
      const result = await db.query(query, params);
      if (!result.rows[0]) throw new Error("회원 정보를 찾을 수 없습니다.");
      return mapMember(result.rows[0]);
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new Error("이미 사용 중인 회원번호입니다. 다른 번호를 입력해 주세요.");
      }
      throw error;
    }
  });

  ipcMain.handle("members:delete", async (_event, id: number) => {
    if (!Number.isInteger(id) || id < 1) throw new Error("회원 정보를 확인해 주세요.");
    const result = await requirePool().query("DELETE FROM members WHERE id = $1", [id]);
    if (result.rowCount !== 1) throw new Error("삭제할 회원을 찾을 수 없습니다.");
  });

  ipcMain.handle("members:lookup", async (_event, memberNumber: string) => {
    if (!/^\d{4}$/.test(memberNumber)) {
      throw new Error("회원번호 4자리를 입력해 주세요.");
    }
    const db = requirePool();
    const today = localDate();
    const result = await db.query(
      `SELECT id, name, starts_on,
              GREATEST(expires_on - GREATEST($2::date, starts_on), 0)::int AS remaining_days,
              starts_on <= $2::date AND expires_on >= $2::date AS active,
              starts_on > $2::date AS scheduled
       FROM members WHERE member_number = $1`,
      [memberNumber, today]
    );
    const row = result.rows[0];
    if (!row) return { found: false };

    let alreadyCheckedInToday = false;
    if (row.active) {
      const checkIn = await db.query(
        `INSERT INTO check_ins (member_id, checked_in_date)
         VALUES ($1, $2::date)
         ON CONFLICT (member_id, checked_in_date) DO NOTHING
         RETURNING id`,
        [row.id, today]
      );
      alreadyCheckedInToday = checkIn.rowCount === 0;
    }
    return {
      found: true,
      name: String(row.name),
      remainingDays: Number(row.remaining_days),
      active: Boolean(row.active),
      scheduled: Boolean(row.scheduled),
      startsOn: String(row.starts_on).slice(0, 10),
      alreadyCheckedInToday
    };
  });
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: "#f4f6f9",
    title: "LocalCenter",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const devServer = process.env.VITE_DEV_SERVER_URL;
  if (devServer) {
    void window.loadURL(devServer);
  } else {
    void window.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(async () => {
  try {
    await loadSettings();
    registerHandlers();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  } catch (error) {
    dialog.showErrorBox(
      "LocalCenter 시작 오류",
      error instanceof Error ? error.message : "앱 설정을 불러오지 못했습니다."
    );
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  void pool?.end();
});
