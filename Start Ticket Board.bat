@echo off
setlocal
title Ticket Board
set "EXIT_CODE=1"

cd /d "%~dp0" || goto folder_error

rem File Explorer may have an older PATH than an open terminal.
set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if exist "%NODE_EXE%" goto run
set "NODE_EXE=%LocalAppData%\Programs\nodejs\node.exe"
if exist "%NODE_EXE%" goto run
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do (
    set "NODE_EXE=%%N"
    goto run
)
echo Node.js could not be found. Install Node.js 24 and open this launcher again.
goto finish

:run
echo Starting Ticket Board in this window. Press Ctrl+C to stop the server.
rem Run Node directly so the batch file waits for it to exit.
"%NODE_EXE%" "%~dp0server.js" --open
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" echo Ticket Board could not start or stopped with an error. See the message above.
goto finish

:folder_error
echo Could not open the Ticket Board folder: "%~dp0"

:finish
echo.
pause
exit /b %EXIT_CODE%
