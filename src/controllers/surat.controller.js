const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const TYPES = { umum: "BNFT", marketing: "BNFT-MKT", lsp: "LSP" };
const ROMAN = ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"];
const include = { tujuan: { select: { noInduk:true,company:true } }, pengirim: { select: { id:true,nama:true } } };
const fail = (status,message) => { const e=new Error(message);e.status=status;throw e; };
const handle = fn => async(req,res) => { try { await fn(req,res); } catch(e) {
  if(!e.status) console.error('[surat]',e.message);
  res.status(e.status||500).json({message:e.status?e.message:'Gagal memproses permintaan nomor surat.'});
}};
const canMutate = (req,row) => req.user?.role==='SUPER_ADMIN' || Boolean(req.user?.pegawaiId && row.pengirimId===req.user.pegawaiId);
function format(row,req) {
  const { sumber, sumberKey, nomorUnik, deletedAt, ...data }=row;
  return {...data,tujuanNoInduk:row.tujuanNoInduk??row.tujuanNama??null,
    canEdit:canMutate(req,row),canDelete:canMutate(req,row)};
}
function id(req) { const n=Number(req.params.id);if(!Number.isSafeInteger(n)||n<1)fail(400,'ID surat tidak valid.');return n; }
function type(value) { if(typeof value!=='string'||!Object.hasOwn(TYPES,value))fail(400,'Tipe surat tidak valid.');return value; }
async function payload(body={},create=false) {
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Isi surat tidak valid.');
  const data={};
  if(create||body.keterangan!==undefined) {
    if(typeof body.keterangan!=='string'||!body.keterangan.trim()||body.keterangan.length>10000)fail(400,'Keterangan wajib diisi, maksimal 10000 karakter.');
    data.keterangan=body.keterangan.trim();
  }
  if(create||body.tujuanNoInduk!==undefined) {
    if(typeof body.tujuanNoInduk!=='string'||!body.tujuanNoInduk.trim()||body.tujuanNoInduk.length>255)fail(400,'Tujuan surat wajib diisi, maksimal 255 karakter.');
    const name=body.tujuanNoInduk.trim();
    const perusahaan=await prisma.tabPerusahaan.findUnique({where:{noInduk:name},select:{noInduk:true,company:true}});
    data.tujuanNoInduk=perusahaan?.noInduk??null;
    data.tujuanNama=perusahaan?.company||name;
  }
  return data;
}
const createPermintaanSurat=handle(async(req,res)=>{
  const tipe=type(req.body?.tipe);
  if(!req.user?.pegawaiId)fail(403,'Akun belum terhubung ke pegawai pengirim.');
  const data=await payload(req.body,true),now=new Date();
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'numeric'}).formatToParts(now);
  const year=Number(parts.find(p=>p.type==='year').value),month=Number(parts.find(p=>p.type==='month').value);
  const row=await prisma.$transaction(async tx=>{
    // Nomor tahunan per jenis: pembuatan paralel diserialkan dalam transaksi.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`surat:${tipe}`}),${year}::integer)`;
    const [last]=await tx.$queryRaw`SELECT COALESCE(MAX(SUBSTRING("noSurat" FROM '^([0-9]+)')::bigint),0)::text AS nomor
      FROM "benefita"."permintaan_nomor_surat" WHERE tipe=${tipe}::"benefita"."TipeSurat" AND "noSurat" LIKE ${`%/${year}`}`;
    const sequence=Number(last.nomor)+1;
    if(!Number.isSafeInteger(sequence))fail(409,'Urutan nomor surat tidak valid.');
    const noSurat=tipe==='lsp'
      ? `${String(sequence).padStart(3,'0')}/LSP/${ROMAN[month-1]}/${year}`
      : `${String(sequence).padStart(4,'0')}/${TYPES[tipe]}-${ROMAN[month-1]}/${year}`;
    return tx.permintaanNomorSurat.create({data:{...data,tipe,noSurat,nomorUnik:noSurat,tanggalKirim:now,pengirimId:req.user.pegawaiId},include});
  });
  res.status(201).json({success:true,data:format(row,req)});
});
const getListPermintaanSurat=handle(async(req,res)=>{
  const page=Number(req.query.page??1),limit=Number(req.query.limit??10),search=req.query.search??'';
  if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger((page-1)*limit)||typeof search!=='string')fail(400,'Parameter daftar surat tidak valid.');
  const contains={contains:search.trim(),mode:'insensitive'};
  const where={deletedAt:null,...(req.query.tipe?{tipe:type(req.query.tipe)}:{}),...(search.trim()?{OR:[
    {noSurat:contains},{keterangan:contains},{pengirimNama:contains},{pengirim:{nama:contains}},
    {tujuan:{company:contains}},{tujuanNama:contains},
  ]}:{})};
  const [total,rows]=await prisma.$transaction([
    prisma.permintaanNomorSurat.count({where}),
    prisma.permintaanNomorSurat.findMany({where,include,skip:(page-1)*limit,take:limit,orderBy:[{tanggalKirim:'desc'},{id:'desc'}]}),
  ],{isolationLevel:'RepeatableRead'});
  res.json({success:true,data:rows.map(r=>format(r,req)),pagination:{page,limit,total,totalPages:Math.max(1,Math.ceil(total/limit))}});
});
const getPermintaanSurat=handle(async(req,res)=>{
  const row=await prisma.permintaanNomorSurat.findFirst({where:{id:id(req),deletedAt:null},include});
  if(!row)fail(404,'Surat tidak ditemukan.');
  res.json({success:true,data:format(row,req)});
});
const updatePermintaanSurat=handle(async(req,res)=>{
  const row=await prisma.permintaanNomorSurat.findFirst({where:{id:id(req),deletedAt:null}});
  if(!row)fail(404,'Surat tidak ditemukan.');
  if(!canMutate(req,row))fail(403,'Hanya pengirim atau Super Admin yang boleh mengedit surat.');
  if(req.body?.noSurat!==undefined||(req.body?.tipe!==undefined&&req.body.tipe!==row.tipe))fail(400,'Nomor dan jenis surat tidak dapat diganti.');
  const data=await payload(req.body);
  const changed=await prisma.permintaanNomorSurat.updateMany({where:{id:row.id,deletedAt:null},data});
  if(!changed.count)fail(409,'Surat sudah berubah. Muat ulang daftar.');
  const result=await prisma.permintaanNomorSurat.findUnique({where:{id:row.id},include});
  res.json({success:true,data:format(result,req)});
});
const deletePermintaanSurat=handle(async(req,res)=>{
  const row=await prisma.permintaanNomorSurat.findFirst({where:{id:id(req),deletedAt:null}});
  if(!row)fail(404,'Surat tidak ditemukan.');
  if(!canMutate(req,row))fail(403,'Hanya pengirim atau Super Admin yang boleh menghapus surat.');
  await prisma.permintaanNomorSurat.updateMany({where:{id:row.id,deletedAt:null},data:{deletedAt:new Date()}});
  // Nomor tetap dicatat agar tidak dialokasikan ulang setelah dihapus.
  res.json({message:'Surat dihapus dari daftar. Nomor tetap tercatat.'});
});
module.exports={createPermintaanSurat,updatePermintaanSurat,getListPermintaanSurat,getPermintaanSurat,deletePermintaanSurat};
