const {Pool}=require('pg'),bcrypt=require('bcryptjs'),fs=require('fs'),path=require('path');
const pool=new Pool({connectionString:(process.env.DATABASE_URL||'').replace(/[?&]sslmode=[^&]*/,''),max:3,
 ssl:{ca:(process.env.DATABASE_CA||'').replace(/\\n/g,'\n'),rejectUnauthorized:true}});
let ready;
const migrate=()=>ready||(ready=(async()=>{
 for(const f of fs.readdirSync(path.join(__dirname,'../database/migrations')).sort())await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations',f),'utf8'));
 if(!(await pool.query('SELECT 1 FROM admins LIMIT 1')).rowCount&&process.env.ADMIN_EMAIL&&process.env.ADMIN_PASSWORD)
  await pool.query('INSERT INTO admins(email,password_hash) VALUES($1,$2)',[process.env.ADMIN_EMAIL.toLowerCase(),await bcrypt.hash(process.env.ADMIN_PASSWORD,12)]);
})().catch(e=>{ready=null;throw e}));
module.exports={pool,migrate};
