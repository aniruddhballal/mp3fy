const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const typescript = require('typescript');
class TestDatabase {
  constructor() { this.db = new DatabaseSync(':memory:'); }
  async execAsync(sql) { this.db.exec(sql); }
  async runAsync(sql, ...args) { this.db.prepare(sql).run(...(Array.isArray(args[0]) ? args[0] : args)); }
  async getFirstAsync(sql, ...args) { return this.db.prepare(sql).get(...(Array.isArray(args[0]) ? args[0] : args)) ?? null; }
  async getAllAsync(sql, ...args) { return this.db.prepare(sql).all(...(Array.isArray(args[0]) ? args[0] : args)); }
  async withExclusiveTransactionAsync(task) {
    this.db.exec('BEGIN IMMEDIATE');
    try { await task(this); this.db.exec('COMMIT'); }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}

const source = fs.readFileSync(path.join(__dirname, '../..', 'src', 'features', 'wrapped', 'wrappedStore.ts'), 'utf8');
const javascript = typescript.transpileModule(source, { compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2020 } }).outputText;
const hashName = (name) => createHash('sha256').update(name.normalize('NFC').toLowerCase()).digest('hex');

function loadStore(database, Clock = Date) {
  const store = {};
  new Function('require', 'exports', 'Date', javascript)((id) => {
    if (id === '../../../shared/cloud-sync/protocol') {
      const protocol = {};
      const raw = fs.readFileSync(path.join(__dirname, '../..', 'shared/cloud-sync/protocol.ts'), 'utf8');
      new Function('exports', typescript.transpileModule(raw, { compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2020 } }).outputText)(protocol);
      return protocol;
    }
    if (id === 'expo-sqlite') return { openDatabaseAsync: async () => database };
    if (id === 'expo-crypto') return {
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
      digestStringAsync: async (_algorithm, value) => createHash('sha256').update(value).digest('hex'),
    };
    throw new Error(`Unexpected import: ${id}`);
  }, store, Clock);
  return store;
}


module.exports = { TestDatabase, loadStore, hashName };
