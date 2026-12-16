// Anahtar bazlı asenkron kilit (aynı kaynak için işlemleri sıraya alır).
// Tek proses çalıştığı için basit bir zincir yeterlidir.

export class KeyedMutex {
  constructor() {
    this.map = new Map();
  }

  async runExclusive(key, fn) {
    const prev = this.map.get(key) || Promise.resolve();
    const tail = prev.then(fn);
    // Hata olsa bile zincirin devam edebilmesi için asla reddetmeyen bir söz sakla.
    this.map.set(
      key,
      tail.then(
        () => undefined,
        () => undefined,
      ),
    );
    return tail;
  }
}
