// Koneksi HP sering putus sebentar. Jadi unduhan yang gagal dicoba lagi sebelum menyerah.
export async function retry(task, waits = [600, 1800, 4000]) {
  for (let i = 0; ; i++) {
    try { return await task(i); } catch (err) {
      if (i >= waits.length) throw err;
      await new Promise((ok) => { setTimeout(ok, waits[i]); });
    }
  }
}
