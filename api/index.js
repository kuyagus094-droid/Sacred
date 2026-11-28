const express=require('express'),cookie=require('cookie-parser'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),crypto=require('crypto'),rl=require('express-rate-limit');
const {pool,migrate}=require('../backend/db'),st=require('../backend/storage');
const app=express();app.set('trust proxy',1);app.use(express.json({limit:'1mb'}),cookie());
app.use(async(q,s,n)=>{try{await migrate();n()}catch(e){console.error(e);s.status(500).json({error:'Database unavailable'})}});
const wrap=f=>(q,s,n)=>f(q,s,n).catch(e=>{console.error(e);s.status(e.code==='23505'?409:500).json({error:e.code==='23505'?'Duplicate (version or name already exists)':'Server error'})});
const admin=(q,s,n)=>{try{q.admin=jwt.verify(q.cookies.sid,process.env.JWT_SECRET)}catch{return s.status(401).json({error:'Unauthorized'})}
 if(q.method!=='GET'&&q.get('x-requested-with')!=='sacred')return s.status(403).json({error:'CSRF check failed'});n()};
const str=(v,m=5000)=>String(v??'').slice(0,m);
app.post('/api/admin/login',rl({windowMs:9e5,max:10}),wrap(async(q,s)=>{
 const a=(await pool.query('SELECT * FROM admins WHERE email=$1',[str(q.body.email,200).toLowerCase()])).rows[0];
 if(!a||!await bcrypt.compare(str(q.body.password,200),a.password_hash))return s.status(401).json({error:'Invalid credentials'});
 s.cookie('sid',jwt.sign({id:a.id},process.env.JWT_SECRET,{expiresIn:'8h'}),{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',maxAge:288e5,path:'/'});s.json({ok:1})}));
app.post('/api/admin/logout',(q,s)=>{s.clearCookie('sid',{path:'/'});s.json({ok:1})});
app.get('/api/admin/me',admin,(q,s)=>s.json({ok:1}));
const list=adm=>wrap(async(q,s)=>{const{q:t,sort,category,featured}=q.query,p=[],w=[adm?'TRUE':"a.status='published'"];
 if(t){p.push('%'+str(t,100)+'%');w.push(`(a.app_name ILIKE $${p.length} OR a.package_name ILIKE $${p.length} OR a.developer ILIKE $${p.length} OR c.name ILIKE $${p.length})`)}
 if(category){p.push(str(category,60));w.push(`c.slug=$${p.length}`)}
 if(featured)w.push('a.featured');
 const o={updated:'a.updated_at DESC',downloads:'a.total_downloads DESC',alpha:'a.app_name ASC'}[sort]||'a.created_at DESC';
 s.json((await pool.query(`SELECT a.id,a.app_name,a.package_name,a.icon_url,a.short_description,a.developer,a.current_version,a.file_size,a.total_downloads,a.status,a.featured,c.name category FROM apps a LEFT JOIN categories c ON c.id=a.category_id WHERE ${w.join(' AND ')} ORDER BY ${o} LIMIT 60`,p)).rows)});
app.get('/api/apps',list(false));
app.get('/api/categories',wrap(async(q,s)=>s.json((await pool.query('SELECT * FROM categories ORDER BY id')).rows)));
app.get('/api/apps/:id',wrap(async(q,s)=>{const a=(await pool.query(`SELECT a.*,c.name category FROM apps a LEFT JOIN categories c ON c.id=a.category_id WHERE a.id=$1 AND a.status='published'`,[+q.params.id||0])).rows[0];
 if(!a)return s.status(404).json({error:'Not found'});delete a.apk_url;
 a.versions=(await pool.query('SELECT id,version_name,version_code,file_size,sha256,whats_new,created_at FROM app_versions WHERE app_id=$1 ORDER BY version_code DESC',[a.id])).rows;
 a.screenshots=(await pool.query('SELECT image_url FROM screenshots WHERE app_id=$1 ORDER BY id',[a.id])).rows.map(r=>r.image_url);s.json(a)}));
app.get('/api/download/:vid',rl({windowMs:6e4,max:30}),wrap(async(q,s)=>{
 const v=(await pool.query(`SELECT v.*,a.package_name FROM app_versions v JOIN apps a ON a.id=v.app_id WHERE v.id=$1 AND a.status='published'`,[+q.params.vid||0])).rows[0];
 if(!v)return s.status(404).json({error:'Not found'});
 const ip=crypto.createHash('sha256').update(q.ip+process.env.JWT_SECRET).digest('hex');
 const r=await pool.query(`INSERT INTO downloads(app_id,version_id,ip_hash) SELECT $1::int,$2::int,$3::text WHERE NOT EXISTS(SELECT 1 FROM downloads WHERE version_id=$2::int AND ip_hash=$3::text AND downloaded_at>now()-interval '1 hour')`,[v.app_id,v.id,ip]);
 if(r.rowCount)await pool.query('UPDATE apps SET total_downloads=total_downloads+1 WHERE id=$1',[v.app_id]);
 s.redirect(await st.getUrl(v.apk_url,`${v.package_name}-${v.version_name}.apk`))}));
app.get('/api/admin/apps',admin,list(true));
app.get('/api/admin/stats',admin,wrap(async(q,s)=>s.json((await pool.query(`SELECT (SELECT count(*) FROM apps) apps,(SELECT coalesce(sum(total_downloads),0) FROM apps) downloads,(SELECT count(*) FROM app_versions) versions,(SELECT count(*) FROM categories) categories,(SELECT coalesce(sum(file_size),0) FROM app_versions) storage`)).rows[0])));
app.post('/api/admin/presign',admin,wrap(async(q,s)=>{const out=[];
 for(const f of (q.body.files||[]).slice(0,12)){const apk=f.kind==='apk';if(!apk&&!/^image\/(png|jpeg|webp)$/.test(f.type))return s.status(400).json({error:'Images must be PNG/JPEG/WebP'});
  const key=`${apk?'apk':'img'}/${crypto.randomUUID()}.${apk?'apk':f.type.split('/')[1]}`;
  out.push({key,url:await st.putUrl(key,apk?'application/vnd.android.package-archive':f.type),publicUrl:apk?null:st.publicUrl(key)})}
 s.json(out)}));
app.post('/api/admin/publish',admin,wrap(async(q,s)=>{const b=q.body;
 if(!/^[A-Za-z][\w]*(\.[A-Za-z][\w]*)+$/.test(b.package_name||'')||!str(b.app_name)||!/^\d+$/.test(String(b.version_code))||!str(b.version_name)||!/^apk\/[\w-]+\.apk$/.test(b.apk_key||'')||!/^[a-f0-9]{64}$/.test(b.sha256||''))return s.status(400).json({error:'Invalid or missing fields'});
 if(await st.magic(b.apk_key)!=='504b0304')return s.status(400).json({error:'File is not a valid APK (ZIP) archive'});
 const size=await st.size(b.apk_key),c=await pool.connect();
 try{await c.query('BEGIN');
  const v=[str(b.app_name,200),b.package_name,str(b.description),str(b.short_description,300),b.icon_url||null,b.category_id||null,str(b.developer,200),str(b.version_name,50),b.version_code,b.apk_key,size,b.sha256,str(b.whats_new),b.status==='published'?'published':'draft',!!b.featured];
  let id=(await c.query(`INSERT INTO apps(app_name,package_name,description,short_description,icon_url,category_id,developer,current_version,current_version_code,apk_url,file_size,sha256,whats_new,status,featured) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
   ON CONFLICT(package_name) DO UPDATE SET app_name=EXCLUDED.app_name,description=EXCLUDED.description,short_description=EXCLUDED.short_description,icon_url=COALESCE(EXCLUDED.icon_url,apps.icon_url),category_id=EXCLUDED.category_id,developer=EXCLUDED.developer,current_version=EXCLUDED.current_version,current_version_code=EXCLUDED.current_version_code,apk_url=EXCLUDED.apk_url,file_size=EXCLUDED.file_size,sha256=EXCLUDED.sha256,whats_new=EXCLUDED.whats_new,status=EXCLUDED.status,featured=EXCLUDED.featured,updated_at=now() WHERE apps.current_version_code<=EXCLUDED.current_version_code RETURNING id`,v)).rows[0]?.id;
  if(!id)id=(await c.query('SELECT id FROM apps WHERE package_name=$1',[b.package_name])).rows[0].id;
  await c.query('INSERT INTO app_versions(app_id,version_name,version_code,apk_url,file_size,sha256,whats_new) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,v[7],b.version_code,b.apk_key,size,b.sha256,v[12]]);
  for(const u of (b.screenshots||[]).slice(0,10))await c.query('INSERT INTO screenshots(app_id,image_url) VALUES($1,$2)',[id,u]);
  await c.query('COMMIT');s.json({ok:1,id})}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}));
app.patch('/api/admin/apps/:id',admin,wrap(async(q,s)=>{const f={description:1,short_description:1,whats_new:1,app_name:1,developer:1,category_id:1,status:1,featured:1},k=Object.keys(q.body).filter(x=>f[x]);
 if(q.body.status&&!['draft','published','unpublished'].includes(q.body.status))return s.status(400).json({error:'Bad status'});
 if(!k.length)return s.status(400).json({error:'Nothing to update'});
 await pool.query(`UPDATE apps SET ${k.map((x,i)=>`${x}=$${i+2}`).join(',')},updated_at=now() WHERE id=$1`,[q.params.id,...k.map(x=>q.body[x])]);s.json({ok:1})}));
app.delete('/api/admin/apps/:id',admin,wrap(async(q,s)=>{await pool.query('DELETE FROM apps WHERE id=$1',[q.params.id]);s.json({ok:1})}));
app.post('/api/admin/categories',admin,wrap(async(q,s)=>{const n=str(q.body.name,60).trim();if(!n)return s.status(400).json({error:'Name required'});
 await pool.query('INSERT INTO categories(name,slug) VALUES($1,$2)',[n,n.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')]);s.json({ok:1})}));
app.delete('/api/admin/categories/:id',admin,wrap(async(q,s)=>{await pool.query('DELETE FROM categories WHERE id=$1',[q.params.id]);s.json({ok:1})}));
module.exports=app;
