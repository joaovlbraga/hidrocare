# Arranca a API FastAPI a escutar em todas as interfaces (LAN incluída).
Set-Location (Split-Path $PSScriptRoot -Parent)
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
