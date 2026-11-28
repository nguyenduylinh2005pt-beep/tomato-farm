@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

where python >nul 2>&1 || (
  echo [LOI] Khong tim thay python trong PATH. Hay kich hoat moi truong conda apple_web truoc.
  exit /b 1
)

netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1 && (
  echo [LOI] Cong 8000 dang bi chiem. Hay tat tien trinh cu roi chay lai.
  exit /b 1
)

if not exist "frontend\dist\index.html" (
  echo Dang build frontend\dist...
  pushd frontend && call npm run build && popd
  if errorlevel 1 (
    echo [LOI] Build frontend that bai.
    exit /b 1
  )
)

set "APPLE_SERVE_FRONTEND=1"
if not defined GEMINI_MODEL set "GEMINI_MODEL=gemini-3.5-flash-lite"
if not defined APPLE_MANAGER_PASSWORD (
  for /f "delims=" %%P in ('python -c "import secrets; print(secrets.token_urlsafe(18))"') do set "APPLE_MANAGER_PASSWORD=%%P"
  echo Temporary Manager login password: !APPLE_MANAGER_PASSWORD!
)
if not defined APPLE_JWT_SECRET (
  for /f "delims=" %%S in ('python -c "import secrets; print(secrets.token_urlsafe(48))"') do set "APPLE_JWT_SECRET=%%S"
)
if not defined APPLE_CONVEYOR_TOKEN (
  for /f "delims=" %%T in ('python -c "import secrets; print(secrets.token_urlsafe(32))"') do set "APPLE_CONVEYOR_TOKEN=%%T"
)

start "Apple Farm Mock Conveyor" cmd /k "python mock_conveyor.py --interval 5"
echo Storefront : http://127.0.0.1:8000
echo Manager    : http://127.0.0.1:8000/manager
echo API Docs   : http://127.0.0.1:8000/docs
python -m uvicorn main:app --host 127.0.0.1 --port 8000
