const {PrismaClient,Prisma}=require('@prisma/client');
const prisma=new PrismaClient();
const ROMAN=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
const moneyFields=['harga','ppn','diskon','total','dibayar'];
const textFields=['noPO','namaPeserta','instansi','alamat','kode','judul','kota','periode','administrasi','jabatan'];
const wibDate=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(date);
const dateLabel=date=>date?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'long'}).format(date):'';
const fail=(status,message)=>{const e=new Error(message);e.status=status;throw e;};
const handle=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){if(!e.status)console.error('[dokumen-pembayaran]',e.message);res.status(e.status||500).json({message:e.status?e.message:'Gagal memproses dokumen pembayaran.'});}};
function params(req){const id=Number(req.params.id),jenis=req.params.jenis;if(!Number.isSafeInteger(id)||id<1||!['invoice','kwitansi'].includes(jenis))fail(400,'Peserta/jenis dokumen tidak valid.');return{id,jenis,noJadwal:req.params.noJadwal};}
async function peserta(db,par){const p=await db.pesertaTraining.findFirst({where:{id:par.id,noJadwal:par.noJadwal},include:{perusahaan:true,jadwalTraining:true}});if(!p)fail(404,'Peserta tidak terdaftar pada jadwal ini.');return p;}
function draft(p,jenis){const j=p.jadwalTraining;return{
  nomor:(jenis==='invoice'?p.noInvoice:p.noKwitansi)||'',tanggal:jenis==='invoice'&&p.tanggalInvoice?wibDate(p.tanggalInvoice):jenis==='kwitansi'&&p.tglBayar?wibDate(p.tglBayar):wibDate(),
  noPO:'',namaPeserta:p.nama,instansi:p.perusahaan?.company||p.namaPerusahaan||p.instansi||'',alamat:p.perusahaan?.alamat||p.alamat||'',
  kode:j.kodePelatihan,judul:j.judulLengkap,kota:j.kota,periode:[...new Set([dateLabel(j.tglMulai),dateLabel(j.tglSelesai)].filter(Boolean))].join(' – '),
  harga:String(p.biaya??j.biaya??0),ppn:String(p.ppn??0),diskon:String(p.diskon??0),total:String(p.hargaTotal??0),dibayar:String(p.bayar??0),administrasi:'',jabatan:'',
};}
function output(p,jenis,doc){return{dokumen:doc?{id:doc.id,nomor:doc.nomor,versi:doc.versi}:null,isian:doc?{...doc.data,nomor:doc.nomor,tanggal:doc.tanggal.toISOString().slice(0,10)}:draft(p,jenis)};}
function validate(input){if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Isian dokumen tidak valid.');const data={};
  for(const field of textFields){if(typeof input[field]!=='string'||input[field].length>5000)fail(400,`Isian ${field} tidak valid.`);data[field]=input[field].trim();}
  for(const field of moneyFields){if(!['string','number'].includes(typeof input[field])||String(input[field]).trim()==='')fail(400,`Nominal ${field} wajib diisi.`);const n=Number(input[field]);if(!Number.isSafeInteger(n)||n<0||n>2147483647)fail(400,`Nominal ${field} harus rupiah bulat, 0–2.147.483.647.`);data[field]=String(n);}
  const tanggal=input.tanggal;if(typeof tanggal!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(tanggal)||!Number.isFinite(Date.parse(tanggal+'T00:00:00Z'))||new Date(tanggal+'T00:00:00Z').toISOString().slice(0,10)!==tanggal)fail(400,'Tanggal dokumen tidak valid (2000–2099).');
  if(!data.namaPeserta||!data.instansi)fail(400,'Nama peserta dan instansi wajib diisi.');data.tanggal=tanggal;return data;
}
const getDokumenPembayaran=handle(async(req,res)=>{const par=params(req),p=await peserta(prisma,par);const doc=await prisma.dokumenPembayaran.findUnique({where:{pesertaTrainingId_jenis:{pesertaTrainingId:p.id,jenis:par.jenis}}});res.json({data:output(p,par.jenis,doc)});});
const saveDokumenPembayaran=handle(async(req,res)=>{
  const par=params(req),versi=req.body?.versi;if(!req.user?.pegawaiId)fail(403,'Akun belum terhubung ke pegawai.');if(!Number.isSafeInteger(versi)||versi<0)fail(400,'Versi dokumen tidak valid.');
  const input=validate(req.body?.isian);
  if(par.jenis==='invoice'&&Number(input.total)<=0)fail(400,'Total invoice harus lebih dari nol.');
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
    else{const base=draft(p,par.jenis);for(const field of ['harga','ppn','diskon','total'])data[field]=base[field];}
    const tanggal=new Date(input.tanggal+'T00:00:00Z');
    const doc=existing?await tx.dokumenPembayaran.update({where:{id:existing.id},data:{data,tanggal,versi:{increment:1},diubahOlehId:req.user.userId}})
      :await tx.dokumenPembayaran.create({data:{pesertaTrainingId:p.id,jenis:par.jenis,nomor,nomorUnik,tanggal,data,dibuatOlehId:req.user.userId,diubahOlehId:req.user.userId}});
    await tx.pesertaTraining.update({where:{id:p.id},data:{updateOleh:req.user.pegawaiId,...(par.jenis==='invoice'?{
      noInvoice:nomor,tanggalInvoice:tanggal,biaya:Number(data.harga),diskon:Number(data.diskon),ppn:Number(data.ppn),hargaTotal:Number(data.total),
    }:{noKwitansi:nomor,bayar:Number(data.dibayar),tglBayar:new Date(input.tanggal+'T00:00:00+07:00')})},});
    return output(p,par.jenis,doc);
  });
  res.json({data:result});
});
module.exports={getDokumenPembayaran,saveDokumenPembayaran};
