const key = (value) => String(value ?? "").trim().toUpperCase();

function getJudulMetadata(readTable) {
  const batches = new Map();
  for (const [table, codeField, batchField] of [["tabBatch","kode","Batch"],["tabjadwal","JadKode","JadBatch"]]) {
    for (const row of readTable(table)) {
      const code = key(row[codeField]), number = Number(row[batchField]);
      if (code && Number.isSafeInteger(number) && number > 0 && number <= 2147483647) {
        batches.set(code,Math.max(batches.get(code) || 0,number));
      }
    }
  }
  return new Map(readTable("tabjudul").map((row) => {
    const code = key(row.JudKode);
    const image = [row.Judjpg,row.JudjpgWA].map((v) => String(v ?? "").trim())
      .find((v) => /^[A-Za-z0-9_-]{20,}$/.test(v));
    return [code,{batch:batches.get(code) || 0,brosur:image ? `https://drive.google.com/file/d/${image}/view` : null,
      filePelLama:String(row.File_Pel ?? "").trim() || null}];
  }));
}

module.exports = { getJudulMetadata, key };
