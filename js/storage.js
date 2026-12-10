/* Capa de almacenamiento.
 *
 * Cada perfil se guarda en SU PROPIA clave, así los datos de un perfil nunca comparten
 * registro con los del otro. Hoy usa localStorage (con respaldo en memoria si el navegador
 * lo bloquea). Para sincronizar con una base de datos en la nube basta con implementar este
 * mismo contrato (loadMeta/saveMeta/loadProfile/saveProfile/removeProfile) y sustituir el
 * objeto `storage` exportado. Cada perfil y sesión llevan `updatedAt` para resolver
 * conflictos de sincronización en el futuro.
 */

const NS = 'entreno:v1:';
const KEY_META = `${NS}meta`;
const keyProfile = (id) => `${NS}profile:${id}`;

function localStorageWorks() {
  try {
    const k = `${NS}__probe`;
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export const storage = {
  kind: 'localStorage', // 'localStorage' | 'memory'
  persistent: null, // resultado de navigator.storage.persist() (null = desconocido)
  lastError: null,
  corruptKeys: [],
  _mem: new Map(),

  async init() {
    this.kind = localStorageWorks() ? 'localStorage' : 'memory';
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().then((ok) => { this.persistent = ok; }).catch(() => {});
      }
    } catch { /* sin soporte */ }
  },

  _read(key) {
    const raw = this.kind === 'localStorage' ? localStorage.getItem(key) : this._mem.get(key) ?? null;
    if (raw === null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      // Datos dañados: se conservan aparte para no perderlos y se empieza de cero.
      const rescue = `${NS}corrupt:${Date.now()}:${key.slice(NS.length)}`;
      try { if (this.kind === 'localStorage') localStorage.setItem(rescue, raw); } catch { /* sin espacio */ }
      this.corruptKeys.push(rescue);
      return null;
    }
  },

  _write(key, value) {
    try {
      const raw = JSON.stringify(value);
      if (this.kind === 'localStorage') localStorage.setItem(key, raw);
      else this._mem.set(key, raw);
      this.lastError = null;
      return true;
    } catch (e) {
      this.lastError = e;
      return false;
    }
  },

  loadMeta() { return this._read(KEY_META); },
  saveMeta(meta) { return this._write(KEY_META, meta); },
  loadProfile(id) { return this._read(keyProfile(id)); },
  saveProfile(profile) { return this._write(keyProfile(profile.id), profile); },
  removeProfile(id) {
    if (this.kind === 'localStorage') localStorage.removeItem(keyProfile(id));
    else this._mem.delete(keyProfile(id));
  },

  /** Copia de seguridad previa a una importación, para poder deshacerla. */
  saveSnapshot(obj) { return this._write(`${NS}snapshot-before-import`, obj); },
  loadSnapshot() { return this._read(`${NS}snapshot-before-import`); },
};
