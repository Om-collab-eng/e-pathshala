import paramiko
import scp as scp_module
import sys, time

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

print('=== Uploading fixed files ===')
with scp_module.SCPClient(ssh.get_transport()) as s:
    s.put('services/memberCsvService.js', '~/public_html/services/memberCsvService.js')
    print('memberCsvService.js uploaded')
    s.put('db.js', '~/public_html/db.js')
    print('db.js uploaded')

print('=== Restarting Node app ===')
# Kill old process, MilesWeb will auto-restart it
out, err = run('PID=$(ps aux | grep "node app.js" | grep -v grep | awk \'{print $2}\' | head -1); echo "Killing PID=$PID"; kill $PID 2>&1 || echo "kill failed"')
print(out, err)

print('Waiting 20s for MilesWeb to restart Node...')
time.sleep(20)

print('=== Verify node running ===')
out2, err2 = run('ps aux | grep "node app.js" | grep -v grep')
print(out2 or '(not yet)')

out3, err3 = run('curl -s -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:3000/login')
print('Internal health:', out3)

out4, err4 = run('curl -s -o /dev/null -w "HTTP %{http_code}" --max-time 10 https://librika.in/login 2>&1')
print('External health:', out4)

print('=== Test CSV export endpoint (expect not 500) ===')
# Test with a quick curl - expect redirect (302) since we're not authenticated, not a 500 SQL error
out5, err5 = run('curl -s -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:3000/admin/api/members/export')
print('CSV export endpoint:', out5)

ssh.close()
print('Done')
