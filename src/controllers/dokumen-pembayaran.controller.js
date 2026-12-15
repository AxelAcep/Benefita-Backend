const { Prisma } = require("@prisma/client");
const { namaInstansiPeserta } = require("../lib/nama-instansi");
const prisma = require("../lib/prisma");
const ROMAN=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
const moneyFields=['harga','ppn','diskon','total','dibayar','subtotal','pph23'];
// Invoice (permintaan Finance 27-11-26): Pembayaran saat Penyimpanan = Biaya × Jumlah Peserta − Diskon,
// PPh 23 = 2% darinya (boleh diubah), Total Tagihan = Pembayaran saat Penyimpanan − PPh 23.
const PPH23=0.02;
const hitungInvoice=(harga,jumlah,diskon)=>{const subtotal=Math.max(0,harga*jumlah-diskon);const pph23=Math.round(subtotal*PPH23);return{subtotal,pph23,total:subtotal-pph23};};
const textFields=['noPO','namaPeserta','instansi','alamat','kode','judul','kota','periode','administrasi','jabatan'];
const wibDate=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(date);
const dateLabel=date=>date?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'long'}).format(date):'';
const fail=(status,message)=>{const e=new Error(message);e.status=status;throw e;};
const handle=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){if(!e.status)console.error('[dokumen-pembayaran]',e.message);res.status(e.status||500).json({message:e.status?e.message:'Gagal memproses dokumen pembayaran.'});}};
function params(req){const id=Number(req.params.id),jenis=req.params.jenis;if(!Number.isSafeInteger(id)||id<1||!['invoice','kwitansi'].includes(jenis))fail(400,'Peserta/jenis dokumen tidak valid.');return{id,jenis,noJadwal:req.params.noJadwal};}
async function peserta(db,par){const p=await db.pesertaTraining.findFirst({where:{id:par.id,noJadwal:par.noJadwal},include:{perusahaan:true,jadwalTraining:true}});if(!p)fail(404,'Peserta tidak terdaftar pada jadwal ini.');return p;}
function draft(p,jenis){const j=p.jadwalTraining;return{
  nomor:(jenis==='invoice'?p.noInvoice:p.noKwitansi)||'',tanggal:jenis==='invoice'&&p.tanggalInvoice?wibDate(p.tanggalInvoice):jenis==='kwitansi'&&p.tglBayar?wibDate(p.tglBayar):wibDate(),
  noPO:'',namaPeserta:p.nama,instansi:namaInstansiPeserta(p)||'',alamat:p.perusahaan?.alamat||p.alamat||'',
  kode:j.kodePelatihan,judul:j.judulLengkap,kota:j.kota,periode:[...new Set([dateLabel(j.tglMulai),dateLabel(j.tglSelesai)].filter(Boolean))].join(' – '),
  harga:String(p.biaya??j.biaya??0),ppn:String(p.ppn??0),diskon:String(p.diskon??0),total:String(p.hargaTotal??0),dibayar:String(p.bayar??0),administrasi:'',jabatan:'',
  jumlahPeserta:'1',subtotal:'0',pph23:'0',
};}
const NILAI_INVOICE=['harga','ppn','diskon','total','jumlahPeserta','subtotal','pph23'];
function draftLengkap(p,jenis,invoice){const d=draft(p,jenis);const h=hitungInvoice(Number(d.harga),1,Number(d.diskon));
  d.subtotal=String(h.subtotal);d.pph23=String(h.pph23);
  // Total yang sudah tersimpan (dari invoice) dipakai bila ada; selain itu hitung dengan rumus baru.
  if(jenis==='invoice'||!(Number(d.total)>0))d.total=String(h.total);
  // Kwitansi mengikuti nilai invoice yang tersimpan (jumlah peserta, PPh 23, total).
  if(jenis==='kwitansi'&&invoice?.data)for(const f of NILAI_INVOICE)if(invoice.data[f]!==undefined)d[f]=String(invoice.data[f]);
  // Kwitansi: Uang Diterima terisi total tagihan supaya bisa langsung disimpan.
  if(jenis==='kwitansi'&&!(Number(d.dibayar)>0))d.dibayar=d.total;
  return d;}
function output(p,jenis,doc,invoice){const base=draftLengkap(p,jenis,invoice);return{dokumen:doc?{id:doc.id,nomor:doc.nomor,versi:doc.versi}:null,isian:doc?{...base,...doc.data,nomor:doc.nomor,tanggal:doc.tanggal.toISOString().slice(0,10)}:base};}
function validate(input){if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Isian dokumen tidak valid.');const data={};
  for(const field of textFields){if(typeof input[field]!=='string'||input[field].length>5000)fail(400,`Isian ${field} tidak valid.`);data[field]=input[field].trim();}
  for(const field of moneyFields){if(['subtotal','pph23'].includes(field)&&(input[field]===undefined||input[field]===null)){data[field]='0';continue;}if(!['string','number'].includes(typeof input[field])||String(input[field]).trim()==='')fail(400,`Nominal ${field} wajib diisi.`);const n=Number(input[field]);if(!Number.isSafeInteger(n)||n<0||n>2147483647)fail(400,`Nominal ${field} harus rupiah bulat, 0–2.147.483.647.`);data[field]=String(n);}
  const jumlah=Number(input.jumlahPeserta??1);if(!Number.isSafeInteger(jumlah)||jumlah<1||jumlah>1000)fail(400,'Jumlah peserta harus bilangan bulat 1–1000.');data.jumlahPeserta=String(jumlah);
  const tanggal=input.tanggal;if(typeof tanggal!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(tanggal)||!Number.isFinite(Date.parse(tanggal+'T00:00:00Z'))||new Date(tanggal+'T00:00:00Z').toISOString().slice(0,10)!==tanggal)fail(400,'Tanggal dokumen tidak valid (2000–2099).');
  if(!data.namaPeserta||!data.instansi)fail(400,'Nama peserta dan instansi wajib diisi.');data.tanggal=tanggal;return data;
}
const invoiceDoc=(db,p,jenis)=>jenis==='kwitansi'?db.dokumenPembayaran.findUnique({where:{pesertaTrainingId_jenis:{pesertaTrainingId:p.id,jenis:'invoice'}}}):null;
const getDokumenPembayaran=handle(async(req,res)=>{const par=params(req),p=await peserta(prisma,par);const doc=await prisma.dokumenPembayaran.findUnique({where:{pesertaTrainingId_jenis:{pesertaTrainingId:p.id,jenis:par.jenis}}});res.json({data:output(p,par.jenis,doc,await invoiceDoc(prisma,p,par.jenis))});});
const saveDokumenPembayaran=handle(async(req,res)=>{
  const par=params(req),versi=req.body?.versi;if(!req.user?.pegawaiId)fail(403,'Akun belum terhubung ke pegawai.');if(!Number.isSafeInteger(versi)||versi<0)fail(400,'Versi dokumen tidak valid.');
  const input=validate(req.body?.isian);
  if(par.jenis==='invoice'){
    // Pembayaran saat Penyimpanan dan Total dihitung ulang di server; PPh 23 boleh diubah (mis. klien tidak memotong).
    const h=hitungInvoice(Number(input.harga),Number(input.jumlahPeserta),Number(input.diskon));
    if(Number(input.pph23)>h.subtotal)fail(400,'PPh 23 tidak boleh melebihi Pembayaran saat Penyimpanan.');
    input.subtotal=String(h.subtotal);input.total=String(h.subtotal-Number(input.pph23));
    if(Number(input.total)<=0)fail(400,'Total invoice harus lebih dari nol.');
  }
  if(par.jenis==='kwitansi'&&Number(input.dibayar)<=0)fail(400,'Isi jumlah uang yang benar-benar diterima, lebih dari nol.');
  const result=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('billing-peserta'),${par.id}::integer)`;
    const p=await peserta(tx,par),existing=await tx.dokumenPembayaran.findUnique({where:{pesertaTrainingId_jenis:{pesertaTrainingId:p.id,jenis:par.jenis}}});
    if((existing?.versi??0)!==versi)fail(409,'Dokumen sudah berubah. Muat ulang sebelum menyimpan.');
    const legacy=String(par.jenis==='invoice'?p.noInvoice||'':p.noKwitansi||'').trim(),prefix=par.jenis==='invoice'?'INV':'KWT';
    let nomor=existing?.nomor||(new RegExp(`^\\d+/${prefix}/`).test(legacy)?legacy:null),nomorUnik=existing?.nomorUnik??null;
    if(!nomor){const[year,month]=input.tanggal.split('-').map(Number);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`billing:${par.jenis}`}),${year}::integer)`;
      const column=par.jenis==='invoice'?Prisma.raw('"noInvoice"'):Prisma.raw('"noKwitansi"');
      const[last]=await tx.$queryRaw`SELECT COALESCE(MAX(SUBSTRING(${column} FROM '^([0-9]+)')::integer),0)::int AS nomor FROM "benefita"."peserta_training" WHERE ${column} ~ ${`/(${String(year).slice(-2)}|${year})$`}`;
      const counter=await tx.counterDokumenPembayaran.findUnique({where:{jenis_tahun:{jenis:par.jenis,tahun:year}}});
      const next=Math.max(counter?.nomor??0,last.nomor)+1;
      await tx.counterDokumenPembayaran.upsert({where:{jenis_tahun:{jenis:par.jenis,tahun:year}},create:{jenis:par.jenis,tahun:year,nomor:next},update:{nomor:next}});
      nomor=`${String(next).padStart(4,'0')}/${prefix}/${p.jadwalTraining.jenisTraining}-${p.jadwalTraining.kodePelatihan}/${ROMAN[month-1]}/${String(year).slice(-2)}`;nomorUnik=nomor;
    }
    const data={...input,nomor,kode:p.jadwalTraining.kodePelatihan};
    if(par.jenis==='invoice')data.dibayar=String(p.bayar??0);
    const invoice=await invoiceDoc(tx,p,par.jenis);
    if(par.jenis==='kwitansi'){const base=draftLengkap(p,par.jenis,invoice);for(const field of NILAI_INVOICE)data[field]=base[field];}
    const tanggal=new Date(input.tanggal+'T00:00:00Z');
    const doc=existing?await tx.dokumenPembayaran.update({where:{id:existing.id},data:{data,tanggal,versi:{increment:1},diubahOlehId:req.user.userId}})
      :await tx.dokumenPembayaran.create({data:{pesertaTrainingId:p.id,jenis:par.jenis,nomor,nomorUnik,tanggal,data,dibuatOlehId:req.user.userId,diubahOlehId:req.user.userId}});
    await tx.pesertaTraining.update({where:{id:p.id},data:{updateOleh:req.user.pegawaiId,...(par.jenis==='invoice'?{
      noInvoice:nomor,tanggalInvoice:tanggal,biaya:Number(data.harga),diskon:Number(data.diskon),ppn:Number(data.ppn),hargaTotal:Number(data.total),
    }:{noKwitansi:nomor,bayar:Number(data.dibayar),tglBayar:new Date(input.tanggal+'T00:00:00+07:00')})},});
    return output(p,par.jenis,doc,invoice);
  });
  res.json({data:result});
});
module.exports={getDokumenPembayaran,saveDokumenPembayaran};
