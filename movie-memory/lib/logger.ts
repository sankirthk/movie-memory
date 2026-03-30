import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { inspect } from "node:util";

type LogLevel = "debug" | "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

const logFilePath =
  process.env.APP_LOG_FILE ?? path.join(process.cwd(), "logs", "app.log");

let fileWriteChain = Promise.resolve();
let didReportFileError = false;

function normalizeValue(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  return value;
}

function serializeContext(context?: LogContext) {
  if (!context || Object.keys(context).length === 0) {
    return "";
  }

  return inspect(
    Object.fromEntries(
      Object.entries(context).map(([key, value]) => [key, normalizeValue(value)]),
    ),
    {
      breakLength: Infinity,
      compact: true,
      depth: 5,
    },
  );
}

async function appendLine(line: string) {
  await mkdir(path.dirname(logFilePath), { recursive: true });
  await appendFile(logFilePath, `${line}\n`, "utf8");
}

function writeToFile(line: string) {
  // Serialize writes so log lines stay in order under concurrent requests.
  fileWriteChain = fileWriteChain
    .then(() => appendLine(line))
    .catch((error) => {
      if (!didReportFileError) {
        didReportFileError = true;
        console.error("[logger] Failed to write log file", normalizeValue(error));
      }
    });
}

function log(level: LogLevel, message: string, context?: LogContext) {
  const timestamp = new Date().toISOString();
  const serializedContext = serializeContext(context);
  const line = serializedContext
    ? `${timestamp} [${level.toUpperCase()}] ${message} ${serializedContext}`
    : `${timestamp} [${level.toUpperCase()}] ${message}`;

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }

  writeToFile(line);
}

export const logger = {
  debug(message: string, context?: LogContext) {
    log("debug", message, context);
  },
  info(message: string, context?: LogContext) {
    log("info", message, context);
  },
  warn(message: string, context?: LogContext) {
    log("warn", message, context);
  },
  error(message: string, context?: LogContext) {
    log("error", message, context);
  },
  logFilePath,
};
