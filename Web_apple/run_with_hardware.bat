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

if not defined GEMINI_API_KEY (
  echo [CANH BAO] Chua dat GEMINI_API_KEY. AI chat se bao loi than thien cho den khi ban dat key.
)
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
if not defined TOMATO_SERIAL_PORT set "TOMATO_SERIAL_PORT=COM6"
if not defined TOMATO_CAM_INDEX set "TOMATO_CAM_INDEX=0"
if not defined TOMATO_UNIT_WEIGHT_KG set "TOMATO_UNIT_WEIGHT_KG=0.15"

set "HW_DIR=%~dp0..\Phan_ben_hardware\doan2\doan2"
if not defined TOMATO_HW_PYTHON (
  if exist "E:\anaconda_envs\edge\ai_edge\python.exe" (
    set "TOMATO_HW_PYTHON=E:\anaconda_envs\edge\ai_edge\python.exe"
  ) else (
    set "TOMATO_HW_PYTHON=%HW_DIR%\.venv\Scripts\python.exe"
  )
)

echo Khoi dong Tomato Farm Backend (8000), Frontend (5173) va Hardware Dashboard...
start "Tomato Farm API - 8000" cmd /k "python -m uvicorn main:app --host 127.0.0.1 --port 8000"
timeout /t 3 /nobreak >nul
start "Tomato Farm Frontend - 5173" cmd /k "cd /d %~dp0frontend && npm run dev"

if exist "%TOMATO_HW_PYTHON%" (
  start "Tomato Hardware Dashboard" cmd /k "cd /d %HW_DIR% && "%TOMATO_HW_PYTHON%" dashboard_chinh_thuc.py --serial-port !TOMATO_SERIAL_PORT! --camera !TOMATO_CAM_INDEX! --api-url http://127.0.0.1:8000 --conveyor-token !APPLE_CONVEYOR_TOKEN! --unit-kg !TOMATO_UNIT_WEIGHT_KG!"
) else (
  echo [CANH BAO] Khong tim thay Python phan cung tai %TOMATO_HW_PYTHON%. Hay dat TOMATO_HW_PYTHON hoac chay thu cong dashboard_chinh_thuc.py.
)

echo.
echo === SAN SANG (CHE DO HARDWARE THAT) ===
echo Storefront : http://localhost:5173
echo Manager    : http://localhost:5173/manager
echo API Docs   : http://127.0.0.1:8000/docs
echo Serial COM : !TOMATO_SERIAL_PORT! ^| Camera: !TOMATO_CAM_INDEX! ^| Quy uoc: !TOMATO_UNIT_WEIGHT_KG! kg/qua
