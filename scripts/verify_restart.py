import paramiko, time, sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '45.199.139.18'
user = 'librika_1'
pwd = 'Kalatota@123'

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(host, username=user, password=pwd, timeout=30)

def run(cmd, timeout=30):
    _, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    return out, err

print('Waiting 15s for new Node to fully start...')
time.sleep(15)

print('=== Node processes ===')
out, err = run('ps aux | grep "node app.js" | grep -v grep')
print(out or '(none running yet)')

print('=== Port 3000 ===')
out2, err2 = run('ss -tlnp | grep 3000')
print(out2 or '(not listening on 3000)')

print('=== Internal HTTP check ===')
out3, err3 = run('curl -s -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:3000/login')
print(out3)

print('=== External HTTPS check ===')
out4, err4 = run('curl -s -o /dev/null -w "HTTP %{http_code} time=%{time_total}s" --max-time 15 https://librika.in/login 2>&1')
print(out4 or err4)

print('=== Check login works with superadmin ===')
out5, err5 = run("""curl -s -X POST http://127.0.0.1:3000/login \
  -H "Content-Type: application/json" \
  -d '{"username":"superadmin","password":"superadmin123"}' \
  -o /dev/null -w "HTTP %{http_code}" 2>&1""")
print('superadmin login:', out5)

print('=== Tail new persistent app log ===')
out6, err6 = run('tail -15 ~/persistent_app_8c12677a-0808-4c0c-8fb1-a1ff403c1380.log 2>/dev/null')
print(out6)

ssh.close()
print('Done')
