import paramiko, time, sys

# Fix encoding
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

print('=== Node process ===')
out, err = run('ps aux | grep node | grep -v grep')
print(out or '(none)')

print('=== Test login endpoint ===')
out5, err5 = run('curl -s -o /dev/null -w "%{http_code} %{time_total}s" http://127.0.0.1:3000/login')
print('Login:', out5)

print('=== Check .htaccess for proxy settings ===')
out6, err6 = run('cat ~/public_html/.htaccess 2>/dev/null | head -30')
print(out6 or '(empty)')

print('=== Check app.json or node config ===')
out7, err7 = run('cat ~/public_html/app.json 2>/dev/null || echo "(no app.json)"')
print(out7)

print('=== Check if 504 is external only - try from server ===')
out8, err8 = run('curl -s -o /dev/null -w "HTTP %{http_code}" --max-time 10 https://librika.in/login 2>&1')
print('External HTTPS:', out8 or err8)

print('=== Current port bindings ===')
out9, err9 = run('ss -tlnp 2>/dev/null')
print(out9)

print('=== Try touch tmp/restart.txt ===')
out10, err10 = run('mkdir -p ~/public_html/tmp && touch ~/public_html/tmp/restart.txt && echo "touched"')
print(out10)

# Also check if there's a way to reload via signal
print('=== Try sending SIGUSR2 to node (graceful restart) ===')
out11, err11 = run('PID=$(ps aux | grep "node app.js" | grep -v grep | awk \'{print $2}\'); echo "PID=$PID"; kill -USR2 $PID 2>&1 || echo "SIGUSR2 failed"')
print(out11, err11)

time.sleep(3)
print('=== Verify node still running after signal ===')
out12, err12 = run('ps aux | grep "node app.js" | grep -v grep')
print(out12 or '(not running - may have restarted)')

ssh.close()
print('Done')
