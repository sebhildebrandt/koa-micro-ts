// ==================================================================================
// log.ts
// ----------------------------------------------------------------------------------
// Description:   console.log (color) library - configurable output levels
//                for Node.js
// Copyright:     (c) 2025
// Author:        Sebastian Hildebrandt
// ----------------------------------------------------------------------------------
// Contributors:  -
// ----------------------------------------------------------------------------------
// Usage:
//
// import { logger, logLevel, logOptions } from './log';
// const log = logger(options);
// log.trace('Hello World');
//
// configurable output levels:
// log can handle different types of configuration parameter
//
// parameter type example
// -------------------------------------
// number     the lower, the fewer output ...
// 0: nothing, 1: error only, 2: + warnings, 3: + trace
// 4: +info, 5: +http, 6: +note, 7: all (+ light, +log)
// ----------------------------------------------------------------------------------
// License:       MIT
// ==================================================================================

/**
 * ==================================================
 * Module Dependencies
 * ==================================================
 */

import {
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';
import readline from 'node:readline';
import * as zlib from 'node:zlib';

const Reset = '\x1b[0m';
const Bright = '\x1b[1m';
const Dim = '\x1b[2m';

const FgRed = '\x1b[31m';
const FgGreen = '\x1b[32m';
const FgYellow = '\x1b[33m';
const FgBlue = '\x1b[34m';
const FgCyan = '\x1b[36m';
const FgWhite = '\x1b[37m';

const chalk = {
  white(s: string) {
    return Bright + FgWhite + s + Reset;
  },
  grey(s: string) {
    return FgWhite + s + Reset;
  },
  dark(s: string) {
    return Dim + FgWhite + s + Reset;
  },
  blue(s: string) {
    return Bright + FgBlue + s + Reset;
  },
  green(s: string) {
    return FgGreen + s + Reset;
  },
  cyan(s: string) {
    return FgCyan + s + Reset;
  },
  yellow(s: string) {
    return FgYellow + s + Reset;
  },
  red(s: string) {
    return FgRed + s + Reset;
  },
};

const LogLevels = {
  none: 0,
  error: 1,
  warn: 2,
  trace: 3,
  info: 4,
  http: 5,
  note: 6,
  all: 7,
};

// message type -> label, color and the minimum log level that prints it
const types: Record<number, { label: string; color: (s: string) => string; minLevel: number }> = {
  1: { label: 'ERROR', color: chalk.red, minLevel: LogLevels.error },
  2: { label: 'WARN', color: chalk.yellow, minLevel: LogLevels.warn },
  3: { label: 'TRACE', color: chalk.blue, minLevel: LogLevels.trace },
  4: { label: 'INFO', color: chalk.green, minLevel: LogLevels.info },
  5: { label: 'HTTP', color: chalk.green, minLevel: LogLevels.http },
  6: { label: 'NOTE', color: chalk.cyan, minLevel: LogLevels.note },
  7: { label: 'LOG', color: chalk.grey, minLevel: LogLevels.all },
  8: { label: 'LOG', color: chalk.white, minLevel: LogLevels.all },
};

interface iLogOptions {
  level?: number;
  logTimestamp?: boolean;
  logType?: boolean;
  logFileName?: string;
  logPath?: string;
  logFileMaxSize?: number | string;
  logFileMaxHistory?: number;
  logFileZipHistory?: boolean;
}

const calcMacSize = (val: string | number): number => {
  let result = 0;
  if (typeof val === 'string') {
    result = parseInt(val, 10);
    if (val.endsWith('k')) {
      result = result * 1024;
    }
    if (val.endsWith('m')) {
      result = result * 1024 * 1024;
    }
    if (val.endsWith('g')) {
      result = result * 1024 * 1024 * 1024;
    }
  }
  if (typeof val === 'number') {
    result = val;
  }
  return result;
};

// shortcut: sync gzip blocks the event loop once per rotation (a few ms per MB), move to a worker for very large log files
const zipFile = (source: string, destination: string) => {
  try {
    writeFileSync(destination, zlib.gzipSync(readFileSync(source)));
    rmSync(source);
  } catch (err: any) {
    // keep the uncompressed file: no log lines lost, no crash
    console.error(`log rotation: could not compress ${source}: ${err.message}`);
  }
};

class Logger {
  private logToFile = false;
  private logTimestamp = true;
  private logType = true;
  private logSize = 0;
  private logFileName = '';
  private logFileNameFull = '';
  private logFd?: number;
  private logFdIno = 0;
  private logFdChecked = 0;
  private logPath = '';
  private logFileMaxSize = 0;
  private logFileMaxHistory = 12;
  private logFileZipHistory = false;
  private logFileExtHistory = '';

  private level = LogLevels.all;

  constructor(options?: iLogOptions) {
    this.level = options && (options.level || options.level === 0) ? options.level : LogLevels.all;
    this.logTimestamp = options ? (options.logTimestamp !== undefined ? options.logTimestamp : true) : true;
    this.logType = options ? (options.logType !== undefined ? options.logType : true) : true;
    this.logFileName = options?.logFileName ? options.logFileName : this.logFileName;
    this.logPath = options?.logPath ? options.logPath : this.logPath;
    this.logFileMaxSize =
      options && options.logFileMaxSize !== undefined ? calcMacSize(options.logFileMaxSize) : this.logFileMaxSize;
    this.logFileMaxHistory = options?.logFileMaxHistory ? options.logFileMaxHistory : this.logFileMaxHistory;
    this.logFileZipHistory =
      options && options.logFileZipHistory !== undefined ? options.logFileZipHistory : this.logFileZipHistory;
    this.logFileExtHistory = this.logFileZipHistory ? '.gz' : '';

    if (this.logFileName) {
      // log to file
      this.logToFile = true;
      if (this.logPath) {
        mkdirSync(this.logPath, { recursive: true });
      }
      this.logFileNameFull = join(this.logPath, `${this.logFileName}.log`);
      this.openLogFile();
    }
  }

  // one open file descriptor instead of open/write/close per line
  private openLogFile() {
    if (this.logFd !== undefined) {
      closeSync(this.logFd);
      // never keep a closed fd: the OS may hand the number to another file or socket
      this.logFd = undefined;
    }
    this.logFd = openSync(this.logFileNameFull, 'a');
    const { ino, size } = fstatSync(this.logFd);
    this.logFdIno = ino;
    this.logSize = size;
    this.logFdChecked = Date.now();
  }

  private append(msg: string) {
    // reopen at most once per second if the file was moved or deleted externally (e.g. logrotate)
    if (this.logFd === undefined || Date.now() - this.logFdChecked > 1000) {
      this.logFdChecked = Date.now();
      let ino = -1;
      try {
        ino = statSync(this.logFileNameFull).ino;
      } catch { }
      if (this.logFd === undefined || ino !== this.logFdIno) {
        this.openLogFile();
      }
    }
    writeSync(this.logFd as number, msg);
    this.logSize += Buffer.byteLength(msg);
  }

  checkLogRotate() {
    // check size
    if (this.logFileMaxSize && this.logSize >= this.logFileMaxSize) {
      closeSync(this.logFd as number);
      this.logFd = undefined;
      try {
        this.rotateFilesSync();
        if (this.logFileZipHistory) {
          // zip file
          const zipFileName = join(this.logPath, `${this.logFileName}.1.log.gz`);
          const zipFileSource = join(this.logPath, `${this.logFileName}.0.log`);
          renameSync(this.logFileNameFull, zipFileSource);
          zipFile(zipFileSource, zipFileName);
        } else {
          const newFileName = join(this.logPath, `${this.logFileName}.1.log`);
          renameSync(this.logFileNameFull, newFileName);
        }
      } catch (err: any) {
        // keep appending to the current file, next attempt after another logFileMaxSize bytes
        console.error(`log rotation failed: ${err.message}`);
      }
      this.openLogFile();
      this.logSize = 0;
    }
  }

  rotateFilesSync() {
    for (let i = this.logFileMaxHistory; i >= 1; i--) {
      const oldFilename = join(this.logPath, `${this.logFileName}.${i}.log${this.logFileExtHistory}`);
      const newFilename = join(this.logPath, `${this.logFileName}.${i + 1}.log${this.logFileExtHistory}`);
      if (existsSync(oldFilename)) {
        if (i === this.logFileMaxHistory) {
          rmSync(oldFilename);
        } else {
          renameSync(oldFilename, newFilename);
        }
      }
    }
  }

  private write(type: number, msg = '', forceTimestamp?: boolean, forceLogtype?: boolean) {
    if (this.level < (types[type]?.minLevel ?? LogLevels.all)) {
      return;
    }
    const logMsg = this.formatMessage(type, forceTimestamp ?? this.logTimestamp, forceLogtype ?? this.logType, msg);
    if (this.logToFile) {
      try {
        this.append(logMsg);
      } catch (err: any) {
        // a broken log file must never fail the request that logs
        console.error(`log file not writable (${err.message}): ${logMsg.trimEnd()}`);
        return;
      }
      try {
        this.checkLogRotate();
      } catch (err: any) {
        console.error(`log file could not be reopened: ${err.message}`);
      }
    } else {
      console.log(logMsg);
    }
  }

  log = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(8, msg, forceTimestamp, forceLogtype);
  light = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(7, msg, forceTimestamp, forceLogtype);
  note = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(6, msg, forceTimestamp, forceLogtype);
  http = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(5, msg, forceTimestamp, forceLogtype);
  info = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(4, msg, forceTimestamp, forceLogtype);
  trace = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(3, msg, forceTimestamp, forceLogtype);
  warn = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(2, msg, forceTimestamp, forceLogtype);
  error = (msg?: string, forceTimestamp?: boolean, forceLogtype?: boolean) => this.write(1, msg, forceTimestamp, forceLogtype);

  clear = (num: number) => {
    // clears given lines of numbers in console
    if (!num) {
      num = 1;
    }
    for (let i = 0; i < num; i++) {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      readline.moveCursor(process.stdout, 0, -1);
      readline.clearLine(process.stdout, 0);
    }
  };

  logLevel = () => {
    return this.level;
  };

  private formatMessage = (type: number, forceTimestamp: boolean, forceLogtype: boolean, msg: string) => {
    const t = types[type];
    let level = '';
    let timestamp = '';
    if (forceLogtype && t) {
      level = (this.logToFile ? t.label : t.color(t.label)) + ' '.repeat(7 - t.label.length);
    }
    if (forceTimestamp) {
      const now = new Date();
      const pad = (n: number) => `0${n}`.slice(-2);
      timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    }
    const divider = this.logToFile ? '| ' : chalk.dark('| ');
    const header = (timestamp ? `${timestamp} ${divider}` : '') + (level ? `${level}${divider}` : '');

    if (!level && !this.logToFile && t) {
      msg = t.color(msg);
    }

    return header + msg + (this.logToFile ? '\n' : '');
  };
}

export { type iLogOptions, Logger, LogLevels };
