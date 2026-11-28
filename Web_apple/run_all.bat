@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

where python >nul 2>&1 || (
  echo [LOI] Khong tim thay python trong PATH. Hay kich hoat moi truong conda apple_web truoc.
  exit /b 1
)
where npm >nul 2>&1 || (
  echo [LOI] Khong tim thay npm/Node.js. Hay cai Node.js ^>= 20 truoc khi chay.
  exit /b 1
)

netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1 && (
  echo [LOI] Cong 8000 dang bi chiem. Hay tat tien trinh cu roi chay lai.
  exit /b 1
)
netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>&1 && (
  echo [LOI] Cong 5173 dang bi chiem. Hay tat tien trinh cu roi chay lai.
  exit /b 1
)

if not exist "frontend\node_modules" (
  echo Chua co frontend\node_modules, dang cai dat dependencies...
  pushd frontend && call npm install && popd
  if errorlevel 1 (
    echo [LOI] Cai dat npm that bai.
    exit /b 1
  )
)

if not defined GEMINI_API_KEY (
  echo [CANH BAO] Chua dat GEMINI_API_KEY. Tinh nang AI chat se tra thong bao loi than thien cho den khi ban dat key.
)
if not defined GEMINI_MODEL set "GEMINI_MODEL=gemini-3.5-flash-lite"
if not defined APPLE_MANAGER_PASSWORD (
  for /f "delims=" %%P in ('python -c "import secrets; print(secrets.token_urlsafe(18))"') do set "APPLE_MANAGER_PASSWORD=%%P"
  echo Temporary Manager login password: !APPLE_MANAGER_PASSWORD!
  echo Luu mat khau nay de dang nhap tai /manager/login.
)
if not defined APPLE_JWT_SECRET (
  for /f "delims=" %%S in ('python -c "import secrets; print(secrets.token_urlsafe(48))"') do set "APPLE_JWT_SECRET=%%S"
)
if not defined APPLE_CONVEYOR_TOKEN (
  for /f "delims=" %%T in ('python -c "import secrets; print(secrets.token_urlsafe(32))"') do set "APPLE_CONVEYOR_TOKEN=%%T"
)

echo Khoi dong Apple Farm Backend (8000), Frontend (5173) va Mock Conveyor...
start "Apple Farm API - 8000" cmd /k "python -m uvicorn main:app --host 127.0.0.1 --port 8000"
timeout /t 3 /nobreak >nul
start "Apple Farm Frontend - 5173" cmd /k "cd /d %~dp0frontend && npm run dev"
start "Apple Farm Mock Conveyor" cmd /k "python mock_conveyor.py --interval 5"

echo.
echo === SAN SANG ===
echo Storefront : http://localhost:5173
echo Manager    : http://localhost:5173/manager
echo API Docs   : http://127.0.0.1:8000/docs
echo Dong cua so "Apple Farm Mock Conveyor" de dung gui du lieu gia vao kho.
