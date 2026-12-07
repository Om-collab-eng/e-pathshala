import paramiko
import sys
import io

if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('45.199.139.18', port=22, username='librika_1', password='Kalatota@123', timeout=15)

def run(cmd):
    print(f"=== {cmd} ===")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='ignore')
    if out.strip():
        print(out.strip())

run("ps -ef | grep -E 'apache|httpd|nginx|litespeed|lshttpd' | head -n 20")
run("curl -k -I https://127.0.0.1/ 2>/dev/null || true")
run("curl -I http://127.0.0.1/ 2>/dev/null || true")

ssh.close()
