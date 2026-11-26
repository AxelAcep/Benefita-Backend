/** Cadangkan nomor invoice/kwitansi MySQL, termasuk peserta yang belum termigrasi.
 * Tidak mengarang dokumen, pembayaran, atau mengubah nomor peserta.
 */
require("dotenv").config({quiet:true});
process.env.MYSQL_DUMP ||= require("node:path").join(__dirname,"..","old_production.sql");
const {readTable}=require("./lib/mysql-dump");
const {PrismaClient}=require("@prisma/client");
const p=new PrismaClient();
async function main(){
  const maxima=new Map();
  for(const row of readTable('tabpeserta'))for(const [jenis,field] of [['invoice','Pesinvoice'],['kwitansi','Peskwitansi']]){
    const text=String(row[field]??'').trim(),number=text.match(/^(\d+)\//),year=text.match(/\/(\d{2}|\d{4})$/);
    if(!number||!year)continue;
    const y=Number(year[1])+(year[1].length===2?2000:0),key=`${jenis}:${y}`;
    maxima.set(key,Math.max(maxima.get(key)||0,Number(number[1])));
  }
  for(const [key,nomor]of maxima){const[jenis,tahun]=key.split(':');
    await p.$executeRaw`INSERT INTO "benefita"."counter_dokumen_pembayaran"(jenis,tahun,nomor) VALUES(${jenis},${Number(tahun)},${nomor})
      ON CONFLICT(jenis,tahun) DO UPDATE SET nomor=GREATEST("counter_dokumen_pembayaran".nomor,EXCLUDED.nomor)`;
  }
  console.log('Counter nomor historis dicadangkan:',maxima.size);
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.$disconnect());
