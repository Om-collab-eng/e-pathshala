import paramiko
import sys
import io

if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('45.199.139.18', port=22, username='librika_1', password='Kalatota@123', timeout=30)

def run(cmd):
    print(f"=== Running: {cmd} ===")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='ignore')
    err = stderr.read().decode('utf-8', errors='ignore')
    if out:
        print("STDOUT:\n" + out)
    if err:
        print("STDERR:\n" + err)
    return out

run("cd public_html && cat .env | grep -v 'PASS' | grep -v 'SECRET' | grep -v 'KEY'")
run("cd public_html && export NVM_DIR=\"$HOME/.nvm\" && [ -s \"$NVM_DIR/nvm.sh\" ] && \\. \"$NVM_DIR/nvm.sh\" && which node && node -v")
run("""cd public_html && export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \\. "$NVM_DIR/nvm.sh" && node -e "const db = require('./db'); (async () => {
  const u = await db.query('DESCRIBE users');
  console.log('users columns:', u.rows ? u.rows.map(c => c.Field) : u);
  const sp = await db.query('DESCRIBE student_profiles');
  console.log('student_profiles columns:', sp.rows ? sp.rows.map(c => c.Field) : sp);
  const count = await db.query('SELECT COUNT(*) as c FROM users');
  console.log('Total live users in MySQL:', count.rows);
  process.exit(0);
})();" """)

ssh.close()
