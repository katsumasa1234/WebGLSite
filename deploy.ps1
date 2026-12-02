$ErrorActionPreference = "Stop"

# 設定
$SERVER = "akserver"
$REMOTE_DIR = "~/docker/webgl-site/dist"

Write-Host "=== Building project ==="

npm ci
if ($LASTEXITCODE -ne 0) {
    throw "npm ci failed"
}

npm run build
if ($LASTEXITCODE -ne 0) {
    throw "Build failed"
}

Write-Host "=== Preparing remote directory ==="

ssh $SERVER "mkdir -p $REMOTE_DIR"
if ($LASTEXITCODE -ne 0) {
    throw "SSH connection failed"
}

Write-Host "=== Deploying ==="

ssh $SERVER "find $REMOTE_DIR -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +"
if ($LASTEXITCODE -ne 0) {
    throw "Remote cleanup failed"
}

scp -r .\dist\* "${SERVER}:${REMOTE_DIR}/"
if ($LASTEXITCODE -ne 0) {
    throw "File transfer failed"
}

ssh $SERVER "chmod 755 $REMOTE_DIR $REMOTE_DIR/assets; find $REMOTE_DIR -type f -exec chmod 644 {} \;"

Write-Host "=== Deployment completed ==="
